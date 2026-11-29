// Apple's own voices for Listen (F47 step 2), in the iPhone and Mac apps. The page
// (web/lib/appSpeech.ts) hands over a note's sentences and where to start; the app says them
// with AVSpeechSynthesizer, one utterance a sentence with a pause after headings and lines, and
// tells the page which sentence it's on. The app reads the whole note itself, so reading goes on
// with the iPhone locked and the page asleep, and the lock screen's controls (and a Mac's media
// keys) work without the page.
//
// The app adds nothing and keeps nothing: it says the words it's given. Any page in the main frame
// may ask, as any page may use the browser's own speechSynthesis.

import AVFoundation
import MediaPlayer
import WebKit

/// One web view's way to the speaker.
@MainActor
final class SpeechBridge: NSObject, WKScriptMessageHandler {
    static let handlerName = "speech"
    weak var webView: WKWebView?

    func install(in config: WKWebViewConfiguration) {
        config.userContentController.add(self, contentWorld: .page, name: Self.handlerName)
        // The voices from the page's first moment, so the voice menu needn't wait for them.
        config.userContentController.addUserScript(WKUserScript(source: "window.cpSpeechInfo = \(Speaker.json(Speaker.shared.info()));", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        Speaker.shared.bridges.add(self)
    }

    /// The page has gone (another loaded, or the window closed): so has its reading.
    func pageLeft() { Speaker.shared.release(for: self) }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any], let op = body["op"] as? String else { return }
        let speaker = Speaker.shared
        switch op {
        case "queue":
            guard let id = body["id"] as? Int, let items = body["sentences"] as? [[String: Any]] else { return }
            let sentences = items.map { Speaker.Sentence(text: $0["text"] as? String ?? "", gap: $0["gap"] as? Double ?? 0) }
            speaker.queue(sentences, from: body["from"] as? Int ?? 0, id: id, voice: body["voice"] as? String, rate: body["rate"] as? Double ?? 1, title: body["title"] as? String ?? "", for: self)
        case "stop":
            speaker.stop(for: self)
        case "seek":
            speaker.seek(body["i"] as? Int ?? 0, for: self)
        case "release":
            speaker.release(for: self)
        case "personal":
            speaker.askForPersonalVoice()
        default:
            break
        }
    }

    /// Hand the page one event.
    func tell(_ event: [String: Any]) {
        webView?.evaluateJavaScript("window.cpSpeech && window.cpSpeech(\(Speaker.json(event)))")
    }
}

/// The one voice the app speaks with: one note at a time, whichever window asked last.
@MainActor
final class Speaker: NSObject, AVSpeechSynthesizerDelegate {
    static let shared = Speaker()

    struct Sentence {
        let text: String
        /// The pause after it, in seconds.
        let gap: Double
    }

    /// An utterance that knows which reading and which sentence it is, so a late word from an
    /// earlier reading is told apart from this one's.
    private final class Line: AVSpeechUtterance {
        let reading: Int
        let index: Int
        init(_ text: String, reading: Int, index: Int) {
            self.reading = reading
            self.index = index
            super.init(string: text)
        }
        required init?(coder: NSCoder) { nil }
    }

    fileprivate let bridges = NSHashTable<SpeechBridge>.weakObjects()
    private let synth = AVSpeechSynthesizer()
    private weak var owner: SpeechBridge?
    /// The page's number for this reading, sent back with each event.
    private var id = 0
    /// Bumped at each new start, so stale delegate calls are dropped.
    private var reading = 0
    private var sentences: [Sentence] = []
    private var at = 0
    private var voice: AVSpeechSynthesisVoice?
    private var rate: Float = AVSpeechUtteranceDefaultSpeechRate
    private var title = ""
    private enum State { case stopped, playing, paused }
    private var state = State.stopped

    private override init() {
        super.init()
        synth.delegate = self
        let c = MPRemoteCommandCenter.shared()
        let on: (MPRemoteCommand, @escaping @MainActor () -> Void) -> Void = { command, f in
            command.isEnabled = false
            command.addTarget { _ in
                DispatchQueue.main.async { MainActor.assumeIsolated { f() } }
                return .success
            }
        }
        on(c.playCommand) { [weak self] in self?.remotePlay() }
        on(c.pauseCommand) { [weak self] in self?.remotePause() }
        on(c.togglePlayPauseCommand) { [weak self] in self?.state == .playing ? self?.remotePause() : self?.remotePlay() }
        on(c.nextTrackCommand) { [weak self] in self?.remoteSkip(1) }
        on(c.previousTrackCommand) { [weak self] in self?.remoteSkip(-1) }
        // A voice downloaded in Settings, or Personal Voice allowed: the pages hear of it.
        NotificationCenter.default.addObserver(forName: AVSpeechSynthesizer.availableVoicesDidChangeNotification, object: nil, queue: .main) { _ in
            MainActor.assumeIsolated { Speaker.shared.voicesChanged() }
        }
    }

    // MARK: What the page asks

    func queue(_ list: [Sentence], from: Int, id: Int, voice: String?, rate: Double, title: String, for bridge: SpeechBridge) {
        if let old = owner, old !== bridge { old.tell(["t": "paused", "id": self.id]) }
        owner = bridge
        self.id = id
        sentences = list
        self.voice = voice.flatMap(AVSpeechSynthesisVoice.init(identifier:))
        self.rate = Self.rate(rate)
        self.title = title
        start(at: from)
    }

    /// The page paused: stop, keeping the note, so the lock screen can carry on from here.
    func stop(for bridge: SpeechBridge) {
        guard owner === bridge else { return }
        halt()
        state = .stopped
        showNowPlaying()
    }

    /// The page moved while stopped: a later play from the lock screen starts there.
    func seek(_ i: Int, for bridge: SpeechBridge) {
        guard owner === bridge, !sentences.isEmpty else { return }
        at = max(0, min(sentences.count - 1, i))
        showNowPlaying()
    }

    /// Done with the note: the lock screen forgets it.
    func release(for bridge: SpeechBridge) {
        guard owner === bridge else { return }
        halt()
        owner = nil
        sentences = []
        state = .stopped
        showNowPlaying()
        setSession(active: false)
    }

    func askForPersonalVoice() {
        AVSpeechSynthesizer.requestPersonalVoiceAuthorization { _ in
            DispatchQueue.main.async { MainActor.assumeIsolated { Speaker.shared.voicesChanged() } }
        }
    }

    // MARK: Speaking

    private func start(at i: Int) {
        halt()
        guard !sentences.isEmpty else { return }
        at = max(0, min(sentences.count - 1, i))
        reading += 1
        setSession(active: true)
        for (k, s) in sentences.enumerated().dropFirst(at) {
            let u = Line(s.text, reading: reading, index: k)
            u.voice = voice
            u.rate = rate
            u.postUtteranceDelay = s.gap
            synth.speak(u)
        }
        state = .playing
        showNowPlaying()
    }

    private func halt() {
        reading += 1
        if synth.isSpeaking || synth.isPaused { synth.stopSpeaking(at: .immediate) }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didStart utterance: AVSpeechUtterance) {
        guard let line = utterance as? Line else { return }
        let (r, i) = (line.reading, line.index)
        DispatchQueue.main.async { MainActor.assumeIsolated { Speaker.shared.started(reading: r, index: i) } }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        guard let line = utterance as? Line else { return }
        let (r, i) = (line.reading, line.index)
        DispatchQueue.main.async { MainActor.assumeIsolated { Speaker.shared.finished(reading: r, index: i) } }
    }

    private func started(reading r: Int, index: Int) {
        guard r == reading else { return }
        at = index
        owner?.tell(["t": "at", "id": id, "i": index])
        showNowPlaying()
    }

    private func finished(reading r: Int, index: Int) {
        guard r == reading, index == sentences.count - 1 else { return }
        // The end: ready to start again from the top, as the page is.
        at = 0
        state = .stopped
        owner?.tell(["t": "end", "id": id])
        showNowPlaying()
        setSession(active: false)
    }

    // MARK: The lock screen and media keys

    private func remotePlay() {
        guard !sentences.isEmpty else { return }
        if state == .paused, synth.isPaused {
            synth.continueSpeaking()
            state = .playing
            owner?.tell(["t": "at", "id": id, "i": at])
            showNowPlaying()
        } else if state != .playing {
            start(at: at)
        }
    }

    private func remotePause() {
        guard state == .playing else { return }
        synth.pauseSpeaking(at: .word)
        state = .paused
        owner?.tell(["t": "paused", "id": id])
        showNowPlaying()
    }

    private func remoteSkip(_ by: Int) {
        guard !sentences.isEmpty else { return }
        let i = max(0, min(sentences.count - 1, at + by))
        if state == .playing { start(at: i) } else {
            halt()
            state = .stopped
            at = i
            owner?.tell(["t": "seek", "id": id, "i": i])
            showNowPlaying()
        }
    }

    private func showNowPlaying() {
        let c = MPRemoteCommandCenter.shared()
        let any = !sentences.isEmpty
        [c.playCommand, c.pauseCommand, c.togglePlayPauseCommand, c.nextTrackCommand, c.previousTrackCommand].forEach { $0.isEnabled = any }
        let center = MPNowPlayingInfoCenter.default()
        guard any else {
            center.nowPlayingInfo = nil
            #if os(macOS)
            center.playbackState = .stopped
            #endif
            return
        }
        center.nowPlayingInfo = [
            MPMediaItemPropertyTitle: title.isEmpty ? "DO Notes" : title,
            MPMediaItemPropertyArtist: "DO Notes · \(at + 1) of \(sentences.count)",
            MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue,
            MPNowPlayingInfoPropertyPlaybackRate: state == .playing ? 1.0 : 0.0,
        ]
        #if os(macOS)
        center.playbackState = state == .playing ? .playing : .paused
        #endif
    }

    /// On the iPhone: speech, which plays on with the screen locked, and which another app's short
    /// prompt pauses rather than talks over.
    private func setSession(active: Bool) {
        #if os(iOS)
        let s = AVAudioSession.sharedInstance()
        if active {
            try? s.setCategory(.playback, mode: .spokenAudio)
            try? s.setActive(true)
        } else {
            try? s.setActive(false, options: .notifyOthersOnDeactivation)
        }
        #endif
    }

    // MARK: Voices

    /// What the page needs to offer voices: the voices, and whether Personal Voice can be asked for.
    func info() -> [String: Any] {
        let voices = AVSpeechSynthesisVoice.speechVoices()
            .filter { !$0.voiceTraits.contains(.isNoveltyVoice) }
            .map { v -> [String: Any] in
                [
                    "id": v.identifier,
                    "name": v.name,
                    "lang": v.language,
                    "quality": v.quality == .premium ? "premium" : v.quality == .enhanced ? "enhanced" : "default",
                    "personal": v.voiceTraits.contains(.isPersonalVoice),
                ]
            }
        let personal: String
        switch AVSpeechSynthesizer.personalVoiceAuthorizationStatus {
        case .notDetermined: personal = "ask"
        case .authorized: personal = "allowed"
        case .denied: personal = "denied"
        default: personal = "unsupported"
        }
        return ["voices": voices, "personal": personal]
    }

    private func voicesChanged() {
        let info = info()
        for b in bridges.allObjects { b.tell(["t": "voices", "info": info]) }
    }

    /// A speed as the page has it (1 is normal) as Apple's rate, where the default is the voice's
    /// normal pace and the maximum is about twice it.
    static func rate(_ multiple: Double) -> Float {
        let r = AVSpeechUtteranceDefaultSpeechRate * Float(multiple)
        return min(AVSpeechUtteranceMaximumSpeechRate, max(AVSpeechUtteranceMinimumSpeechRate, r))
    }

    static func json(_ value: Any) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: value), let s = String(data: data, encoding: .utf8) else { return "null" }
        return s
    }
}

// One window's Commonplace: the web client in a web view, as on the iPhone (ios/App/
// WebViewController.swift), with the Mac's ways: other sites open in the default browser, file
// inputs use the open panel, downloads the save panel, and the window's title is the page's.
// Its data store is the persistent default, so the sign-in cookie survives a restart.

import AppKit
import Combine
import UniformTypeIdentifiers
import WebKit

@MainActor
final class WebPage: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, WKHTTPCookieStoreObserver {
    let webView: WKWebView
    @Published private(set) var title = "DO Notes"
    @Published private(set) var canGoBack = false
    @Published private(set) var canGoForward = false
    /// Couldn't reach the server (the kit not running, or offline): said in the window.
    @Published private(set) var problem: String?

    private let keeper = TokenKeeper()
    private var downloads: [WKDownload: URL] = [:]
    private var watching: [NSKeyValueObservation] = []
    private var observers: [NSObjectProtocol] = []
    private var server: URL { AppConfig.serverURL }
    /// Folders on this Mac (Local/LocalFolders.swift): the other thing a window shows.
    private let folders = LocalFolders()
    /// The page's way to the agent helper on this Mac (AgentBridge.swift).
    private let agents = AgentBridge()
    /// Listen in Apple's voices (Speech/SpeechBridge.swift).
    private let speech = SpeechBridge()
    @Published private(set) var showingFolders = false

    init(open url: URL? = nil) {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        // So the web client knows it's in the Mac app (web/lib/iphoneApp.ts) and treats it as Safari.
        config.applicationNameForUserAgent = "Version/18.0 Safari/605.1.15 CommonplaceMac/1.0"
        config.preferences.isElementFullscreenEnabled = true
        // Apple's Writing Tools (Proofread, Rewrite) work in place in a note, as in Notes, rather
        // than only in a panel. Grammarly's keyboard needs nothing here (docs/help/iphone.md).
        if #available(macOS 15.0, *) { config.writingToolsBehavior = .complete }
        folders.install(in: config)
        agents.install(in: config)
        speech.install(in: config)
        webView = WKWebView(frame: .zero, configuration: config)
        super.init()
        folders.webView = webView
        agents.webView = webView
        speech.webView = webView
        folders.showLibrary = { [weak self] in self?.showLibrary() }
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsMagnification = true
        webView.isInspectable = true
        webView.setAccessibilityIdentifier("commonplace-web")
        watching = [
            webView.observe(\.title) { [weak self] w, _ in Task { @MainActor in self?.title = (w.title?.isEmpty == false ? w.title! : "DO Notes") } },
            webView.observe(\.canGoBack) { [weak self] w, _ in Task { @MainActor in self?.canGoBack = w.canGoBack } },
            webView.observe(\.canGoForward) { [weak self] w, _ in Task { @MainActor in self?.canGoForward = w.canGoForward } },
        ]
        // Signing in and out are fetches in the web client, not page loads: the cookie says so.
        webView.configuration.websiteDataStore.httpCookieStore.add(self)
        // On the main queue, whoever posts it: a web view is only ever touched there.
        let centre = NotificationCenter.default
        observers = [
            centre.addObserver(forName: AppConfig.serverChanged, object: nil, queue: .main) { [weak self] _ in MainActor.assumeIsolated { self?.serverChanged() } },
            centre.addObserver(forName: NSApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in MainActor.assumeIsolated { self?.cameBack() } },
        ]
        // A new window opens where the last one was: the server's library, or folders on this Mac.
        if let url, let t = target(url) { webView.load(URLRequest(url: t)) }
        else if url?.host != "library", url?.host == "folders" || UserDefaults.standard.bool(forKey: LocalFolders.startKey), LocalFolders.page != nil { showFolders() }
        else { webView.load(URLRequest(url: server)) }
    }

    /// Folders on this Mac: the standalone client from the app's bundle, with the app as its file
    /// system. New windows start here until the library is chosen again.
    func showFolders() {
        guard let page = LocalFolders.page else { return }
        UserDefaults.standard.set(true, forKey: LocalFolders.startKey)
        problem = nil
        showingFolders = true
        if !LocalFolders.isPage(webView.url) { webView.loadFileURL(page, allowingReadAccessTo: page) }
    }

    /// The server's library.
    func showLibrary() {
        UserDefaults.standard.set(false, forKey: LocalFolders.startKey)
        folders.stopWatching()
        showingFolders = false
        webView.load(URLRequest(url: server))
    }

    // MARK: What the menus do

    func reload() {
        problem = nil
        if webView.url == nil || !isOurs(webView.url) { webView.load(URLRequest(url: server)) } else { webView.reload() }
    }
    /// The help built into the page (web/lib/help.ts), in the library and in folders alike. Before
    /// sign-in there's no help on the page, so nothing shows.
    func help(_ page: String = "index") {
        guard isOurs(webView.url), page.allSatisfy({ $0.isLetter || $0 == "-" }) else { return }
        webView.evaluateJavaScript("window.dispatchEvent(new CustomEvent('cp-help', { detail: '\(page)' }))")
    }
    func goBack() { webView.goBack() }
    func goForward() { webView.goForward() }
    func zoom(by step: CGFloat?) { webView.pageZoom = step.map { min(3, max(0.5, webView.pageZoom + $0)) } ?? 1 }

    /// A deep link (commonplace://open/<path>) or a link to one of the server's pages.
    func open(_ url: URL) {
        // commonplace://folders: folders on this Mac; commonplace://library: back to the server's.
        if url.scheme == "commonplace", url.host == "folders" { return showFolders() }
        if url.scheme == "commonplace", url.host == "library" { return showLibrary() }
        if let t = target(url) {
            folders.stopWatching()
            showingFolders = false
            webView.load(URLRequest(url: t))
        }
    }

    private func target(_ url: URL) -> URL? {
        if url.scheme == "commonplace" {
            if url.host == "folders" || url.host == "library" { return nil }
            // commonplace://open/Projects/Roof → <server>/Projects/Roof
            var path = url.path
            if url.host != "open", let host = url.host { path = "/" + host + path }
            var c = URLComponents(url: server, resolvingAgainstBaseURL: false)!
            c.path = path.isEmpty ? "/" : path
            c.query = url.query
            return c.url
        }
        return isOurs(url) ? url : nil
    }

    private func serverChanged() {
        problem = nil
        // A window showing folders stays on them: the server chosen is for the library.
        if !showingFolders { webView.load(URLRequest(url: server)) }
        keeper.check(webView.configuration.websiteDataStore.httpCookieStore, force: true)
    }

    private func cameBack() {
        keeper.check(webView.configuration.websiteDataStore.httpCookieStore, force: true)
    }

    nonisolated func cookiesDidChange(in cookieStore: WKHTTPCookieStore) {
        Task { @MainActor in keeper.check(cookieStore, force: true) }
    }

    private func isOurs(_ url: URL?) -> Bool {
        guard let url else { return false }
        if url.scheme == "about" || url.scheme == "blob" || url.scheme == "data" { return true }
        if LocalFolders.isPage(url) { return true }
        return url.host == server.host && url.port == server.port
    }

    // MARK: Navigation

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, preferences: WKWebpagePreferences) async -> (WKNavigationActionPolicy, WKWebpagePreferences) {
        if action.shouldPerformDownload { return (.download, preferences) }
        guard let url = action.request.url else { return (.cancel, preferences) }
        // The page's own links to the app (commonplace://folders, …/library) stay in this window.
        if url.scheme == "commonplace", action.targetFrame?.isMainFrame != false {
            open(url)
            return (.cancel, preferences)
        }
        // Frames (dataviewjs's sandbox, embeds) load what they load; only the page itself is steered.
        if action.targetFrame?.isMainFrame == false { return (.allow, preferences) }
        if isOurs(url) { return (.allow, preferences) }
        NSWorkspace.shared.open(url)
        return (.cancel, preferences)
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        if let http = response.response as? HTTPURLResponse,
           (http.value(forHTTPHeaderField: "Content-Disposition") ?? "").lowercased().hasPrefix("attachment") {
            return .download
        }
        return response.canShowMIMEType ? .allow : .download
    }

    /// The window has closed: its reading stops.
    func closed() {
        speech.pageLeft()
    }

    /// A new page: the last one's sockets to the agent helper go with it.
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        agents.closeAll()
        speech.pageLeft()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        problem = nil
        keeper.check(webView.configuration.websiteDataStore.httpCookieStore)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let e = error as NSError
        if e.domain == NSURLErrorDomain && e.code == NSURLErrorCancelled { return }
        problem = server == AppConfig.kitURL
            ? "Couldn't reach DO Notes on this Mac (\(server.host ?? "localhost"):\(server.port ?? 80)). Start the kit (./commonplace.sh start in the laptop folder), or choose the cloud in Settings."
            : "Couldn't reach DO Notes at \(server.host ?? server.absoluteString). Check you're online."
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    /// `target="_blank"` or window.open: the server's pages here, anything else in the browser.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url {
            if isOurs(url) { webView.load(action.request) } else { NSWorkspace.shared.open(url) }
        }
        return nil
    }

    // MARK: File inputs: the open panel

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo) async -> [URL]? {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.canChooseFiles = true
        guard let window = webView.window else { return panel.runModal() == .OK ? panel.urls : nil }
        return await panel.beginSheetModal(for: window) == .OK ? panel.urls : nil
    }

    // MARK: Downloads: exports, bundles, pictures → the save panel

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String) async -> URL? {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename.isEmpty ? "download" : suggestedFilename
        panel.directoryURL = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
        panel.canCreateDirectories = true
        let ok = if let window = webView.window { await panel.beginSheetModal(for: window) == .OK } else { panel.runModal() == .OK }
        guard ok, let url = panel.url else { return nil }
        // The panel has asked about replacing it already.
        try? FileManager.default.removeItem(at: url)
        downloads[download] = url
        return url
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let url = downloads.removeValue(forKey: download) else { return }
        NSWorkspace.shared.activateFileViewerSelecting([url])
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloads.removeValue(forKey: download)
    }
}

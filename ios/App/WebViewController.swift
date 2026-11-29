// The app is Commonplace's own web client in a web view (docs/ARCHITECTURE.md, "The iPhone app").
// The server's pages stay here; other sites open in a Safari sheet; downloads go to the share
// sheet. Its data store is the persistent default, so the sign-in cookie, the service worker and
// offline copies (F4) survive a restart; the server's domain is an app-bound domain
// (WKAppBoundDomains), which is what lets the service worker run in a web view at all.

import SafariServices
import SwiftUI
import UIKit
import WebKit

final class WebViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, WKHTTPCookieStoreObserver {
    private let server = AppConfig.serverURL
    private(set) var webView: WKWebView!
    private let keeper = TokenKeeper()
    private var downloads: [WKDownload: URL] = [:]
    private var pending: URL?
    /// Folders on this iPhone (Local/LocalFolders.swift): the other thing the app shows.
    private let folders = LocalFolders()
    /// Listen in Apple's voices (Speech/SpeechBridge.swift), playing on with the screen locked.
    private let speech = SpeechBridge()

    override func loadView() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.limitsNavigationsToAppBoundDomains = true
        config.allowsInlineMediaPlayback = true
        // So the web client knows it's in the app (web/lib/iphoneApp.ts).
        config.applicationNameForUserAgent = "Mobile/15E148 Safari/604.1 CommonplaceApp/1.0"
        // Apple's Writing Tools (Proofread, Rewrite) work in place in a note, as in Notes, rather
        // than only in a panel. Grammarly's keyboard needs nothing here (docs/help/iphone.md).
        if #available(iOS 18.0, *) { config.writingToolsBehavior = .complete }
        folders.install(in: config)
        speech.install(in: config)
        // The app keeps the page above the keyboard itself (below), so the web client needn't
        // work the keyboard's height out from the visual viewport (web/main.tsx).
        if Self.nativeKeyboard {
            config.userContentController.addUserScript(WKUserScript(source: "window.cpNativeKeyboard = true;", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        // The system's text size, from the page's first paint (and when it changes: below).
        config.userContentController.addUserScript(WKUserScript(source: Self.textSizeScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        // The page lays itself out under the notch and home bar (viewport-fit=cover, env(safe-area-inset-*)).
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.isOpaque = false
        web.backgroundColor = .systemBackground
        web.isInspectable = true
        web.accessibilityIdentifier = "commonplace-web"
        webView = web
        folders.webView = web
        speech.webView = web
        folders.showLibrary = { [weak self] in self?.showLibrary() }
        // The web view ends where the keyboard begins, and moves with it as it comes and goes:
        // the page is simply shorter while you type, so the bar above the keyboard and the
        // cursor are where the page thinks they are, with nothing for it to measure and no
        // moment when the keyboard covers them.
        let root = UIView()
        root.backgroundColor = .systemBackground
        web.translatesAutoresizingMaskIntoConstraints = false
        root.addSubview(web)
        // With no keyboard the guide is the bottom of the screen, not of the safe area: the page
        // lays itself out round the home indicator (env(safe-area-inset-bottom)).
        root.keyboardLayoutGuide.usesBottomSafeArea = false
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: root.topAnchor),
            web.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: root.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: Self.nativeKeyboard ? root.keyboardLayoutGuide.topAnchor : root.bottomAnchor),
        ])
        view = root
    }

    /// Whether the app keeps the page above the keyboard itself (the default), or leaves it to
    /// the page as a browser does. A way back without a new build, should an iOS release change
    /// how the keyboard and web views get on: open commonplace://keyboard/web (or /native) and
    /// start the app again.
    private static let nativeKeyboardKey = "keyboardByPage"
    static var nativeKeyboard: Bool { !UserDefaults.standard.bool(forKey: nativeKeyboardKey) }

    /// Tells the page whether the keyboard is up (its Hide keyboard button, and the room the
    /// formatting bar keeps for the home indicator: web/styles/format-bar.css).
    @objc private func keyboardMoved(_ note: Notification) {
        guard Self.nativeKeyboard, let end = (note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue, let window = view.window else { return }
        // A hardware keyboard leaves only a thin bar on screen: that isn't "up".
        let covered = window.bounds.intersection(window.convert(end, from: nil)).height
        webView.evaluateJavaScript("document.documentElement.classList.toggle('keyboard-up', \(covered > 120))", completionHandler: nil)
    }

    /// The text size chosen in Settings → Display & Brightness → Text Size (Dynamic Type) scales
    /// the whole page, as it does in other apps. Only up: smaller would put text boxes under the
    /// 16px at which iOS zooms the page for them.
    @objc private func textSizeChanged() {
        webView.evaluateJavaScript(Self.textSizeScript, completionHandler: nil)
    }

    /// CSS zoom on the page's root, which lays the page out again at the new size (the web
    /// view's own pageZoom only magnifies it, off the edge of the screen).
    private static var textSizeScript: String {
        let scale = UIFontMetrics(forTextStyle: .body).scaledValue(for: 17) / 17
        // No more than a fifth bigger: beyond that a phone's width has no room left for a note's
        // title beside its buttons.
        let zoom = (min(max(scale, 1), 1.2) * 100).rounded() / 100
        // Zoom scales lengths, the screen's height among them, so the app's height is divided by
        // it (--vvh: web/styles/layout.css; with the keyboard left to the page, web/main.tsx does it).
        return """
        (function () { var s = document.documentElement.style, z = \(zoom);
          s.zoom = z === 1 ? '' : String(z);
          if (window.cpNativeKeyboard) { if (z === 1) s.removeProperty('--vvh'); else s.setProperty('--vvh', 'calc(100dvh / ' + z + ')'); }
          else window.dispatchEvent(new Event('resize'));
        })()
        """
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        webView.hideFormBar()
        webView.scrollView.keyboardDismissMode = .interactive
        // Where it was last: the server's library, or folders on this iPhone.
        if pending == nil, UserDefaults.standard.bool(forKey: LocalFolders.startKey), LocalFolders.page != nil { showFolders() } else { webView.load(URLRequest(url: pending ?? server)) }
        pending = nil
        NotificationCenter.default.addObserver(self, selector: #selector(cameBack), name: UIApplication.didBecomeActiveNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(keyboardMoved), name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(textSizeChanged), name: UIContentSizeCategory.didChangeNotification, object: nil)
        // Signing in and out are fetches in the web client, not page loads: the cookie says so.
        webView.configuration.websiteDataStore.httpCookieStore.add(self)
    }

    nonisolated func cookiesDidChange(in cookieStore: WKHTTPCookieStore) {
        Task { @MainActor in keeper.check(cookieStore, force: true) }
    }

    @objc private func cameBack() {
        keeper.check(webView.configuration.websiteDataStore.httpCookieStore, force: true)
    }

    /// Folders on this iPhone: the standalone client from the app's bundle, with the app as its
    /// file system. It starts here next time, until the library is chosen again.
    func showFolders() {
        guard let page = LocalFolders.page else { return }
        UserDefaults.standard.set(true, forKey: LocalFolders.startKey)
        guard webView != nil, !LocalFolders.isPage(webView.url) else { return }
        webView.loadFileURL(page, allowingReadAccessTo: page)
    }

    /// The server's library.
    func showLibrary() {
        UserDefaults.standard.set(false, forKey: LocalFolders.startKey)
        folders.stopWatching()
        if webView != nil { webView.load(URLRequest(url: server)) }
    }

    /// A deep link (commonplace://open/<path>) or a universal link to one of the server's pages.
    func open(_ url: URL) {
        // commonplace://folders: folders on this iPhone; commonplace://library: back to the server's.
        if url.scheme == "commonplace", url.host == "folders" {
            if webView == nil { UserDefaults.standard.set(true, forKey: LocalFolders.startKey) } else { showFolders() }
            return
        }
        if url.scheme == "commonplace", url.host == "library" {
            if webView == nil { UserDefaults.standard.set(false, forKey: LocalFolders.startKey) } else { showLibrary() }
            return
        }
        // commonplace://capture: the widget's quick capture (F36), a sheet over the page.
        if url.scheme == "commonplace", url.host == "capture" {
            presentCapture()
            return
        }
        // commonplace://keyboard/web or /native: see `nativeKeyboard`. Takes effect at the next start.
        if url.scheme == "commonplace", url.host == "keyboard" {
            UserDefaults.standard.set(url.path == "/web", forKey: Self.nativeKeyboardKey)
            return
        }
        var target: URL?
        if url.scheme == "commonplace" {
            // commonplace://open/Projects/Roof → <server>/Projects/Roof
            var path = url.path
            if url.host != "open", let host = url.host { path = "/" + host + path }
            var c = URLComponents(url: server, resolvingAgainstBaseURL: false)!
            c.path = path.isEmpty ? "/" : path
            c.query = url.query
            target = c.url
        } else if url.host == server.host {
            target = url
        }
        guard let target else { return }
        // A link to one of the server's pages leaves the folders for it.
        folders.stopWatching()
        if webView == nil { pending = target } else { webView.load(URLRequest(url: target)) }
    }

    private func presentCapture() {
        guard presentedViewController == nil else { return }
        let sheet = UIHostingController(rootView: QuickCaptureView(close: { [weak self] in self?.dismiss(animated: true) }))
        sheet.sheetPresentationController?.detents = [.medium(), .large()]
        sheet.sheetPresentationController?.prefersGrabberVisible = true
        present(sheet, animated: true)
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
        // The page's own links to the app (commonplace://folders, …/library) stay in the app.
        if url.scheme == "commonplace", action.targetFrame?.isMainFrame != false {
            open(url)
            return (.cancel, preferences)
        }
        // Frames (dataviewjs's sandbox, embeds) load what they load; only the page itself is steered.
        if action.targetFrame?.isMainFrame == false { return (.allow, preferences) }
        if isOurs(url) { return (.allow, preferences) }
        openOutside(url)
        return (.cancel, preferences)
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        if let http = response.response as? HTTPURLResponse,
           (http.value(forHTTPHeaderField: "Content-Disposition") ?? "").lowercased().hasPrefix("attachment") {
            return .download
        }
        return response.canShowMIMEType ? .allow : .download
    }

    /// A new page: the last one's reading goes with it.
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        speech.pageLeft()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        keeper.check(webView.configuration.websiteDataStore.httpCookieStore)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    /// A link to `target="_blank"` or window.open: the server's pages here, anything else outside.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url {
            if isOurs(url) { webView.load(action.request) } else { openOutside(url) }
        }
        return nil
    }

    private func openOutside(_ url: URL) {
        if url.scheme == "http" || url.scheme == "https" {
            let safari = SFSafariViewController(url: url)
            safari.dismissButtonStyle = .close
            present(safari, animated: true)
        } else {
            // mailto:, tel:, maps and other apps' links
            UIApplication.shared.open(url)
        }
    }

    // MARK: Downloads: exports, bundles, pictures → the share sheet (Save to Files, AirDrop)

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String) async -> URL? {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let url = dir.appendingPathComponent(suggestedFilename.isEmpty ? "download" : suggestedFilename)
        downloads[download] = url
        return url
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let url = downloads.removeValue(forKey: download) else { return }
        let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = view
        sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        sheet.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: url.deletingLastPathComponent()) }
        present(sheet, animated: true)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloads.removeValue(forKey: download)
    }
}

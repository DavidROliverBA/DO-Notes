// Folders on the device (docs/ARCHITECTURE.md, "Folders on the device"): the app shows the
// standalone client from its own bundle (standalone/, one HTML file with no server behind it) and
// is that page's file system. The page asks through one message handler, `cpFolders`
// (standalone/nativeFolders.ts lists the messages); the app picks folders with the system's
// picker, keeps the right to open them again as bookmarks, reads and writes their files, and
// watches each open folder so the page hears when another app (or iCloud Drive, bringing in a
// change from another device) adds, changes, moves or removes a file.
//
// Safety: only the bundled page's own main frame is answered, never a page from the server or a
// frame inside a note. Paths are relative to a folder the person picked and can't climb out of it;
// hidden folders (.git, .obsidian, .trash) and node_modules aren't listed.

import Foundation
import WebKit
#if os(macOS)
import AppKit
#else
import UIKit
import UniformTypeIdentifiers
#endif

@MainActor
final class LocalFolders: NSObject, WKScriptMessageHandlerWithReply {
    static let handlerName = "cpFolders"
    /// The standalone client, built into the app (`bun run standalone`, then the app's build).
    static let page: URL? = Bundle.main.url(forResource: "commonplace", withExtension: "html")
    /// Whether the app last showed folders rather than the server's library: where it starts.
    static let startKey = "startInFolders"

    weak var webView: WKWebView?
    /// Back to the server's library.
    var showLibrary: () -> Void = {}

    private struct Known: Codable {
        var id: String
        var name: String
        var bookmark: Data
    }

    private static let listKey = "localFolders"
    private var roots: [String: URL] = [:]
    private var watchers: [String: FolderWatcher] = [:]
    #if os(iOS)
    private var picking: PickerDelegate?
    #endif

    func install(in config: WKWebViewConfiguration) {
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: Self.handlerName)
        // So the server's web client can offer the way here (web/lib/iphoneApp.ts).
        if Self.page != nil {
            config.userContentController.addUserScript(WKUserScript(source: "window.cpLocalFolders = true;", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
    }

    static func isPage(_ url: URL?) -> Bool {
        guard let url, let page, url.isFileURL else { return false }
        return url.standardizedFileURL.path == page.standardizedFileURL.path
    }

    /// The page is leaving: nothing is watched for it any more.
    func stopWatching() {
        watchers.values.forEach { $0.stop() }
        watchers.removeAll()
    }

    // MARK: Messages

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == "file", Self.isPage(webView?.url),
              let body = message.body as? [String: Any], let op = body["op"] as? String
        else {
            replyHandler(nil, "Not allowed")
            return
        }
        let id = body["id"] as? String ?? ""
        let path = body["path"] as? String ?? ""
        switch op {
        case "list":
            replyHandler(known().map { ["id": $0.id, "name": $0.name] }, nil)
        case "pick":
            pick { [weak self] url in
                guard let self, let url else { return replyHandler(NSNull(), nil) }
                do {
                    let k = try self.remember(url)
                    replyHandler(["id": k.id, "name": k.name], nil)
                } catch {
                    replyHandler(nil, "That folder couldn't be opened: \(error.localizedDescription)")
                }
            }
        case "forget":
            watchers.removeValue(forKey: id)?.stop()
            roots.removeValue(forKey: id)?.stopAccessingSecurityScopedResource()
            save(known().filter { $0.id != id })
            replyHandler(NSNull(), nil)
        case "library":
            replyHandler(NSNull(), nil)
            showLibrary()
        case "watch":
            guard let root = root(id) else { return replyHandler(nil, Self.gone) }
            if watchers[id] == nil {
                watchers[id] = FolderWatcher(root: root) { [weak self] in
                    self?.webView?.evaluateJavaScript("window.dispatchEvent(new CustomEvent('cp-folder-changed', { detail: \(Self.js(id)) }))", completionHandler: nil)
                }
            }
            replyHandler(NSNull(), nil)
        case "unwatch":
            watchers.removeValue(forKey: id)?.stop()
            replyHandler(NSNull(), nil)
        case "tree", "read", "data", "write", "remove":
            guard let root = root(id) else { return replyHandler(nil, Self.gone) }
            let text = body["text"] as? String
            let base64 = body["base64"] as? String
            let watcher = watchers[id]
            Task.detached(priority: .userInitiated) {
                let result: Result<Any, Error> = Result {
                    switch op {
                    case "tree": return FolderFiles.tree(root)
                    case "read": return try FolderFiles.read(root, path, asText: true)
                    case "data": return try FolderFiles.read(root, path, asText: false)
                    case "write":
                        guard let data = text.map({ Data($0.utf8) }) ?? base64.flatMap({ Data(base64Encoded: $0) }) else { throw FolderError.badRequest }
                        let out = try FolderFiles.write(root, path, data)
                        // Our own write isn't news to the page.
                        watcher?.wrote(path, modified: out["modified"] as? Double ?? 0, size: data.count)
                        return out
                    default:
                        try FolderFiles.remove(root, path)
                        watcher?.removed(path)
                        return NSNull()
                    }
                }
                await MainActor.run {
                    switch result {
                    case .success(let value): replyHandler(value, nil)
                    case .failure(let error): replyHandler(nil, (error as? FolderError)?.message ?? error.localizedDescription)
                    }
                }
            }
        default:
            replyHandler(nil, "Unknown request")
        }
    }

    private static let gone = "That folder can't be opened any more. Open it again from the list of folders."

    private static func js(_ s: String) -> String {
        let data = (try? JSONSerialization.data(withJSONObject: [s])) ?? Data("[\"\"]".utf8)
        return String(String(decoding: data, as: UTF8.self).dropFirst().dropLast())
    }

    // MARK: The folders opened before

    private func known() -> [Known] {
        guard let data = UserDefaults.standard.data(forKey: Self.listKey) else { return [] }
        return (try? JSONDecoder().decode([Known].self, from: data)) ?? []
    }

    private func save(_ list: [Known]) {
        UserDefaults.standard.set(try? JSONEncoder().encode(list), forKey: Self.listKey)
    }

    #if os(macOS)
    private static let makeOptions: URL.BookmarkCreationOptions = [.withSecurityScope]
    private static let readOptions: URL.BookmarkResolutionOptions = [.withSecurityScope]
    #else
    private static let makeOptions: URL.BookmarkCreationOptions = []
    private static let readOptions: URL.BookmarkResolutionOptions = []
    #endif

    /// A folder just picked: kept for next time, the last opened first. Picked again, it's the same one.
    private func remember(_ url: URL) throws -> Known {
        let scoped = url.startAccessingSecurityScopedResource()
        let bookmark = try url.bookmarkData(options: Self.makeOptions, includingResourceValuesForKeys: nil, relativeTo: nil)
        var list = known()
        let path = url.standardizedFileURL.path
        if let same = list.first(where: { root($0.id)?.standardizedFileURL.path == path }) {
            if scoped { url.stopAccessingSecurityScopedResource() }
            list.removeAll { $0.id == same.id }
            save([same] + list)
            return same
        }
        let k = Known(id: UUID().uuidString, name: url.lastPathComponent, bookmark: bookmark)
        roots[k.id] = url
        save([k] + list)
        return k
    }

    /// A known folder, with the right to read and write it for as long as the app runs.
    private func root(_ id: String) -> URL? {
        if let url = roots[id] { return url }
        var list = known()
        guard let at = list.firstIndex(where: { $0.id == id }) else { return nil }
        var stale = false
        guard let url = try? URL(resolvingBookmarkData: list[at].bookmark, options: Self.readOptions, relativeTo: nil, bookmarkDataIsStale: &stale) else { return nil }
        guard url.startAccessingSecurityScopedResource() || FileManager.default.isReadableFile(atPath: url.path) else { return nil }
        if stale, let fresh = try? url.bookmarkData(options: Self.makeOptions, includingResourceValuesForKeys: nil, relativeTo: nil) {
            list[at].bookmark = fresh
            list[at].name = url.lastPathComponent
            save(list)
        }
        roots[id] = url
        return url
    }

    // MARK: The system's folder picker

    private func pick(_ done: @escaping @MainActor (URL?) -> Void) {
        #if DEBUG
        // Tests can't work the system's picker: they name the folder instead (Tests/UI/FoldersTests.swift).
        if let path = ProcessInfo.processInfo.environment["CP_TEST_FOLDER"] { return done(URL(fileURLWithPath: path, isDirectory: true)) }
        #endif
        #if os(macOS)
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.canCreateDirectories = true
        panel.allowsMultipleSelection = false
        panel.prompt = "Open"
        panel.message = "Choose a folder of Markdown notes."
        if let window = webView?.window {
            panel.beginSheetModal(for: window) { r in Task { @MainActor in done(r == .OK ? panel.url : nil) } }
        } else {
            done(panel.runModal() == .OK ? panel.url : nil)
        }
        #else
        guard let from = webView?.window?.rootViewController else { return done(nil) }
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder])
        let delegate = PickerDelegate { [weak self] url in
            self?.picking = nil
            done(url)
        }
        picking = delegate
        picker.delegate = delegate
        picker.allowsMultipleSelection = false
        (from.presentedViewController ?? from).present(picker, animated: true)
        #endif
    }
}

#if os(iOS)
private final class PickerDelegate: NSObject, UIDocumentPickerDelegate {
    private let done: @MainActor (URL?) -> Void
    init(done: @escaping @MainActor (URL?) -> Void) { self.done = done }
    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        MainActor.assumeIsolated { done(urls.first) }
    }
    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        MainActor.assumeIsolated { done(nil) }
    }
}
#endif

enum FolderError: Error {
    case outside, missing, badRequest, tooBig
    var message: String {
        switch self {
        case .outside: "That file isn't inside the folder."
        case .missing: "That file isn't in the folder any more."
        case .badRequest: "The file couldn't be saved."
        case .tooBig: "That file is too big to open here."
        }
    }
}

/// Reading and writing a picked folder's files. Off the main thread; file coordination, so iCloud
/// Drive and other apps' file providers see each read and write (and fetch a file not yet here).
enum FolderFiles {
    private static let keys: [URLResourceKey] = [.isRegularFileKey, .isDirectoryKey, .contentModificationDateKey, .fileSizeKey]
    /// The most of one file handed to the page (a note is text; this is for pictures and PDFs).
    private static let maxBytes = 64 * 1024 * 1024

    static func skipped(_ name: String) -> Bool { name.hasPrefix(".") || name == "node_modules" }

    /// Every file under the folder: its path from the folder, when it changed (ms), its size.
    static func walk(_ root: URL, _ each: (String, Double, Int) -> Void) {
        let fm = FileManager.default
        let base = root.standardizedFileURL.path
        guard let all = fm.enumerator(at: root, includingPropertiesForKeys: keys, options: []) else { return }
        for case let url as URL in all {
            let name = url.lastPathComponent
            if skipped(name) {
                // A note iCloud Drive hasn't brought to this device yet: ask for it. It's listed once it's here.
                if name.hasSuffix(".md.icloud") { try? fm.startDownloadingUbiquitousItem(at: url) }
                all.skipDescendants()
                continue
            }
            guard let v = try? url.resourceValues(forKeys: Set(keys)), v.isRegularFile == true else { continue }
            let full = url.standardizedFileURL.path
            guard full.hasPrefix(base + "/") else { continue }
            each(String(full.dropFirst(base.count + 1)), ((v.contentModificationDate?.timeIntervalSince1970 ?? 0) * 1000).rounded(), v.fileSize ?? 0)
        }
    }

    static func tree(_ root: URL) -> [[String: Any]] {
        var out: [[String: Any]] = []
        walk(root) { path, modified, size in out.append(["path": path, "modified": modified, "size": size]) }
        return out
    }

    /// The file a path names, inside the folder: no climbing out with `..`, an absolute path, a
    /// hidden folder, or a link that leads elsewhere.
    static func resolve(_ root: URL, _ path: String) throws -> URL {
        let parts = path.split(separator: "/", omittingEmptySubsequences: false).map(String.init)
        guard !path.isEmpty, !parts.contains(where: { $0.isEmpty || $0 == "." || $0 == ".." || $0.contains("\0") }), !parts.dropLast().contains(where: skipped) else { throw FolderError.outside }
        let url = parts.reduce(root) { $0.appendingPathComponent($1) }
        let base = root.resolvingSymlinksInPath().standardizedFileURL.path
        let real = url.resolvingSymlinksInPath().standardizedFileURL.path
        guard real.hasPrefix(base + "/") else { throw FolderError.outside }
        return url
    }

    private static func modified(_ url: URL) -> Double {
        let date = (try? url.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate
        return ((date?.timeIntervalSince1970 ?? 0) * 1000).rounded()
    }

    static func read(_ root: URL, _ path: String, asText: Bool) throws -> [String: Any] {
        let url = try resolve(root, path)
        var data: Data?
        var failure: Error?
        var coordination: NSError?
        NSFileCoordinator().coordinate(readingItemAt: url, options: [], error: &coordination) { at in
            do {
                if let size = try at.resourceValues(forKeys: [.fileSizeKey]).fileSize, size > maxBytes { throw FolderError.tooBig }
                data = try Data(contentsOf: at)
            } catch {
                failure = error
            }
        }
        if let failure = failure as? FolderError { throw failure }
        guard let data else { throw FolderError.missing }
        _ = coordination
        return asText ? ["text": String(decoding: data, as: UTF8.self), "modified": modified(url)] : ["base64": data.base64EncodedString(), "modified": modified(url)]
    }

    static func write(_ root: URL, _ path: String, _ data: Data) throws -> [String: Any] {
        let url = try resolve(root, path)
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        var failure: Error?
        var coordination: NSError?
        NSFileCoordinator().coordinate(writingItemAt: url, options: [], error: &coordination) { at in
            do { try data.write(to: at, options: .atomic) } catch { failure = error }
        }
        if let failure = failure ?? coordination { throw failure }
        return ["modified": modified(url)]
    }

    static func remove(_ root: URL, _ path: String) throws {
        let url = try resolve(root, path)
        guard FileManager.default.fileExists(atPath: url.path) else { return }
        var failure: Error?
        var coordination: NSError?
        NSFileCoordinator().coordinate(writingItemAt: url, options: .forDeleting, error: &coordination) { at in
            do { try FileManager.default.removeItem(at: at) } catch { failure = error }
        }
        if let failure = failure ?? coordination { throw failure }
    }
}

/// Watches a folder for as long as the page has it open: a look every second or two at each file's
/// name, time and size, which is cheap, works the same for a folder on the device, on a drive or
/// in iCloud Drive, and needs nothing from whatever made the change. A big folder is looked at
/// less often, so the looking never takes more than about a tenth of the time.
final class FolderWatcher: @unchecked Sendable {
    private let root: URL
    private let changed: @MainActor () -> Void
    private let queue = DispatchQueue(label: "commonplace.folder-watch", qos: .utility)
    private var timer: DispatchSourceTimer?
    /// Each file's name, time and size as one number, as last seen.
    private var seen: [String: Int] = [:]
    private var stopped = false

    init(root: URL, changed: @escaping @MainActor () -> Void) {
        self.root = root
        self.changed = changed
        queue.async { [weak self] in
            guard let self else { return }
            self.seen = self.files()
            self.schedule(after: 1.5)
        }
    }

    func stop() {
        queue.async { [weak self] in
            self?.stopped = true
            self?.timer?.cancel()
            self?.timer = nil
        }
    }

    /// The page wrote a file itself: that one change isn't news to it (any other still is).
    func wrote(_ path: String, modified: Double, size: Int) {
        queue.async { [weak self] in self?.seen[path] = Self.mark(path, modified, size) }
    }

    func removed(_ path: String) {
        queue.async { [weak self] in self?.seen[path] = nil }
    }

    private func schedule(after seconds: Double) {
        guard !stopped else { return }
        let t = DispatchSource.makeTimerSource(queue: queue)
        t.schedule(deadline: .now() + seconds)
        t.setEventHandler { [weak self] in self?.look() }
        timer = t
        t.resume()
    }

    private func look() {
        let start = Date()
        let now = files()
        if now != seen {
            seen = now
            let changed = self.changed
            Task { @MainActor in changed() }
        }
        schedule(after: max(1.5, Date().timeIntervalSince(start) * 10))
    }

    private static func mark(_ path: String, _ modified: Double, _ size: Int) -> Int {
        var h = Hasher()
        h.combine(path)
        h.combine(modified)
        h.combine(size)
        return h.finalize()
    }

    private func files() -> [String: Int] {
        var out: [String: Int] = [:]
        FolderFiles.walk(root) { path, modified, size in out[path] = Self.mark(path, modified, size) }
        return out
    }
}

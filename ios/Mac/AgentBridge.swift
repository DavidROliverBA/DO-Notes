// The Mac app's way to the agent helper on this Mac (F46, agent-helper/do-notes-agent.ts).
//
// A web view won't let a page served over https open a plain socket to 127.0.0.1 (WebKit treats
// it as mixed content, where Chrome makes an exception for this Mac). So in the app the page asks
// here, and the app opens the socket for it and passes each message both ways (web/lib/
// agentHelper.ts has the page's side). The app adds nothing and reads nothing: pairing, tokens
// and the agents on offer stay between the page and the helper.
//
// Only the server's own page may ask, only for ws://127.0.0.1:<port>/agent, and the helper is
// told the page's origin as a browser would tell it, so a pairing made here is this origin's.

import Foundation
import WebKit

@MainActor
final class AgentBridge: NSObject, WKScriptMessageHandler {
    static let handlerName = "agentHelper"
    weak var webView: WKWebView?
    private var sockets: [Int: URLSessionWebSocketTask] = [:]
    private let session = URLSession(configuration: .ephemeral)

    func install(in config: WKWebViewConfiguration) {
        config.userContentController.add(self, contentWorld: .page, name: Self.handlerName)
    }

    /// The page is leaving: its sockets go, and with them the agents the helper started for it.
    func closeAll() {
        sockets.values.forEach { $0.cancel(with: .goingAway, reason: nil) }
        sockets.removeAll()
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any], let op = body["op"] as? String, let id = body["id"] as? Int else { return }
        switch op {
        case "open":
            guard let origin = Self.origin(of: message.frameInfo.securityOrigin), origin == Self.origin(of: AppConfig.serverURL),
                  let text = body["url"] as? String, let url = URL(string: text), Self.isHelper(url), sockets[id] == nil else {
                return tell(id, "error", "")
            }
            var request = URLRequest(url: url)
            request.setValue(origin, forHTTPHeaderField: "Origin")
            request.timeoutInterval = 5
            let task = session.webSocketTask(with: request)
            sockets[id] = task
            task.resume()
            // A ping is answered once the socket is open: that is the page's "open".
            task.sendPing { [weak self] error in
                Task { @MainActor in
                    guard let self, self.sockets[id] === task else { return }
                    if error == nil {
                        self.tell(id, "open", "")
                        self.listen(id, task)
                    } else {
                        self.sockets[id] = nil
                        self.tell(id, "error", "")
                        self.tell(id, "close", "")
                    }
                }
            }
        case "send":
            guard let task = sockets[id], let data = body["data"] as? String else { return }
            task.send(.string(data)) { _ in }
        case "close":
            sockets.removeValue(forKey: id)?.cancel(with: .normalClosure, reason: nil)
            tell(id, "close", "")
        default:
            break
        }
    }

    private func listen(_ id: Int, _ task: URLSessionWebSocketTask) {
        task.receive { [weak self] result in
            Task { @MainActor in
                guard let self, self.sockets[id] === task else { return }
                switch result {
                case .success(.string(let text)):
                    self.tell(id, "message", text)
                    self.listen(id, task)
                case .success:
                    self.listen(id, task)
                case .failure:
                    self.sockets[id] = nil
                    self.tell(id, "close", "")
                }
            }
        }
    }

    /// Hand the page one event of one of its sockets.
    private func tell(_ id: Int, _ kind: String, _ data: String) {
        guard let json = try? JSONEncoder().encode(data), let literal = String(data: json, encoding: .utf8) else { return }
        webView?.evaluateJavaScript("window.cpAgentSocket && window.cpAgentSocket(\(id), '\(kind)', \(literal))")
    }

    /// Only the helper's own address on this Mac: never another host, port range or path.
    static func isHelper(_ url: URL) -> Bool {
        url.scheme == "ws" && url.host == "127.0.0.1" && url.path == "/agent" && url.query == nil && (url.port ?? 0) >= 1024
    }

    private static func origin(of o: WKSecurityOrigin) -> String? {
        guard o.protocol == "https" || o.protocol == "http", !o.host.isEmpty else { return nil }
        return o.port == 0 ? "\(o.protocol)://\(o.host)" : "\(o.protocol)://\(o.host):\(o.port)"
    }
    private static func origin(of url: URL) -> String? {
        guard let scheme = url.scheme, let host = url.host else { return nil }
        return url.port.map { "\(scheme)://\(host):\($0)" } ?? "\(scheme)://\(host)"
    }
}

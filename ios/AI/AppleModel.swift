// Apple Intelligence for the web client (web/lib/appleModel.ts): the language model built into
// the iPhone or Mac answers an assistant's question on the device. The server finds the notes and
// writes the prompt (src/ai.ts, deviceTurn); this runs it with Foundation Models and sends the
// answer back to the page as it grows. Only the server's own pages may ask.

import FoundationModels
import WebKit

final class AppleModel: NSObject, WKScriptMessageHandler {
    private var tasks: [String: Task<Void, Never>] = [:]

    /// Offers the model to pages in this configuration: a handler to ask it, and at each page load
    /// whether it's ready (window.cpAppleModel).
    static func install(in config: WKWebViewConfiguration) {
        config.userContentController.add(AppleModel(), name: "appleModel")
        config.userContentController.addUserScript(WKUserScript(source: "window.cpAppleModel = \(statusJSON());", injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }

    /// Whether the model is ready, why not in words for people, and how many tokens it holds.
    private static func status() -> (available: Bool, reason: String?, contextSize: Int?) {
        guard #available(iOS 26.0, macOS 26.0, *) else { return (false, "Apple Intelligence needs iOS 26 or macOS 26 or later.", nil) }
        let model = SystemLanguageModel.default
        var size: Int?
        if #available(iOS 26.4, macOS 26.4, *) { size = model.contextSize }
        switch model.availability {
        case .available:
            return (true, nil, size)
        case .unavailable(.deviceNotEligible):
            return (false, "This device can't run Apple Intelligence.", nil)
        case .unavailable(.appleIntelligenceNotEnabled):
            return (false, "Turn on Apple Intelligence in Settings → Apple Intelligence & Siri.", nil)
        case .unavailable(.modelNotReady):
            return (false, "Apple Intelligence is still getting ready (downloading). Try again in a while.", nil)
        case .unavailable:
            return (false, "Apple Intelligence isn't available on this device.", nil)
        }
    }

    private static func statusJSON() -> String {
        let s = status()
        var out: [String: Any] = ["available": s.available]
        if let r = s.reason { out["reason"] = r }
        if let c = s.contextSize { out["contextSize"] = c }
        let data = (try? JSONSerialization.data(withJSONObject: out)) ?? Data("{}".utf8)
        return String(decoding: data, as: UTF8.self)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        // Only the server's own pages, never another site the web view has been sent to.
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.host == AppConfig.serverURL.host,
              let body = message.body as? [String: Any], let op = body["op"] as? String, let id = body["id"] as? String
        else { return }
        let web = message.webView
        switch op {
        case "cancel":
            tasks.removeValue(forKey: id)?.cancel()
        case "generate":
            let instructions = body["instructions"] as? String ?? ""
            let prompt = body["prompt"] as? String ?? ""
            tasks[id] = Task { @MainActor [weak self, weak web] in
                await self?.generate(id: id, instructions: instructions, prompt: prompt, to: web)
                self?.tasks[id] = nil
            }
        default:
            break
        }
    }

    @MainActor
    private func generate(id: String, instructions: String, prompt: String, to web: WKWebView?) async {
        let s = Self.status()
        guard s.available, #available(iOS 26.0, macOS 26.0, *) else {
            return send(["id": id, "error": s.reason ?? "Apple Intelligence isn't available here."], to: web)
        }
        do {
            let session = LanguageModelSession(instructions: instructions)
            var text = ""
            var sent = Date.distantPast
            for try await snapshot in session.streamResponse(to: prompt) {
                text = snapshot.content
                // A few times a second is enough to read it growing.
                if Date().timeIntervalSince(sent) > 0.08 {
                    send(["id": id, "text": text], to: web)
                    sent = Date()
                }
            }
            send(["id": id, "text": text, "done": true], to: web)
        } catch is CancellationError {
            // stopped from the page: it has already moved on
        } catch {
            send(["id": id, "error": Self.words(error)], to: web)
        }
    }

    /// What went wrong, for people.
    private static func words(_ error: Error) -> String {
        if #available(iOS 26.0, macOS 26.0, *), let e = error as? LanguageModelSession.GenerationError {
            switch e {
            case .exceededContextWindowSize:
                return "That's more than Apple's on-device model can hold. Start a new conversation, or ask about something smaller."
            case .guardrailViolation, .refusal:
                return "Apple's model wouldn't answer that."
            case .unsupportedLanguageOrLocale:
                return "Apple's model doesn't support this language yet."
            case .assetsUnavailable:
                return "Apple Intelligence is still getting ready (downloading). Try again in a while."
            case .rateLimited, .concurrentRequests:
                return "Apple's model is busy. Try again in a moment."
            default:
                break
            }
        }
        return "Apple Intelligence couldn't answer: \(error.localizedDescription)"
    }

    @MainActor
    private func send(_ detail: [String: Any], to web: WKWebView?) {
        web?.callAsyncJavaScript("window.dispatchEvent(new CustomEvent('cp-apple-model', { detail }))", arguments: ["detail": detail], in: nil, in: .page, completionHandler: nil)
    }
}

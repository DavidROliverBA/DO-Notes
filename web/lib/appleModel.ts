// Apple Intelligence: the language model on the iPhone or Mac, reached through the DO Notes app
// (ios/Shared/AppleModel.swift). The app says at page load whether the model is ready
// (window.cpAppleModel), takes a prompt through its `appleModel` message handler, and sends the
// answer back as it grows, in `cp-apple-model` events. In a browser there's no app, so none of it.

interface Status {
  available: boolean;
  /** Why not, in words for people, when it isn't. */
  reason?: string;
  /** How many tokens the model holds. */
  contextSize?: number;
}

declare global {
  interface Window {
    cpAppleModel?: Status;
    webkit?: { messageHandlers?: Record<string, { postMessage(m: unknown): void }> };
  }
}

/** Whether this is the app with Apple's model ready, and why not if it isn't. */
export function appleModel(): Status {
  const s = window.cpAppleModel;
  if (!s || !window.webkit?.messageHandlers?.appleModel)
    return { available: false, reason: "Apple Intelligence runs in the DO Notes app on an iPhone or Mac. Open this conversation there, or choose another assistant." };
  return s;
}

/** Run a prompt on the device's model. `onText` gets the whole answer so far as it grows; the
 *  promise resolves with the finished answer, or rejects with a message for people. */
export function generate(instructions: string, prompt: string, onText: (text: string) => void, signal?: AbortSignal): Promise<string> {
  const status = appleModel();
  if (!status.available) return Promise.reject(new Error(status.reason ?? "Apple Intelligence isn't available here"));
  const id = Math.random().toString(36).slice(2);
  const handler = window.webkit!.messageHandlers!.appleModel!;
  return new Promise((resolve, reject) => {
    const done = () => {
      window.removeEventListener("cp-apple-model", listen);
      signal?.removeEventListener("abort", stop);
    };
    const listen = (e: Event) => {
      const d = (e as CustomEvent<{ id: string; text?: string; done?: boolean; error?: string }>).detail;
      if (d?.id !== id) return;
      if (d.error) return done(), reject(new Error(d.error));
      if (d.text !== undefined) onText(d.text);
      if (d.done) done(), resolve(d.text ?? "");
    };
    const stop = () => {
      handler.postMessage({ op: "cancel", id });
      done();
      reject(new DOMException("Stopped", "AbortError"));
    };
    window.addEventListener("cp-apple-model", listen);
    signal?.addEventListener("abort", stop);
    handler.postMessage({ op: "generate", id, instructions, prompt });
  });
}

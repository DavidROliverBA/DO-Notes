// Listen in the DO Notes apps (F47 step 2): Apple's own voices, through the app's speech bridge
// (ios/Speech/SpeechBridge.swift). The page hands over the note's sentences and where to start,
// and the app reads on by itself, so it carries on with the iPhone locked and the page asleep;
// it says which sentence it's on, and when the lock screen (or a Mac's media keys) paused or
// moved it. Where there's no bridge, the browser's own speech is used (web/lib/listen.ts).

import type { Engine, Queue, Voice } from "./listen";

type Bridge = { postMessage(m: Record<string, unknown>): void };
interface Info {
  voices: Voice[];
  /** Whether Personal Voice may be asked for ("ask"), is allowed, refused, or not on this device. */
  personal: "ask" | "allowed" | "denied" | "unsupported";
}
type FromApp =
  | { t: "at"; id: number; i: number }
  | { t: "seek"; id: number; i: number }
  | { t: "paused"; id: number }
  | { t: "end"; id: number }
  | { t: "voices"; info: Info };

interface AppWindow {
  webkit?: { messageHandlers?: { speech?: Bridge } };
  cpSpeechInfo?: Info;
  cpSpeech?: (e: FromApp) => void;
}

/** The app's speech, or null in a browser. */
export function appEngine(): Engine | null {
  const w = (typeof window !== "undefined" ? window : {}) as AppWindow;
  const app = w.webkit?.messageHandlers?.speech;
  if (!app) return null;
  let info: Info = w.cpSpeechInfo ?? { voices: [], personal: "unsupported" };
  const voiceListeners = new Set<() => void>();
  let reading = 0;
  let current: Queue | null = null;
  w.cpSpeech = (e) => {
    if (e.t === "voices") {
      info = e.info;
      voiceListeners.forEach((f) => f());
      return;
    }
    if (e.id !== reading || !current) return;
    if (e.t === "at") current.at(e.i, true);
    else if (e.t === "seek") current.at(e.i, false);
    else if (e.t === "paused") current.paused();
    else if (e.t === "end") current.end();
  };
  const queue = (q: Queue) => {
    current = q;
    app.postMessage({ op: "queue", id: ++reading, sentences: q.sentences, from: q.from, voice: q.voice, rate: q.rate, title: q.title });
  };
  return {
    voices: () => info.voices,
    speak(text, voice, rate, done) {
      queue({ sentences: [{ text, gap: 0 }], from: 0, voice, rate, title: "", at() {}, paused() {}, end: done });
    },
    queue,
    seek: (i) => app.postMessage({ op: "seek", i }),
    cancel: () => app.postMessage({ op: "stop" }),
    release() {
      current = null;
      reading++;
      app.postMessage({ op: "release" });
    },
    onVoices: (f) => void voiceListeners.add(f),
    canAskPersonal: () => info.personal === "ask",
    askPersonal: () => app.postMessage({ op: "personal" }),
  };
}

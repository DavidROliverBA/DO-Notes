// The page's side of Record with Kokoro (F47): the speaker the agent helper starts on this Mac
// (agent-helper/do-notes-speak.ts), reached over the helper's socket like an agent. It turns
// sentences into audio and hands it back; the page saves it. JSON, one message a line.

import { connectHelper, type AgentChannel, type Helper, HelperError, helperIsThere } from "./agentHelper";

export interface KokoroVoice {
  id: string;
  name: string;
  accent: "American" | "British";
  gender: string;
  /** The makers' grade, A to F. */
  grade: string;
}

type FromSpeaker =
  | { t: "voices"; voices: KokoroVoice[] }
  | { t: "loading"; done: number; total: number }
  | { t: "progress"; id: string; done: number; total: number }
  | { t: "chunk"; id: string; data: string }
  | { t: "done"; id: string; mime: string; seconds: number; bytes: number }
  | { t: "error"; id?: string; message: string };

export interface Speaker {
  voices(): Promise<KokoroVoice[]>;
  /** A few words in a voice, to hear it. */
  sample(text: string, voice: string, speed: number): Promise<Blob>;
  /** The whole recording, as AAC (.m4a). `progress` has sentences done of all; `loading`, the model's download. */
  record(
    sentences: { text: string; pause: string }[],
    o: { voice: string; speed: number; kbps: 64 | 32 },
    progress: (done: number, total: number) => void,
  ): { done: Promise<{ audio: Blob; seconds: number }>; cancel(): void };
  /** The model downloading, the first time: bytes done of all. */
  onLoading(f: (done: number, total: number) => void): void;
  close(): void;
}

/** Why there's no speaker: no helper, not paired, or a helper installed without it. */
export class NoSpeaker extends Error {
  constructor(public kind: "absent" | "unpaired" | "not-installed", message: string) {
    super(message);
  }
}

export async function openSpeaker(): Promise<Speaker> {
  let helper: Helper;
  try {
    helper = await connectHelper();
  } catch (e) {
    // Not paired says nothing about whether a helper is there at all: ask.
    const kind = e instanceof HelperError && e.kind === "unpaired" && (await helperIsThere()) ? "unpaired" : "absent";
    throw new NoSpeaker(kind, e instanceof Error ? e.message : String(e));
  }
  if (!helper.speaker) {
    helper.close();
    throw new NoSpeaker("not-installed", "The agent helper on this Mac was installed without Kokoro");
  }
  let ch: AgentChannel;
  try {
    ch = await helper.start(helper.speaker.id, "speech");
  } catch (e) {
    helper.close();
    throw e;
  }
  let n = 0;
  const waiting = new Map<string, { chunks: string[]; progress?: (d: number, t: number) => void; resolve: (r: { audio: Blob; seconds: number }) => void; reject: (e: Error) => void }>();
  let wantVoices: { resolve: (v: KokoroVoice[]) => void; reject: (e: Error) => void } | null = null;
  let loading: (d: number, t: number) => void = () => {};
  const failAll = (e: Error) => {
    for (const w of waiting.values()) w.reject(e);
    waiting.clear();
    wantVoices?.reject(e);
    wantVoices = null;
  };
  ch.onLine((line) => {
    let m: FromSpeaker;
    try {
      m = JSON.parse(line);
    } catch {
      return;
    }
    if (m.t === "voices") (wantVoices?.resolve(m.voices), (wantVoices = null));
    else if (m.t === "loading") loading(m.done, m.total);
    else if (m.t === "progress") waiting.get(m.id)?.progress?.(m.done, m.total);
    else if (m.t === "chunk") waiting.get(m.id)?.chunks.push(m.data);
    else if (m.t === "done") {
      const w = waiting.get(m.id);
      if (!w) return;
      waiting.delete(m.id);
      const parts = w.chunks.map((c) => Uint8Array.from(atob(c), (ch) => ch.charCodeAt(0)));
      w.resolve({ audio: new Blob(parts, { type: m.mime }), seconds: m.seconds });
    } else if (m.t === "error") {
      const e = new Error(m.message);
      if (m.id && waiting.has(m.id)) (waiting.get(m.id)!.reject(e), waiting.delete(m.id));
      else if (wantVoices) (wantVoices.reject(e), (wantVoices = null));
    }
  });
  ch.onExit(() => failAll(new Error("Kokoro stopped on this Mac")));
  const ask = (m: object, progress?: (d: number, t: number) => void) => {
    const id = `j${++n}`;
    const done = new Promise<{ audio: Blob; seconds: number }>((resolve, reject) => waiting.set(id, { chunks: [], progress, resolve, reject }));
    ch.send(JSON.stringify({ ...m, id }));
    return { id, done };
  };
  return {
    voices: () =>
      new Promise((resolve, reject) => {
        wantVoices = { resolve, reject };
        ch.send(JSON.stringify({ t: "voices" }));
      }),
    sample: async (text, voice, speed) => (await ask({ t: "sample", text, voice, speed }).done).audio,
    record(sentences, o, progress) {
      const { id, done } = ask({ t: "record", sentences, voice: o.voice, speed: o.speed, kbps: o.kbps }, progress);
      return { done, cancel: () => ch.send(JSON.stringify({ t: "cancel", id })) };
    },
    onLoading: (f) => void (loading = f),
    close() {
      ch.stop();
      helper.close();
    },
  };
}

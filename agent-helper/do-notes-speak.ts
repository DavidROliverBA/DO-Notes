#!/usr/bin/env bun
// do-notes-speak: Kokoro, an open text-to-speech model, for DO Notes's "Record with Kokoro"
// (F47, docs/design/F47.md). The agent helper (do-notes-agent.ts) starts it like an agent, when
// a paired page asks, and passes lines both ways; `install` puts it in its own folder with the
// one library it needs (kokoro-js), so the helper itself stays one file with none.
//
// It runs on this Mac only and calls nothing on the internet but the model's one download, the
// first time it's used (about 310 MB, from Hugging Face, into ./models). Text in, audio out: it
// is given no DO Notes token and saves nothing; the page saves the recording.
//
// JSON, one message a line. From the page:
//   { t: "voices" }
//   { t: "sample", id, text, voice, speed }                      a few words, as WAV
//   { t: "record", id, sentences: [{ text, pause }], voice, speed, kbps: 64 | 32 }
//   { t: "cancel", id }
// To the page:
//   { t: "voices", voices: [{ id, name, accent, gender, grade }] }
//   { t: "loading", done, total }   the model downloading, the first time
//   { t: "progress", id, done, total }
//   { t: "chunk", id, data }        the audio, base64, in pieces of at most 1 MB
//   { t: "done", id, mime, seconds, bytes }
//   { t: "error", id?, message }

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

/** The longest text a recording takes: as a saved article (src/article.ts). */
const MAX_CHARS = 600_000;
/** Kokoro reads up to about 500 phonemes at once; longer sentences are read in pieces. */
const MAX_PIECE = 300;
const CHUNK = 1024 * 1024;
/** Silence after a sentence, a line and a heading, in seconds. */
const GAP = { sentence: 0.05, line: 0.3, heading: 0.6 } as const;
const RATE = 24_000;

type Pause = keyof typeof GAP;
type FromPage =
  | { t: "voices" }
  | { t: "sample"; id: string; text: string; voice: string; speed: number }
  | { t: "record"; id: string; sentences: { text: string; pause?: Pause }[]; voice: string; speed: number; kbps: number }
  | { t: "cancel"; id: string };

const say = (m: object): void => void process.stdout.write(`${JSON.stringify(m)}\n`);

interface Tts {
  voices: Record<string, { name: string; language: string; gender: string; overallGrade: string }>;
  generate(text: string, o: { voice: string; speed: number }): Promise<{ audio: Float32Array; sampling_rate: number }>;
}

let loading: Promise<Tts> | null = null;
/** The model, loaded once: full precision (on this Mac it was both faster and better than q8). */
function model(): Promise<Tts> {
  loading ??= (async () => {
    const { KokoroTTS } = await import("kokoro-js");
    const { env } = await import("@huggingface/transformers");
    env.cacheDir = process.env.DO_NOTES_SPEAK_MODELS || join(dirname(import.meta.path), "models");
    let last = 0;
    return (await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
      dtype: "fp32",
      device: "cpu",
      progress_callback: (p: { status?: string; loaded?: number; total?: number }) => {
        // Only while downloading, and at most every half second.
        if (p.status === "progress" && p.total && Date.now() - last > 500) {
          last = Date.now();
          say({ t: "loading", done: p.loaded ?? 0, total: p.total });
        }
      },
    })) as unknown as Tts;
  })();
  loading.catch(() => (loading = null));
  return loading;
}

const ACCENT: Record<string, string> = { a: "American", b: "British" };
async function voices() {
  const tts = await model();
  return Object.entries(tts.voices)
    .filter(([id]) => /^[ab][fm]_/.test(id))
    .map(([id, v]) => ({ id, name: v.name, accent: ACCENT[id[0]!]!, gender: v.gender, grade: v.overallGrade }));
}

/** A sentence in pieces Kokoro reads whole: at a comma, semicolon or dash, else a space. */
export function pieces(text: string): string[] {
  const out: string[] = [];
  let rest = text.trim();
  while (rest.length > MAX_PIECE) {
    const head = rest.slice(0, MAX_PIECE);
    let cut = Math.max(head.lastIndexOf(", "), head.lastIndexOf("; "), head.lastIndexOf(" – "), head.lastIndexOf(" - "));
    if (cut < MAX_PIECE / 3) cut = head.lastIndexOf(" ");
    if (cut < 1) cut = MAX_PIECE;
    out.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/** Mono 16-bit WAV from samples at 24 kHz. */
export function wav(samples: Float32Array[], rate = RATE): Uint8Array {
  const n = samples.reduce((s, a) => s + a.length, 0);
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  str(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, n * 2, true);
  let o = 44;
  for (const a of samples)
    for (const x of a) {
      v.setInt16(o, Math.max(-1, Math.min(1, x)) * 0x7fff, true);
      o += 2;
    }
  return new Uint8Array(buf);
}

function sendAudio(id: string, bytes: Uint8Array, mime: string, seconds: number) {
  for (let i = 0; i < bytes.length; i += CHUNK) say({ t: "chunk", id, data: Buffer.from(bytes.subarray(i, i + CHUNK)).toString("base64") });
  say({ t: "done", id, mime, seconds, bytes: bytes.length });
}

const cancelled = new Set<string>();
const speedOf = (n: unknown) => Math.min(2, Math.max(0.5, Number(n) || 1));
async function voiceOf(v: unknown) {
  const tts = await model();
  if (typeof v !== "string" || !(v in tts.voices)) throw new Error(`Kokoro has no voice called “${String(v).slice(0, 40)}”`);
  return v;
}

async function handle(m: FromPage) {
  if (m.t === "voices") return say({ t: "voices", voices: await voices() });
  if (m.t === "cancel") return void cancelled.add(String(m.id));
  if (m.t === "sample") {
    const tts = await model();
    const voice = await voiceOf(m.voice);
    const a = await tts.generate(String(m.text).slice(0, MAX_PIECE), { voice, speed: speedOf(m.speed) });
    return sendAudio(m.id, wav([a.audio]), "audio/wav", a.audio.length / RATE);
  }
  if (m.t === "record") {
    const id = String(m.id);
    const tts = await model();
    const voice = await voiceOf(m.voice);
    const speed = speedOf(m.speed);
    const sentences = Array.isArray(m.sentences) ? m.sentences.filter((s) => s && typeof s.text === "string" && s.text.trim()) : [];
    if (!sentences.length) throw new Error("There are no words to record");
    if (sentences.reduce((n, s) => n + s.text.length, 0) > MAX_CHARS) throw new Error("That's longer than a recording takes");
    const kbps = m.kbps === 32 ? 32 : 64;
    const parts: Float32Array[] = [];
    let last = 0;
    for (let i = 0; i < sentences.length; i++) {
      if (cancelled.delete(id)) return say({ t: "error", id, message: "Cancelled" });
      for (const piece of pieces(sentences[i]!.text)) parts.push((await tts.generate(piece, { voice, speed })).audio);
      parts.push(new Float32Array(Math.round((GAP[sentences[i]!.pause ?? "sentence"] ?? GAP.sentence) * RATE / speed)));
      if (Date.now() - last > 300 || i === sentences.length - 1) {
        last = Date.now();
        say({ t: "progress", id, done: i + 1, total: sentences.length });
      }
    }
    const seconds = parts.reduce((n, a) => n + a.length, 0) / RATE;
    // AAC in .m4a, with macOS's own converter: a tenth the size of WAV, and it plays everywhere.
    const dir = mkdtempSync(join(tmpdir(), "do-notes-speak-"));
    try {
      writeFileSync(join(dir, "in.wav"), wav(parts));
      const r = Bun.spawnSync(["afconvert", "-f", "m4af", "-d", "aac", "-b", String(kbps * 1000), join(dir, "in.wav"), join(dir, "out.m4a")], { stderr: "pipe" });
      if (r.exitCode !== 0) throw new Error(`The audio couldn't be converted: ${r.stderr.toString().trim().slice(0, 200)}`);
      sendAudio(id, new Uint8Array(readFileSync(join(dir, "out.m4a"))), "audio/mp4", seconds);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    return;
  }
  throw new Error("Not something this speaker does");
}

if (import.meta.main) {
  // One message at a time, in order: a recording can't overlap another, and cancel is read
  // between sentences because generating yields to the event loop.
  let queue = Promise.resolve();
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of Bun.stdin.stream()) {
    buffer += decoder.decode(chunk, { stream: true });
    let at: number;
    while ((at = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, at).trim();
      buffer = buffer.slice(at + 1);
      if (!line) continue;
      let m: FromPage;
      try {
        m = JSON.parse(line);
      } catch {
        say({ t: "error", message: "That wasn't JSON" });
        continue;
      }
      // Cancel jumps the queue, so it reaches a recording in progress.
      if (m.t === "cancel") {
        cancelled.add(String(m.id));
        continue;
      }
      queue = queue.then(() => handle(m).catch((e) => say({ t: "error", id: "id" in m ? m.id : undefined, message: e instanceof Error ? e.message : String(e) })));
    }
  }
}

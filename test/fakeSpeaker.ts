// A stand-in for Kokoro's speaker (agent-helper/do-notes-speak.ts) in the browser tests (F47): the
// same messages, one a line, with fixed audio and no model. Started by the agent helper as a
// program of kind "speech". FAKE_SPEAK_SEEN names a file each message it's sent is appended to.

import { appendFileSync } from "node:fs";

const seen = process.env.FAKE_SPEAK_SEEN;
const say = (m: object) => process.stdout.write(`${JSON.stringify(m)}\n`);
const VOICES = [
  { id: "af_heart", name: "Heart", accent: "American", gender: "Female", grade: "A" },
  { id: "bm_george", name: "George", accent: "British", gender: "Male", grade: "C" },
  { id: "bf_emma", name: "Emma", accent: "British", gender: "Female", grade: "B-" },
];
/** A tenth of a second of silence as WAV: something the browser can play. */
function silence(): Uint8Array {
  const n = 2400;
  const b = new DataView(new ArrayBuffer(44 + n * 2));
  const s = (o: number, t: string) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  s(0, "RIFF");
  b.setUint32(4, 36 + n * 2, true);
  s(8, "WAVEfmt ");
  b.setUint32(16, 16, true);
  b.setUint16(20, 1, true);
  b.setUint16(22, 1, true);
  b.setUint32(24, 24000, true);
  b.setUint32(28, 48000, true);
  b.setUint16(32, 2, true);
  b.setUint16(34, 16, true);
  s(36, "data");
  b.setUint32(40, n * 2, true);
  return new Uint8Array(b.buffer);
}
const b64 = (u: Uint8Array) => Buffer.from(u).toString("base64");

let buffer = "";
for await (const chunk of Bun.stdin.stream()) {
  buffer += new TextDecoder().decode(chunk);
  let at: number;
  while ((at = buffer.indexOf("\n")) !== -1) {
    const line = buffer.slice(0, at).trim();
    buffer = buffer.slice(at + 1);
    if (!line) continue;
    if (seen) appendFileSync(seen, `${line}\n`);
    const m = JSON.parse(line);
    if (m.t === "voices") say({ t: "voices", voices: VOICES });
    else if (m.t === "sample") {
      const w = silence();
      say({ t: "chunk", id: m.id, data: b64(w) });
      say({ t: "done", id: m.id, mime: "audio/wav", seconds: 0.1, bytes: w.length });
    } else if (m.t === "record") {
      const total = m.sentences.length;
      for (let i = 1; i <= total; i++) say({ t: "progress", id: m.id, done: i, total });
      // Fixed bytes, different for each recording, so a test can see which one was kept.
      const audio = new TextEncoder().encode(`fake m4a ${m.voice} ${m.speed} ${total} ${Date.now()}`);
      say({ t: "chunk", id: m.id, data: b64(audio) });
      say({ t: "done", id: m.id, mime: "audio/mp4", seconds: total, bytes: audio.length });
    }
  }
}

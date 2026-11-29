// Record with Kokoro (F47), from ⋯ → Share & export: the note read by Kokoro, an open voice
// model run by the agent helper on this Mac (web/lib/speaker.ts), saved with the note as an
// .m4a in Listen/, named in the note's `recording` property, where it plays. Recording again
// replaces it.
//
// The options are the ones Kokoro has (a voice, a speed), what to read, and the file's size;
// with an estimate of how long, how big and how long to make, from what was measured on a Mac
// (docs/design/F47.md). Without a paired helper set up with Kokoro, it says what's needed.

import { useEffect, useRef, useState } from "react";
import { type Spoken, sentenceAt, speakableText } from "../../src/speakable";
import { api } from "../lib/api";
import { openSettings } from "../lib/settings";
import { type KokoroVoice, NoSpeaker, openSpeaker, type Speaker } from "../lib/speaker";
import { Modal } from "../ui/Modal";
import { HelperInstall } from "./AgentsOnThisMac";
import { toast, toastError } from "../ui/overlays";

const SPEEDS = [0.8, 0.9, 1, 1.1, 1.2, 1.3];
/** About this many characters of text make a minute of speech (Kokoro's card says 1,000; measured 920). */
const CHARS_A_MINUTE = 950;
/** Minutes of speech made in a minute, measured on an Apple-silicon Mac at full precision. */
const MADE_A_MINUTE = 5.5;
/** Files are limited to 25 MB (src/transfer.ts). */
const MAX_MB = 25;
const GRADES = ["A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "D-", "F+", "F"];
const DEFAULT_VOICE = "bf_emma";

const kept = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const keep = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {}
};
const minutes = (n: number) => (n < 1 ? "under a minute" : `about ${Math.round(n)} ${Math.round(n) === 1 ? "minute" : "minutes"}`);

export interface RecordNote {
  vaultId: number;
  title: string;
  markdown: () => string;
  cursor: () => number;
  selection: () => { from: number; to: number };
  /** Name the recording in the note's `recording` property, where its player is. */
  attach: (link: string) => void;
}

type Phase = { kind: "connecting" } | { kind: "none"; why: NoSpeaker["kind"]; message: string } | { kind: "ready" } | { kind: "recording"; done: number; total: number } | { kind: "saving" };

export function RecordDialog({ note, onClose }: { note: RecordNote; onClose: () => void }) {
  const speaker = useRef<Speaker | null>(null);
  const job = useRef<{ cancel(): void } | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "connecting" });
  const [voices, setVoices] = useState<KokoroVoice[]>([]);
  const [voice, setVoice] = useState(kept("cp:kokoro-voice") ?? DEFAULT_VOICE);
  const [speed, setSpeed] = useState(Number(kept("cp:kokoro-speed")) || 1);
  const sel = note.selection();
  const [what, setWhat] = useState<"all" | "cursor" | "selection">(sel.to > sel.from ? "selection" : "all");
  const [tables, setTables] = useState(true);
  const [summary, setSummary] = useState(true);
  const [kbps, setKbps] = useState<64 | 32>(kept("cp:kokoro-kbps") === "32" ? 32 : 64);
  const [loading, setLoading] = useState<number | null>(null);
  const [sampling, setSampling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let gone = false;
    openSpeaker().then(
      async (s) => {
        if (gone) return s.close();
        speaker.current = s;
        s.onLoading((d, t) => setLoading(t ? Math.round((d / t) * 100) : null));
        try {
          const v = await s.voices();
          setLoading(null);
          setVoices(v);
          if (!v.some((x) => x.id === voice)) setVoice(v.find((x) => x.id === DEFAULT_VOICE)?.id ?? v[0]?.id ?? "");
          setPhase({ kind: "ready" });
        } catch (e) {
          setPhase({ kind: "none", why: "not-installed", message: e instanceof Error ? e.message : String(e) });
        }
      },
      (e) => !gone && setPhase({ kind: "none", why: e instanceof NoSpeaker ? e.kind : "absent", message: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      gone = true;
      job.current?.cancel();
      speaker.current?.close();
    };
  }, []);

  // What will be read, from the note as it is now.
  const md = note.markdown();
  const all: Spoken[] = speakableText(md, { tables, summary });
  const first = all[0];
  if (note.title && first?.text.toLowerCase() !== note.title.trim().toLowerCase()) all.unshift({ text: note.title, from: 0, to: 0, pause: "heading" });
  const chosen = what === "selection" ? all.filter((s) => s.to > sel.from && s.from < sel.to && s.to > 0) : what === "cursor" ? all.slice(sentenceAt(all, note.cursor())) : all;
  const chars = chosen.reduce((n, s) => n + s.text.length, 0);
  const length = chars / CHARS_A_MINUTE / speed;
  const mb = (length * 60 * kbps) / 8 / 1000;
  const tooBig = mb > MAX_MB;
  const path = `Listen/${note.title.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim() || "Recording"}.m4a`;
  // This note's recording: in its properties, or (made before v0.0.119) at the top of its text.
  const already = md.includes(`[[${path}]]`);

  async function sample() {
    const s = speaker.current;
    if (!s) return;
    setSampling(true);
    setError(null);
    try {
      const blob = await s.sample(chosen.find((x) => x.to > 0)?.text ?? note.title, voice, speed);
      const audio = new Audio(URL.createObjectURL(blob));
      await audio.play();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSampling(false);
    }
  }

  async function record() {
    const s = speaker.current;
    if (!s || !chosen.length) return;
    keep("cp:kokoro-voice", voice);
    keep("cp:kokoro-speed", String(speed));
    keep("cp:kokoro-kbps", String(kbps));
    setError(null);
    setPhase({ kind: "recording", done: 0, total: chosen.length });
    const r = s.record(
      chosen.map((x) => ({ text: x.text, pause: x.pause })),
      { voice, speed, kbps },
      (done, total) => setPhase({ kind: "recording", done, total }),
    );
    job.current = r;
    try {
      const { audio } = await r.done;
      job.current = null;
      setPhase({ kind: "saving" });
      const form = new FormData();
      form.append("file", new File([audio], path.slice("Listen/".length), { type: "audio/mp4" }));
      form.append("folder", "Listen");
      // In place of this note's own recording; a new name if another note has one by this name.
      if (already) form.append("replace", "true");
      const saved = await api<{ path: string }>(`/vaults/${note.vaultId}/files`, { form });
      note.attach(saved.path);
      toast(already ? "Recorded again: the player in the properties has the new one" : "Recorded: the player is in the note's properties");
      onClose();
    } catch (e) {
      job.current = null;
      if (e instanceof Error && e.message === "Cancelled") return setPhase({ kind: "ready" });
      setPhase({ kind: "ready" });
      toastError(e);
    }
  }

  const byAccent = (a: string) => voices.filter((v) => v.accent === a).sort((x, y) => GRADES.indexOf(x.grade) - GRADES.indexOf(y.grade) || x.name.localeCompare(y.name));

  return (
    <Modal title="Record with Kokoro" onClose={onClose}>
      <div className="record-dialog" data-phase={phase.kind}>
        {phase.kind === "connecting" && <p className="muted">{loading === null ? "Asking Kokoro on this Mac…" : `Fetching Kokoro's voice model, the first time only (about 310 MB): ${loading}%`}</p>}
        {phase.kind === "none" && (
          <>
            <p>
              Kokoro is an open voice model that runs on your Mac, through DO Notes's agent helper. It reads the note and saves the recording with it, to play anywhere.
            </p>
            <p className="muted">
              {phase.why === "unpaired"
                ? "The helper is here, but this browser isn't paired with it: pair it in Settings → Agents."
                : phase.why === "not-installed"
                  ? "The helper on this Mac is installed without Kokoro, which is a choice because it's large. To add it:"
                  : "No agent helper answered. Install it with Kokoro (below), pair this browser in Settings → Agents, then record from here."}
            </p>
            {phase.why !== "unpaired" && <HelperInstall kokoro action={phase.why === "not-installed" ? "add Kokoro to" : "install"} />}
            <div className="dialog-actions">
              <button onClick={onClose}>Close</button>
              <button className="primary" onClick={() => (onClose(), openSettings("assistants"))}>
                Agents on this Mac…
              </button>
            </div>
          </>
        )}
        {(phase.kind === "ready" || phase.kind === "recording" || phase.kind === "saving") && (
          <>
            <div className="record-grid">
              <label htmlFor="record-voice">Voice</label>
              <div className="row">
                <select id="record-voice" value={voice} onChange={(e) => setVoice(e.target.value)} disabled={phase.kind !== "ready"}>
                  {["British", "American"].map((a) => (
                    <optgroup key={a} label={a}>
                      {byAccent(a).map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} · {v.grade}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <button onClick={() => void sample()} disabled={sampling || phase.kind !== "ready"}>
                  {sampling ? "Making…" : "▶ Sample"}
                </button>
              </div>
              <label htmlFor="record-speed">Speed</label>
              <select id="record-speed" value={String(speed)} onChange={(e) => setSpeed(Number(e.target.value))} disabled={phase.kind !== "ready"}>
                {SPEEDS.map((x) => (
                  <option key={x} value={x}>
                    {x}×
                  </option>
                ))}
              </select>
              <span>Read</span>
              <div className="record-choices" role="radiogroup" aria-label="Read">
                <label>
                  <input type="radio" name="record-what" checked={what === "all"} onChange={() => setWhat("all")} disabled={phase.kind !== "ready"} /> The whole note
                </label>
                <label>
                  <input type="radio" name="record-what" checked={what === "cursor"} onChange={() => setWhat("cursor")} disabled={phase.kind !== "ready"} /> From the cursor
                </label>
                {sel.to > sel.from && (
                  <label>
                    <input type="radio" name="record-what" checked={what === "selection"} onChange={() => setWhat("selection")} disabled={phase.kind !== "ready"} /> The selection
                  </label>
                )}
                <label>
                  <input type="checkbox" checked={tables} onChange={(e) => setTables(e.target.checked)} disabled={phase.kind !== "ready"} /> Tables, a row at a time
                </label>
                <label>
                  <input type="checkbox" checked={summary} onChange={(e) => setSummary(e.target.checked)} disabled={phase.kind !== "ready"} /> A saved article's summary
                </label>
              </div>
              <span>File</span>
              <div className="record-choices" role="radiogroup" aria-label="File">
                <label>
                  <input type="radio" name="record-kbps" checked={kbps === 64} onChange={() => setKbps(64)} disabled={phase.kind !== "ready"} /> Standard, about 0.5 MB a minute
                </label>
                <label>
                  <input type="radio" name="record-kbps" checked={kbps === 32} onChange={() => setKbps(32)} disabled={phase.kind !== "ready"} /> Smaller, about 0.25 MB a minute
                </label>
              </div>
            </div>
            <p className={`record-estimate${tooBig ? " ai-error" : " muted"}`} aria-live="polite">
              {!chosen.length
                ? "There are no words to record."
                : tooBig
                  ? `About ${Math.round(length)} minutes is ${Math.round(mb)} MB, more than a file can be (${MAX_MB} MB). Choose Smaller, or record from the cursor or a selection.`
                  : `${minutes(length)[0]!.toUpperCase()}${minutes(length).slice(1)} of audio, ${mb < 1 ? "under 1" : Math.round(mb)} MB. It takes ${minutes(length / MADE_A_MINUTE)} to make on this Mac.${already ? " It replaces this note's recording." : ""}`}
            </p>
            {error && <p className="ai-error">{error}</p>}
            {phase.kind === "recording" && (
              <div className="record-progress">
                <progress max={phase.total} value={phase.done} />
                <span className="muted small">
                  {phase.done} of {phase.total} sentences
                </span>
              </div>
            )}
            <div className="dialog-actions">
              {phase.kind === "recording" ? (
                <button onClick={() => job.current?.cancel()}>Stop recording</button>
              ) : (
                <button onClick={onClose} disabled={phase.kind === "saving"}>
                  Cancel
                </button>
              )}
              <button className="primary" onClick={() => void record()} disabled={phase.kind !== "ready" || !chosen.length || tooBig || !voice}>
                {phase.kind === "saving" ? "Saving…" : phase.kind === "recording" ? "Recording…" : already ? "Record again" : "Record"}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

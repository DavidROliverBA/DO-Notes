// The player bar for Listen (F47), along the bottom of the note being read: back a sentence,
// play or pause, on a sentence, the voice, the speed, how far it has got, and close. The reader
// itself is web/lib/listen.ts.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { askPersonal, listening, onVoicesChange, pause, play, setSpeed, setVoice, skip, snapshot, SPEEDS, speed, stop, subscribe, voice, voices } from "../lib/listen";
import { Icon } from "../ui/Icon";

const QUALITY = { premium: " (Premium)", enhanced: " (Enhanced)", default: "" } as const;
/** The voice menu's last choice in the apps: ask to use the person's own Personal Voice. */
const ASK_PERSONAL = "ask-personal";

export function ListenBar({ noteKey }: { noteKey: string }) {
  useSyncExternalStore(subscribe, snapshot);
  // Browsers list their voices late: draw again when they arrive.
  const [, setTick] = useState(0);
  // Once Personal Voice is allowed, having asked for it here, it's the voice.
  const asked = useRef(false);
  useEffect(
    () =>
      onVoicesChange(() => {
        const mine = asked.current && voices().find((v) => v.personal);
        if (mine) ((asked.current = false), setVoice(mine.id));
        setTick((t) => t + 1);
      }),
    [],
  );
  const s = listening();
  if (s.key !== noteKey) return null;
  const list = voices();
  const current = voice();
  const n = s.sentences.length;
  const ask = askPersonal();
  const choose = (id: string) => {
    if (id !== ASK_PERSONAL) return setVoice(id);
    asked.current = true;
    ask?.();
    setTick((t) => t + 1);
  };
  return (
    <div className="listen-bar" role="region" aria-label="Listen" data-playing={s.playing || undefined}>
      <button className="icon-btn" onClick={() => skip(-1)} disabled={s.at === 0} aria-label="Back a sentence" title="Back a sentence">
        <Icon name="skip-back" size={16} />
      </button>
      {s.playing ? (
        <button className="icon-btn listen-play" onClick={pause} aria-label="Pause" title="Pause">
          <Icon name="pause" />
        </button>
      ) : (
        <button className="icon-btn listen-play" onClick={play} disabled={!n} aria-label="Play" title="Play">
          <Icon name="play" />
        </button>
      )}
      <button className="icon-btn" onClick={() => skip(1)} disabled={s.at >= n - 1} aria-label="On a sentence" title="On a sentence">
        <Icon name="skip-on" size={16} />
      </button>
      {list.length > 0 && (
        <select className="listen-voice" value={current ?? ""} onChange={(e) => choose(e.target.value)} aria-label="Voice">
          {list.map((v) => (
            <option key={v.id} value={v.id}>
              {v.personal ? `Your Personal Voice (${v.name})` : `${v.name}${QUALITY[v.quality]}`}
            </option>
          ))}
          {ask && <option value={ASK_PERSONAL}>Use your Personal Voice…</option>}
        </select>
      )}
      <select className="listen-speed" value={String(speed())} onChange={(e) => setSpeed(Number(e.target.value))} aria-label="Speed">
        {SPEEDS.map((x) => (
          <option key={x} value={x}>
            {x}×
          </option>
        ))}
      </select>
      <span className="listen-where muted small" aria-live="off">
        {s.problem ?? (n ? `${Math.min(s.at + 1, n)} of ${n}` : "")}
      </span>
      {!list.some((v) => v.quality !== "default") && list.length > 0 && (
        <span className="listen-tip muted small" title="Settings → Accessibility → Spoken Content → Voices, on the iPhone or the Mac">
          Better voices: Spoken Content in Settings
        </span>
      )}
      <button className="icon-btn" onClick={() => stop()} aria-label="Stop listening" title="Stop listening">
        <Icon name="x" size={16} />
      </button>
    </div>
  );
}

/**
 * Mark a sentence in the reading view, where there's no Markdown to point into: find its words in
 * the page's text (from the last one found on, so a repeated phrase is found in order) and
 * highlight them with the CSS Custom Highlight API, which leaves the page's HTML alone.
 */
let lastFound = 0;
export function markInPreview(root: HTMLElement | null, text: string | null) {
  const hl = (globalThis as { CSS?: { highlights?: Map<string, unknown> } }).CSS?.highlights;
  const Highlight = (globalThis as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  if (!hl || !Highlight) return;
  hl.delete("cp-spoken");
  if (!root || !text) {
    if (!text) lastFound = 0;
    return;
  }
  // The page's text, with each character's text node, spaces folded as the sentence's are.
  const nodes: { node: Text; start: number }[] = [];
  let all = "";
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let t = walk.nextNode() as Text | null; t; t = walk.nextNode() as Text | null) {
    nodes.push({ node: t, start: all.length });
    all += t.data;
  }
  const folded = all.replace(/\s/g, " ");
  // The first words are enough to find it, and survive a table's "Units: …" not being on the page.
  const want = text.replace(/\s+/g, " ").slice(0, 60).replace(/[.:]$/, "");
  let at = folded.indexOf(want, lastFound);
  if (at < 0) at = folded.indexOf(want);
  if (at < 0) return;
  lastFound = at + want.length;
  const place = (i: number) => {
    let k = nodes.length - 1;
    while (k > 0 && nodes[k]!.start > i) k--;
    return { node: nodes[k]!.node, offset: Math.min(i - nodes[k]!.start, nodes[k]!.node.length) };
  };
  const a = place(at);
  const b = place(Math.min(at + text.length, all.length));
  const range = document.createRange();
  range.setStart(a.node, a.offset);
  range.setEnd(b.node, b.offset);
  hl.set("cp-spoken", new Highlight(range));
  const box = range.getBoundingClientRect();
  const view = root.getBoundingClientRect();
  if (box.top < view.top + 40 || box.bottom > view.bottom - 80) root.scrollBy({ top: box.top - view.top - view.height / 3 });
}

/** The Listen button in the note's header: pressed while this note is being read. */
export function ListenButton({ noteKey, onToggle }: { noteKey: string; onToggle: () => void }) {
  useSyncExternalStore(subscribe, snapshot);
  const on = listening().key === noteKey;
  return (
    <button className={`icon-btn listen-btn${on ? " on" : ""}`} onClick={onToggle} aria-pressed={on} aria-label="Listen" title={on ? "Stop listening (⌥L)" : "Listen: read this note aloud (⌥L)"}>
      <Icon name="listen" />
    </button>
  );
}

// The card library (F43 step 7): every note and board in the collection, in a panel down the
// board's right side, to put on the board without leaving it. Type to find; drag one onto the
// board, or press its + to put it in the middle of what you're looking at. A note already on the
// board is ticked, and choosing it shows where it is.

import { useMemo, useState } from "react";
import type { NoteSummary } from "../lib/api";
import { typeNamed } from "../lib/types";
import { Icon } from "../ui/Icon";

/** What a library row carries while it's dragged over the board. */
export const LIBRARY_DRAG = "application/x-donotes-board-card";
const SHOWN = 150;

interface Props {
  notes: NoteSummary[];
  /** This board's own path: a board isn't put on itself. */
  self: string;
  /** Paths of the notes and boards on the board, lowercased. */
  onBoard: Set<string>;
  readOnly: boolean;
  onAdd: (path: string) => void;
  onFind: (path: string) => void;
  onClose: () => void;
}

export function BoardLibrary(p: Props) {
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<"all" | "off">("all");
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return p.notes
      .filter((n) => n.path.toLowerCase() !== p.self.toLowerCase() && !/^Types\//i.test(n.path))
      .filter((n) => (only === "all" || !p.onBoard.has(n.path.toLowerCase())) && (!needle || n.title.toLowerCase().includes(needle) || n.path.toLowerCase().includes(needle) || n.tags.some((t) => t.toLowerCase().includes(needle))))
      .sort((a, b) => (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0));
  }, [p.notes, p.self, p.onBoard, q, only]);
  const here = rows.filter((n) => p.onBoard.has(n.path.toLowerCase())).length;

  return (
    <aside className="board-library nodrag nowheel nopan" aria-label="Card library" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <header>
        <h2>Card library</h2>
        <button className="icon-btn" onClick={p.onClose} aria-label="Close the card library" title="Close">
          <Icon name="x" size={16} />
        </button>
      </header>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a note…" aria-label="Find a note" />
      <div className="segmented" role="radiogroup" aria-label="Show">
        <button role="radio" aria-checked={only === "all"} className={only === "all" ? "on" : ""} onClick={() => setOnly("all")}>
          All
        </button>
        <button role="radio" aria-checked={only === "off"} className={only === "off" ? "on" : ""} onClick={() => setOnly("off")}>
          Not on this board
        </button>
      </div>
      <p className="muted small board-library-count" aria-live="polite">
        {rows.length === 0 ? "Nothing matches." : `${rows.length} ${rows.length === 1 ? "note" : "notes"}${only === "all" && here ? `, ${here} on this board` : ""}${rows.length > SHOWN ? `; the ${SHOWN} edited most recently are shown` : ""}`}
      </p>
      <ul>
        {rows.slice(0, SHOWN).map((n) => {
          const on = p.onBoard.has(n.path.toLowerCase());
          const board = /\.canvas$/i.test(n.path);
          const folder = n.path.includes("/") ? n.path.slice(0, n.path.lastIndexOf("/")) : "";
          return (
            <li
              key={n.id}
              className={on ? "on" : ""}
              data-path={n.path}
              draggable={!p.readOnly && !on}
              onDragStart={(e) => {
                e.dataTransfer.setData(LIBRARY_DRAG, n.path);
                e.dataTransfer.setData("text/plain", n.title);
                e.dataTransfer.effectAllowed = "copy";
              }}
            >
              <button className="board-library-name" onClick={() => (on ? p.onFind(n.path) : !p.readOnly && p.onAdd(n.path))} title={on ? "On this board: show it" : p.readOnly ? n.title : "Put it on the board"}>
                <Icon name={board ? "graph" : (typeNamed(n.type ?? "")?.icon ?? "file")} size={14} />
                <span className="board-library-title">{n.title}</span>
                {folder && <span className="board-library-folder">{folder}</span>}
              </button>
              {on ? (
                <span className="board-library-on" title="On this board" aria-label="On this board">
                  <Icon name="check-plain" size={14} />
                </span>
              ) : (
                !p.readOnly && (
                  <button className="icon-btn" onClick={() => p.onAdd(n.path)} aria-label={`Put ${n.title} on the board`} title="Put it on the board">
                    <Icon name="plus" size={14} />
                  </button>
                )
              )}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

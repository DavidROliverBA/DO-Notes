// A note open beside a board (F43 step 3): the board on the left, the note on the right, and a
// bar between them to drag (or the arrow keys) for how much room each gets. The width is kept
// on this device. App draws this only on a laptop; a phone opens the note in the board's place.

import { type ReactNode, useRef, useState } from "react";

const KEY = "cp:board:beside";
const MIN = 320;
const START = 520;

const stored = () => {
  try {
    const n = Number(localStorage.getItem(KEY));
    return Number.isFinite(n) && n >= MIN ? n : START;
  } catch {
    return START;
  }
};

export function Beside({ main, note }: { main: ReactNode; note: ReactNode | null | false }) {
  const [width, setWidth] = useState(stored);
  const [dragging, setDragging] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; width: number } | null>(null);
  // The board keeps at least as much room as the note's least.
  const most = () => Math.max(MIN, (row.current?.clientWidth ?? 1200) - MIN);
  const set = (w: number) => {
    const next = Math.round(Math.min(most(), Math.max(MIN, w)));
    setWidth(next);
    try {
      localStorage.setItem(KEY, String(next));
    } catch {}
  };
  // What it is on screen: a narrow window gives the note less than was asked for.
  const shown = () => Math.min(width, most());
  const end = () => {
    drag.current = null;
    setDragging(false);
  };
  return (
    <div className={`beside-split${note ? " with-note" : ""}`} ref={row}>
      <div className="beside-main">{main}</div>
      {note && (
        <>
          <div
            className={`beside-bar${dragging ? " dragging" : ""}`}
            role="separator"
            aria-orientation="vertical"
            aria-label="Width of the note beside the board"
            aria-valuenow={shown()}
            aria-valuemin={MIN}
            aria-valuemax={most()}
            tabIndex={0}
            title="Drag to resize, double-click to reset"
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, width: shown() };
              setDragging(true);
            }}
            onPointerMove={(e) => drag.current && set(drag.current.width - (e.clientX - drag.current.x))}
            onPointerUp={end}
            onLostPointerCapture={end}
            onDoubleClick={() => set(START)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") (e.preventDefault(), set(shown() + 24));
              else if (e.key === "ArrowRight") (e.preventDefault(), set(shown() - 24));
            }}
          />
          <div className="beside-note" style={{ width, maxWidth: `calc(100% - ${MIN}px)` }}>
            {note}
          </div>
        </>
      )}
    </div>
  );
}

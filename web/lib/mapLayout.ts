// The map's layout (F42 step 3), from the mockup (docs/design/F42-mockup.html): every note on the
// map is in at most one box, its first place (src/explorer.ts `primary`); a note with notes in it
// is drawn as a box round them. Two ways to lay out:
//  - Arrange on: a note's place is which box it's in and its order there; each box lays out what
//    it holds in rows (three cards wide, two on a phone), boxes side by side, so nothing overlaps.
//  - Arrange off: notes stay where they were put (x, y); a box grows round what it holds.
// Notes in nothing, holding nothing, sit in the tray below ("Not in anything yet").
// No DOM: shared by the map view and its tests.

export const CW = 168;
export const CH = 56;
export const PAD = 14;
export const HEAD = 34;
export const GAP = 12;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  area: boolean;
}

export interface MapModel {
  ids: number[];
  /** The box a note is drawn in (its first place), or null. Never a ring. */
  parent: Map<number, number | null>;
  /** Its order among what it sits beside (Arrange on). */
  order: Map<number, number>;
  /** Where it was put (Arrange off). */
  pos: Map<number, { x: number; y: number }>;
}

export interface Layout {
  R: Map<number, Rect>;
  /** The tray, with Arrange on (null when off: tray notes stay where they were put). */
  strip: Rect | null;
}

/** The model from each note's first place, its stored order and position, and titles to sort
 *  by when there's no order yet. A ring of places (A in B in A) is cut where it repeats. */
export function buildModel(ids: number[], primary: Map<number, number>, saved: Map<number, { ord: number | null; x: number | null; y: number | null }>, title: (id: number) => string): MapModel {
  const on = new Set(ids);
  const parent = new Map<number, number | null>();
  for (const id of ids) {
    const p = primary.get(id);
    parent.set(id, p !== undefined && on.has(p) ? p : null);
  }
  for (const id of ids) {
    const seen = new Set([id]);
    for (let c = parent.get(id); c != null; c = parent.get(c)) {
      if (seen.has(c)) {
        parent.set(id, null);
        break;
      }
      seen.add(c);
    }
  }
  const sorted = [...ids].sort((a, b) => title(a).localeCompare(title(b)) || a - b);
  const order = new Map<number, number>();
  sorted.forEach((id, i) => order.set(id, saved.get(id)?.ord ?? 1e6 + i));
  const pos = new Map<number, { x: number; y: number }>();
  for (const id of ids) {
    const s = saved.get(id);
    if (s && s.x !== null && s.y !== null) pos.set(id, { x: s.x, y: s.y });
  }
  return { ids, parent, order, pos };
}

const byOrder = (m: MapModel, ids: number[]) => ids.sort((a, b) => m.order.get(a)! - m.order.get(b)! || a - b);

/** What's drawn inside a note, in order. */
export function kidsOf(m: MapModel, id: number): number[] {
  return byOrder(
    m,
    m.ids.filter((k) => m.parent.get(k) === id),
  );
}

export const isBox = (m: MapModel, id: number) => m.ids.some((k) => m.parent.get(k) === id);
export const tops = (m: MapModel) => byOrder(m, m.ids.filter((id) => m.parent.get(id) == null && isBox(m, id)));
export const strays = (m: MapModel) => byOrder(m, m.ids.filter((id) => m.parent.get(id) == null && !isBox(m, id)));

/** A note and everything inside it, at any depth. */
export function subtree(m: MapModel, id: number, out = new Set<number>()): Set<number> {
  out.add(id);
  for (const k of kidsOf(m, id)) if (!out.has(k)) subtree(m, k, out);
  return out;
}

export function depth(m: MapModel, id: number): number {
  let d = 0;
  for (let c = m.parent.get(id); c != null && d < 100; c = m.parent.get(c)) d++;
  return d;
}

interface Sized {
  w: number;
  h: number;
  items: [number, number, number, Sized][];
  area: boolean;
}

function flow(ids: number[], sz: Sized[], maxW: number) {
  let x = 0;
  let y = 0;
  let rowH = 0;
  let w = 0;
  const items = ids.map((id, i): [number, number, number, Sized] => {
    const z = sz[i]!;
    if (x > 0 && x + z.w > maxW) {
      x = 0;
      y += rowH + GAP;
      rowH = 0;
    }
    const it: [number, number, number, Sized] = [id, x, y, z];
    x += z.w + GAP;
    rowH = Math.max(rowH, z.h);
    w = Math.max(w, x - GAP);
    return it;
  });
  return { w, h: y + rowH, items };
}

/** Arrange on: each box lays out what it holds in rows, in order; boxes side by side. */
export function arranged(m: MapModel, narrow: boolean): Layout {
  const rowW = narrow ? 2 * CW + GAP : 3 * CW + 2 * GAP;
  const topW = narrow ? 0 : 820;
  const size = (id: number, seen: Set<number>): Sized => {
    const kids = seen.has(id) ? [] : kidsOf(m, id);
    if (!kids.length) return { w: CW, h: CH, items: [], area: false };
    const sz = kids.map((k) => size(k, new Set([...seen, id])));
    const widest = Math.max(...sz.map((z) => z.w));
    const f = flow(kids, sz, sz.some((z) => z.area) && !narrow ? Math.max(rowW, 2 * widest + GAP) : Math.max(rowW, widest));
    return { w: Math.max(f.w, CW + 60) + 2 * PAD, h: f.h + HEAD + 2 * PAD, items: f.items, area: true };
  };
  const R = new Map<number, Rect>();
  const put = (items: [number, number, number, Sized][], ox: number, oy: number) => {
    for (const [id, x, y, z] of items) {
      R.set(id, { x: ox + x, y: oy + y, w: z.w, h: z.h, area: z.area });
      if (z.area) put(z.items, ox + x + PAD, oy + y + HEAD + PAD);
    }
  };
  const t = tops(m);
  const f = flow(t, t.map((id) => size(id, new Set())), topW);
  put(f.items, 0, 0);
  const st = strays(m);
  const g = flow(st, st.map(() => ({ w: CW, h: CH, area: false, items: [] })), Math.max(topW - 2 * PAD, 3 * CW + 2 * GAP));
  const sy = t.length ? f.h + 40 : 0;
  const strip = { x: 0, y: sy, w: Math.max(f.w, g.w + 2 * PAD, 3 * CW), h: Math.max(g.h, CH) + HEAD + 2 * PAD, area: false };
  put(g.items, PAD, sy + HEAD + PAD);
  return { R, strip };
}

/** Arrange off: every note where it was put; a box drawn round what it holds. A note with no
 *  position yet takes its Arrange-on place. */
export function free(m: MapModel, narrow: boolean): Layout {
  const fallback = m.ids.some((id) => !m.pos.has(id)) ? arranged(m, narrow).R : null;
  const R = new Map<number, Rect>();
  const at = (id: number) => m.pos.get(id) ?? fallback!.get(id) ?? { x: 0, y: 0 };
  const box = (id: number, seen: Set<number>): Rect => {
    const had = R.get(id);
    if (had) return had;
    const p = at(id);
    const card = { x: p.x, y: p.y, w: CW, h: CH, area: false };
    R.set(id, card);
    const kids = seen.has(id) ? [] : kidsOf(m, id);
    if (!kids.length) return card;
    let x1 = Infinity;
    let y1 = Infinity;
    let x2 = -Infinity;
    let y2 = -Infinity;
    for (const k of kids) {
      const b = box(k, new Set([...seen, id]));
      x1 = Math.min(x1, b.x);
      y1 = Math.min(y1, b.y);
      x2 = Math.max(x2, b.x + b.w);
      y2 = Math.max(y2, b.y + b.h);
    }
    const r = { x: x1 - PAD, y: y1 - PAD - HEAD, w: x2 - x1 + 2 * PAD, h: y2 - y1 + 2 * PAD + HEAD, area: true };
    R.set(id, r);
    return r;
  };
  for (const id of m.ids) box(id, new Set());
  return { R, strip: null };
}

export const inside = (r: { x: number; y: number; w: number; h: number }, x: number, y: number) => x >= r.x && y >= r.y && x <= r.x + r.w && y <= r.y + r.h;

/** Where a drop at (x, y) would go: the deepest box under it (skipping what's being dragged),
 *  "strip" for the tray, or null for the open map. */
export function dropTarget(m: MapModel, L: Layout, x: number, y: number, skip: Set<number>): number | "strip" | null {
  let best: number | null = null;
  let bd = -1;
  for (const [id, r] of L.R) {
    if (skip.has(id) || !r.area || !inside(r, x, y)) continue;
    const d = depth(m, id);
    if (d > bd) (bd = d), (best = id);
  }
  if (best === null && L.strip && inside(L.strip, x, y)) return "strip";
  return best;
}

/** Any note or box under the point (the deepest, a note before its box). */
export function noteAt(m: MapModel, L: Layout, x: number, y: number, skip: Set<number>): number | null {
  let best: number | null = null;
  let bd = -1;
  for (const [id, r] of L.R) {
    if (skip.has(id) || !inside(r, x, y)) continue;
    const d = depth(m, id) * 2 + (r.area ? 0 : 1);
    if (d > bd) (bd = d), (best = id);
  }
  return best;
}

/** The order `id` gets among `siblings` when dropped at (x, y): reading order. Returns the
 *  siblings, with it, in their new order. */
export function orderAt(L: Layout, siblings: number[], id: number, x: number, y: number): number[] {
  const rest = siblings.filter((k) => k !== id);
  const before = rest.filter((k) => {
    const r = L.R.get(k);
    return !!r && (r.y + r.h < y || (r.y <= y && r.x + r.w / 2 < x));
  }).length;
  return [...rest.slice(0, before), id, ...rest.slice(before)];
}

// ── lines ────────────────────────────────────────────────────────────────────────────────────

export type Shape = "curved" | "straight" | "elbow";

/** A line from one rectangle's edge to another's, on the sides with the wider gap: curved,
 *  straight, or right angles with rounded corners. Returns the path and its middle. */
export function route(a: Omit<Rect, "area">, b: Omit<Rect, "area">, shape: Shape): { d: string; mx: number; my: number } {
  const gx = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
  const gy = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
  const across = gx > gy;
  let p: [number, number];
  let q: [number, number];
  if (across) {
    const r = a.x < b.x;
    p = [r ? a.x + a.w : a.x, a.y + a.h / 2];
    q = [r ? b.x : b.x + b.w, b.y + b.h / 2];
  } else {
    const dn = a.y < b.y;
    p = [a.x + a.w / 2, dn ? a.y + a.h : a.y];
    q = [b.x + b.w / 2, dn ? b.y : b.y + b.h];
  }
  const [x1, y1] = p;
  const [x2, y2] = q;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  if (shape === "straight") return { d: `M${x1} ${y1}L${x2} ${y2}`, mx, my };
  if (shape === "elbow") {
    const pts: [number, number][] = across ? [p, [mx, y1], [mx, y2], q] : [p, [x1, my], [x2, my], q];
    return { d: rounded(pts, 10), mx, my };
  }
  const k = across ? Math.max(30, Math.abs(x2 - x1) / 2) * Math.sign(x2 - x1 || 1) : Math.max(30, Math.abs(y2 - y1) / 2) * Math.sign(y2 - y1 || 1);
  const c1 = across ? [x1 + k, y1] : [x1, y1 + k];
  const c2 = across ? [x2 - k, y2] : [x2, y2 - k];
  return { d: `M${x1} ${y1}C${c1.join(" ")} ${c2.join(" ")} ${x2} ${y2}`, mx, my };
}

/** A path through points with each corner rounded. */
export function rounded(pts: [number, number][], r: number): string {
  let d = `M${pts[0]![0]} ${pts[0]![1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1]!;
    const [x, y] = pts[i]!;
    const [nx, ny] = pts[i + 1]!;
    const l1 = Math.hypot(x - px, y - py);
    const l2 = Math.hypot(nx - x, ny - y);
    const rr = Math.min(r, l1 / 2, l2 / 2);
    if (rr < 0.5) {
      d += `L${x} ${y}`;
      continue;
    }
    d += `L${x - ((x - px) / l1) * rr} ${y - ((y - py) / l1) * rr}Q${x} ${y} ${x + ((nx - x) / l2) * rr} ${y + ((ny - y) / l2) * rr}`;
  }
  const [lx, ly] = pts[pts.length - 1]!;
  return `${d}L${lx} ${ly}`;
}

/** How each kind of line looks: pattern and end mark, not colour alone. */
export interface LineStyle {
  colour: string;
  dash: string;
  end: "diamond" | "arrow" | "chevron" | "dot";
  start?: "dot";
}
const FIXED: Record<string, LineStyle> = {
  "part-of": { colour: "--accent", dash: "", end: "diamond" },
  "depends-on": { colour: "--warn", dash: "7 5", end: "arrow" },
  references: { colour: "--info", dash: "1.5 4", end: "chevron" },
  "relates-to": { colour: "--faint", dash: "", end: "dot", start: "dot" },
  link: { colour: "--node", dash: "2 3", end: "chevron" },
};
const NEXT: Omit<LineStyle, "end">[] = [
  { colour: "--ok", dash: "10 4 2 4" },
  { colour: "--danger", dash: "4 3" },
  { colour: "--info", dash: "10 3" },
  { colour: "--warn", dash: "2 2" },
];
/** A kind's line: the four the design names, then the next free pattern for a collection's own. */
export function lineFor(rel: string, others: string[]): LineStyle {
  if (FIXED[rel]) return FIXED[rel]!;
  const i = Math.max(0, others.filter((r) => !FIXED[r]).indexOf(rel));
  return { ...NEXT[i % NEXT.length]!, end: "arrow" };
}

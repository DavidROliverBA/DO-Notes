// Board tools for agents (F43 step 5): read a board as cards and arrows in words, add cards,
// draw arrows, and arrange. Each works on the board's JSON Canvas (src/canvas.ts) and returns a
// new one; src/tools.ts turns them into tools with a preview, and the change is patched into the
// live board by id, so it merges with whoever is moving cards there.
//
// A card is named the way the board's own arrows list names it (web/lib/boardWords.ts): a note
// by its title, a group by its label, a text card by its first words. An agent can give that
// name, a note's path, or the card's id.

import * as Y from "yjs";
import { arrowSentence, cardName } from "../web/lib/boardWords";
import { arrange, mindMap, tidy } from "../web/lib/boardLayout";
import { HttpError } from "./auth";
import { applyCanvasDiff, type Canvas, canvasFromDoc, type CanvasItem, canvasMaps } from "./canvas";

const GAP = 40;
const GRID = 20;
const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const snap = (v: number) => Math.round(v / GRID) * GRID;
const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 16);
const NOTE_FILE = /\.(md|markdown)$/i;
const BOARD_FILE = /\.canvas$/i;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const boxOf = (n: CanvasItem): Box => ({ x: num(n.x), y: num(n.y), w: num(n.width, 250), h: num(n.height, 60) });
const within = (a: Box, g: Box) => a.x >= g.x && a.y >= g.y && a.x + a.w <= g.x + g.w && a.y + a.h <= g.y + g.h;
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w + GAP / 2 && b.x < a.x + a.w + GAP / 2 && a.y < b.y + b.h + GAP / 2 && b.y < a.y + a.h + GAP / 2;

// ── reading ────────────────────────────────────────────────────────────────────────────────

export type CardKind = "note" | "board" | "file" | "text" | "link" | "group";
export interface CardInWords {
  id: string;
  kind: CardKind;
  /** What to call it, here and in connect_cards. */
  name: string;
  /** A note, board or file card: its path. */
  path?: string;
  text?: string;
  /** A text card drawn as a shape: rounded, ellipse or diamond. */
  shape?: string;
  url?: string;
  /** The group whose frame it sits inside. */
  group?: string;
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface ArrowInWords {
  id: string;
  from: string;
  to: string;
  label?: string;
  /** "Roof → comes before → Loft". */
  says: string;
}

const kindOf = (n: CanvasItem): CardKind =>
  n.type === "group" ? "group" : n.type === "link" ? "link" : n.type === "file" && typeof n.file === "string" ? (NOTE_FILE.test(n.file) ? "note" : BOARD_FILE.test(n.file) ? "board" : "file") : "text";

/** The smallest group a card sits wholly inside, if any. */
function groupOf(n: CanvasItem, groups: CanvasItem[]): CanvasItem | undefined {
  const b = boxOf(n);
  return groups
    .filter((g) => g.id !== n.id && within(b, boxOf(g)))
    .sort((a, c) => boxOf(a).w * boxOf(a).h - boxOf(c).w * boxOf(c).h)[0];
}

export function boardInWords(c: Canvas): { cards: CardInWords[]; arrows: ArrowInWords[] } {
  const groups = c.nodes.filter((n) => n.type === "group");
  const byId = new Map(c.nodes.map((n) => [n.id, n]));
  const name = (n: CanvasItem | undefined) => cardName(n, []);
  const cards = c.nodes.map((n): CardInWords => {
    const kind = kindOf(n);
    const g = groupOf(n, groups);
    const b = boxOf(n);
    return {
      id: n.id,
      kind,
      name: kind === "group" ? (typeof n.label === "string" && n.label ? n.label : "a group") : name(n),
      ...(typeof n.file === "string" && n.type === "file" ? { path: n.file } : {}),
      ...(kind === "text" && typeof n.text === "string" ? { text: n.text } : {}),
      ...(kind === "text" && typeof n.shape === "string" && n.shape !== "rectangle" ? { shape: n.shape } : {}),
      ...(kind === "link" && typeof n.url === "string" ? { url: n.url } : {}),
      ...(g ? { group: typeof g.label === "string" && g.label ? g.label : "a group" } : {}),
      x: b.x,
      y: b.y,
      width: b.w,
      height: b.h,
    };
  });
  const arrows = c.edges
    .filter((e) => byId.has(e.fromNode as string) && byId.has(e.toNode as string))
    .map((e): ArrowInWords => ({
      id: e.id,
      from: name(byId.get(e.fromNode as string)),
      to: name(byId.get(e.toNode as string)),
      ...(typeof e.label === "string" && e.label.trim() ? { label: e.label.trim() } : {}),
      says: arrowSentence(e, byId, []),
    }));
  return { cards, arrows };
}

/** The card an agent means: by id, by a note's path, or by name. Refused when none or several match. */
export function findCard(c: Canvas, ref: string, among?: (n: CanvasItem) => boolean): CanvasItem {
  const want = ref.replace(/^\[\[|\]\]$/g, "").trim();
  const nodes = among ? c.nodes.filter(among) : c.nodes;
  const byId = nodes.find((n) => n.id === want);
  if (byId) return byId;
  const low = want.toLowerCase();
  const noExt = (s: string) => s.replace(/\.(md|markdown|canvas)$/i, "");
  const hits = nodes.filter((n) => {
    if (typeof n.file === "string" && n.type === "file" && noExt(n.file.toLowerCase()) === noExt(low)) return true;
    if (n.type === "group") return typeof n.label === "string" && (n.label.toLowerCase() === low || `the group ${n.label}`.toLowerCase() === low);
    return cardName(n, []).toLowerCase() === low;
  });
  if (hits.length === 1) return hits[0]!;
  const names = nodes.map((n) => `${cardName(n, [])} (${n.id})`).slice(0, 40).join(", ");
  if (!hits.length) throw new HttpError(400, `No card “${want}” on this board. Its cards: ${names || "none yet"}`);
  throw new HttpError(400, `${hits.length} cards are called “${want}”: say which by id (${hits.map((n) => n.id).join(", ")})`);
}

// ── adding cards ───────────────────────────────────────────────────────────────────────────

/** The shapes a text card can be drawn as (the board's own list, web/components/Board.tsx). */
export const CARD_SHAPES = ["rectangle", "rounded", "ellipse", "diamond"] as const;
export type CardShape = (typeof CARD_SHAPES)[number];
export type NewCard = { note: string } | { text: string; shape?: CardShape } | { url: string } | { group: string };

function fields(card: NewCard): { item: Record<string, unknown>; w: number; h: number } {
  if ("note" in card) return { item: { type: "file", file: card.note }, w: BOARD_FILE.test(card.note) ? 320 : 400, h: BOARD_FILE.test(card.note) ? 240 : 300 };
  if ("url" in card) return { item: { type: "link", url: card.url }, w: 320, h: 120 };
  if ("group" in card) return { item: { type: "group", label: card.group }, w: 600, h: 400 };
  if (card.shape && card.shape !== "rectangle") return { item: { type: "text", text: card.text, shape: card.shape }, w: 220, h: card.shape === "diamond" ? 160 : 120 };
  return { item: { type: "text", text: card.text }, w: 320, h: Math.min(400, 48 + card.text.split("\n").length * 24) };
}

/** Through the layouts the board itself uses, which write to its live maps. */
function withLayout(c: Canvas, run: (nodes: Y.Map<Y.Map<unknown>>, edges: Y.Map<Y.Map<unknown>>) => void): Canvas {
  const doc = new Y.Doc();
  applyCanvasDiff(doc, c);
  const { nodes, edges } = canvasMaps(doc);
  doc.transact(() => run(nodes, edges));
  return canvasFromDoc(doc);
}

/**
 * Add cards. `notes` are paths already checked to exist. Inside a group when `group` names one
 * (its cards are then laid out again to make room); beside a card when `near` names one;
 * otherwise in a row under everything on the board. Nothing already there moves, except inside
 * that group.
 */
export function addCards(c: Canvas, cards: NewCard[], where: { group?: string; near?: string } = {}): { canvas: Canvas; added: string[] } {
  if (!cards.length) throw new HttpError(400, "Give at least one card");
  const on = new Set(c.nodes.filter((n) => n.type === "file" && typeof n.file === "string").map((n) => (n.file as string).toLowerCase()));
  const made: CanvasItem[] = [];
  const skipped: string[] = [];
  for (const card of cards) {
    if ("note" in card) {
      if (on.has(card.note.toLowerCase())) {
        skipped.push(card.note);
        continue;
      }
      on.add(card.note.toLowerCase());
    }
    const f = fields(card);
    made.push({ id: newId(), ...f.item, x: 0, y: 0, width: f.w, height: f.h });
  }
  if (!made.length) throw new HttpError(400, `Already on this board: ${skipped.join(", ")}`);

  const group = where.group ? findCard(c, where.group, (n) => n.type === "group") : null;
  if (group) {
    const g = boxOf(group);
    // Anywhere inside the frame: arranging the group gives each its place and fits the frame.
    for (const m of made) {
      m.width = Math.min(num(m.width), Math.max(GRID, g.w));
      m.height = Math.min(num(m.height), Math.max(GRID, g.h));
      m.x = g.x;
      m.y = g.y;
    }
    const canvas = withLayout({ ...c, nodes: [...c.nodes, ...made] }, (nodes) => arrange(nodes, group.id));
    return { canvas, added: made.map((m) => m.id) };
  }

  const solid = c.nodes.filter((n) => n.type !== "group").map(boxOf);
  const placed: Box[] = [];
  const free = (b: Box) => ![...solid, ...placed].some((o) => overlaps(o, b));
  const near = where.near ? boxOf(findCard(c, where.near)) : null;
  const everything = c.nodes.map(boxOf);
  let x = near ? near.x + near.w + GAP : everything.length ? Math.min(...everything.map((b) => b.x)) : 0;
  let y = near ? near.y : everything.length ? Math.max(...everything.map((b) => b.y + b.h)) + GAP * 2 : 0;
  const left = x;
  let rowH = 0;
  let inRow = 0;
  for (const m of made) {
    const b: Box = { x: snap(x), y: snap(y), w: num(m.width), h: num(m.height) };
    if (near) {
      // A column beside the card, each stepping down past whatever is in the way.
      for (let guard = 0; guard < 500 && !free(b); guard++) b.y += GRID;
      y = b.y + b.h + GAP;
    } else {
      // Rows of four under the board.
      if (inRow === 4) {
        x = left;
        y += rowH + GAP;
        rowH = 0;
        inRow = 0;
        b.x = snap(x);
        b.y = snap(y);
      }
      x = b.x + b.w + GAP;
      rowH = Math.max(rowH, b.h);
      inRow++;
    }
    m.x = b.x;
    m.y = b.y;
    placed.push(b);
  }
  // Groups go underneath (first in the drawing order), as the board draws them.
  const groups = made.filter((m) => m.type === "group");
  const rest = made.filter((m) => m.type !== "group");
  return { canvas: { ...c, nodes: [...groups, ...c.nodes, ...rest] }, added: made.map((m) => m.id) };
}

// ── arrows ─────────────────────────────────────────────────────────────────────────────────

export interface NewArrow {
  from: string;
  to: string;
  label?: string;
  /** A head at both ends. */
  both_ways?: boolean;
}

export function connectCards(c: Canvas, arrows: NewArrow[]): { canvas: Canvas; added: string[]; says: string[] } {
  if (!arrows.length) throw new HttpError(400, "Give at least one arrow");
  const edges = [...c.edges];
  const added: string[] = [];
  const byId = new Map(c.nodes.map((n) => [n.id, n]));
  for (const a of arrows) {
    const from = findCard(c, a.from);
    const to = findCard(c, a.to);
    if (from.id === to.id) throw new HttpError(400, `An arrow needs two cards: “${a.from}” and “${a.to}” are the same one`);
    const label = a.label?.trim() || undefined;
    const same = edges.find(
      (e) => ((e.fromNode === from.id && e.toNode === to.id) || (a.both_ways && e.fromNode === to.id && e.toNode === from.id)) && ((typeof e.label === "string" ? e.label.trim() : "") || undefined) === label,
    );
    if (same) throw new HttpError(400, `There is already that arrow: ${arrowSentence(same, byId, [])}`);
    const e: CanvasItem = { id: newId(), fromNode: from.id, toNode: to.id, ...(a.both_ways ? { fromEnd: "arrow" } : {}), ...(label ? { label } : {}) };
    edges.push(e);
    added.push(e.id);
  }
  const canvas = { ...c, edges };
  return { canvas, added, says: edges.filter((e) => added.includes(e.id)).map((e) => arrowSentence(e, byId, [])) };
}

// ── arranging ──────────────────────────────────────────────────────────────────────────────

export const ARRANGEMENTS = ["tidy", "group", "mind_map"] as const;
export type Arrangement = (typeof ARRANGEMENTS)[number];

/**
 * Arrange the board as its own Tidy up does. tidy: snap to the grid and move apart what
 * overlaps. group: lay out the cards inside one group and fit its frame (`card` is the group).
 * mind_map: fan out from one card along the arrows (`card` is the centre).
 */
export function arrangeBoard(c: Canvas, how: Arrangement, card?: string): { canvas: Canvas; moved: number } {
  let canvas: Canvas;
  if (how === "tidy") canvas = withLayout(c, (nodes) => tidy(nodes, null));
  else if (how === "group") {
    if (!card) throw new HttpError(400, "Say which group, in `card`");
    const g = findCard(c, card, (n) => n.type === "group");
    canvas = withLayout(c, (nodes) => arrange(nodes, g.id));
  } else {
    if (!card) throw new HttpError(400, "Say which card is the centre, in `card`");
    const root = findCard(c, card, (n) => n.type !== "group");
    canvas = withLayout(c, (nodes, edges) => mindMap(nodes, edges, root.id));
  }
  const was = new Map(c.nodes.map((n) => [n.id, n]));
  const moved = canvas.nodes.filter((n) => {
    const o = was.get(n.id);
    return !o || ["x", "y", "width", "height"].some((k) => num(o[k]) !== num(n[k]));
  }).length;
  return { canvas, moved };
}

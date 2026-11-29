// A book's two boards (F45 step 4, docs/design/F45.md), drawn from what its chapters record
// (src/bookFacts.ts) and the relationships its notes state:
//
//   cast     the characters (or concepts) in a ring, joined by the relationships their notes
//            state ("mentors", "rival of") and, dashed, by the chapters they share
//   threads  each thread of the plot (or line of argument) as a row, its chapters as cards in
//            order across it; a chapter that moves two threads sits in both rows, one above
//            the other, so the chapters where the book's threads meet line up
//
// They are ordinary boards, kept in the Book folder. Drawn again, a card that was moved stays
// where it was put, cards and arrows the person added stay, and only what this file drew
// (ids starting "bk-") is brought up to date.

import { HttpError } from "./auth";
import * as book from "./book";
import { BOOK_FOLDER, PACKS, type Tracked } from "./bookPacks";
import * as bookFacts from "./bookFacts";
import { type Canvas, type CanvasItem, parseCanvas, serialiseCanvas } from "./canvas";
import { sql } from "./db";
import { emit } from "./events";
import { normaliseTarget } from "./markdown";
import * as notes from "./notes";
import { vaultKinds } from "./relationshipIndex";
import { kindNamed } from "./relationships";
import { relationsFrom } from "./typeIndex";
import { linkTargets, TYPES_FOLDER } from "./types";

export type Which = "cast" | "threads";
export const WHICH: Which[] = ["cast", "threads"];

const MINE = "bk-";
const CARD = { w: 280, h: 160 };
const CHAPTER = { w: 240, h: 160 };
const GAP = 40;
/** More than this and the board is a wall. */
export const MOST_CAST = 60;
export const MOST_THREADS = 40;
export const MOST_COLUMNS = 150;
/** The most dashed "chapters together" lines one card takes. */
const SHARED_EACH = 4;

export interface CastNote {
  id: number;
  path: string;
  title: string;
}

/** The cast board. `relations` are what the notes state; `shared` is how many chapters each
 *  pair is in together. Pure. */
export function castCanvas(cast: CastNote[], relations: { from: number; to: number; label: string }[], shared: { a: number; b: number; chapters: number }[]): Canvas {
  const id = (n: number) => `${MINE}n${n}`;
  const nodes: CanvasItem[] = [];
  const n = cast.length;
  if (n > 24) {
    const cols = Math.ceil(Math.sqrt(n));
    cast.forEach((c, i) => nodes.push({ id: id(c.id), type: "file", file: c.path, x: (i % cols) * (CARD.w + GAP * 3), y: Math.floor(i / cols) * (CARD.h + GAP * 3), width: CARD.w, height: CARD.h }));
  } else {
    // A ring, wide enough that neighbours don't touch, first card at the top.
    const r = n <= 1 ? 0 : Math.max(360, Math.round((n * (CARD.w + GAP)) / (2 * Math.PI)));
    cast.forEach((c, i) => {
      const at = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, n);
      nodes.push({ id: id(c.id), type: "file", file: c.path, x: Math.round(r * Math.cos(at) - CARD.w / 2), y: Math.round(r * Math.sin(at) * 0.8 - CARD.h / 2), width: CARD.w, height: CARD.h });
    });
  }
  const on = new Set(cast.map((c) => c.id));
  const edges: CanvasItem[] = [];
  const stated = new Set<string>();
  const pair = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const seen = new Set<string>();
  for (const r of relations) {
    if (!on.has(r.from) || !on.has(r.to) || r.from === r.to) continue;
    const key = `${r.from}-${r.to}-${r.label.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    stated.add(pair(r.from, r.to));
    // Said from both sides in the same words ("ally of"): one arrow, a head at each end.
    const back = relations.some((x) => x.from === r.to && x.to === r.from && x.label.toLowerCase() === r.label.toLowerCase());
    if (back && r.from > r.to) continue;
    edges.push({ id: `${MINE}e-r${r.from}-${r.to}-${r.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, fromNode: id(r.from), toNode: id(r.to), ...(back ? { fromEnd: "arrow" } : {}), label: r.label });
  }
  const took = new Map<number, number>();
  for (const s of [...shared].sort((x, y) => y.chapters - x.chapters || x.a - y.a || x.b - y.b)) {
    if (!on.has(s.a) || !on.has(s.b) || s.a === s.b || stated.has(pair(s.a, s.b))) continue;
    if ((took.get(s.a) ?? 0) >= SHARED_EACH || (took.get(s.b) ?? 0) >= SHARED_EACH) continue;
    took.set(s.a, (took.get(s.a) ?? 0) + 1);
    took.set(s.b, (took.get(s.b) ?? 0) + 1);
    const [a, b] = s.a < s.b ? [s.a, s.b] : [s.b, s.a];
    edges.push({ id: `${MINE}e-s${a}-${b}`, fromNode: id(a), toNode: id(b), toEnd: "none", line: "dashed", label: `${s.chapters} ${s.chapters === 1 ? "chapter" : "chapters"}` });
  }
  return { nodes, edges, extra: {} };
}

export interface ThreadChapter {
  id: number;
  /** How to link to it: its title, or its path when another note has the same title. */
  link: string;
  title: string;
  summary: string;
  /** The threads it moves, by note id. */
  threads: number[];
}

/** The threads board: a row for each thread, a column for each chapter that moves one. Pure. */
export function threadsCanvas(threads: CastNote[], chapters: ThreadChapter[]): Canvas {
  const cols = chapters.filter((c) => c.threads.some((t) => threads.some((x) => x.id === t))).slice(0, MOST_COLUMNS);
  const first = (t: CastNote) => {
    const at = cols.findIndex((c) => c.threads.includes(t.id));
    return at === -1 ? Number.MAX_SAFE_INTEGER : at;
  };
  const rows = [...threads].sort((a, b) => first(a) - first(b) || a.title.localeCompare(b.title));
  const nodes: CanvasItem[] = [];
  const edges: CanvasItem[] = [];
  rows.forEach((t, row) => {
    const y = row * (CARD.h + GAP);
    const head = `${MINE}t${t.id}`;
    nodes.push({ id: head, type: "file", file: t.path, x: 0, y, width: CARD.w, height: CARD.h });
    let last = head;
    cols.forEach((c, col) => {
      if (!c.threads.includes(t.id)) return;
      const card = `${MINE}t${t.id}-c${c.id}`;
      const about = c.summary.length > 220 ? `${c.summary.slice(0, 219)}…` : c.summary;
      nodes.push({ id: card, type: "text", text: `**[[${c.link}|${c.title}]]**${about ? `\n\n${about}` : ""}`, x: CARD.w + GAP * 2 + col * (CHAPTER.w + GAP), y, width: CHAPTER.w, height: CHAPTER.h });
      edges.push({ id: `${MINE}e-${last.slice(MINE.length)}-c${c.id}`, fromNode: last, toNode: card });
      last = card;
    });
  });
  return { nodes, edges, extra: {} };
}

const PLACE = ["x", "y", "width", "height"] as const;

/** A board drawn again: what was drawn before keeps where it was put and how it was styled,
 *  and takes its new words; what the person added themselves stays; what is no longer in the
 *  book goes. Pure. */
export function redraw(old: Canvas | null, drawn: Canvas): Canvas {
  if (!old) return drawn;
  const was = new Map(old.nodes.map((n) => [n.id, n]));
  const nodes: CanvasItem[] = drawn.nodes.map((n) => {
    const o = was.get(n.id);
    if (!o) return n;
    const kept: CanvasItem = { ...o, ...n };
    for (const k of PLACE) if (typeof o[k] === "number") kept[k] = o[k];
    return kept;
  });
  const on = new Set(nodes.map((n) => n.id));
  for (const o of old.nodes) {
    if (!o.id.startsWith(MINE) && !on.has(o.id)) (nodes.push(o), on.add(o.id));
  }
  const wasEdge = new Map(old.edges.map((e) => [e.id, e]));
  const edges: CanvasItem[] = drawn.edges.map((e) => ({ ...(wasEdge.get(e.id) ?? {}), ...e }));
  for (const e of old.edges) {
    if (!e.id.startsWith(MINE) && on.has(String(e.fromNode)) && on.has(String(e.toNode))) edges.push(e);
  }
  return { nodes, edges, extra: old.extra };
}

// ── from the collection ─────────────────────────────────────────────────────────────────────

/** The notes of a tracked type, and a way from a link's target to one of them. */
async function trackedNotes(vaultId: number, type: string) {
  const rows = await sql`select id, path, title, frontmatter from notes where vault_id = ${vaultId} and lower(type_name) = ${type.toLowerCase()} and path not ilike ${TYPES_FOLDER + "/%"} and lower(path) like '%.md' order by lower(title)`;
  const list = rows.map((r) => ({ id: Number(r.id), path: String(r.path), title: String(r.title) }));
  const byName = new Map<string, number>();
  for (const r of rows) {
    for (const name of [String(r.title), ...(Array.isArray(r.frontmatter?.aliases) ? r.frontmatter.aliases.map(String) : [])]) {
      if (!byName.has(normaliseTarget(name))) byName.set(normaliseTarget(name), Number(r.id));
    }
  }
  const find = (target: string) => byName.get(normaliseTarget(target.split("/").pop()!));
  return { list, find };
}

export const boardPath = (t: Tracked) => `${BOOK_FOLDER}/${t.board}.canvas`;

async function cast(vaultId: number, t: Tracked): Promise<{ canvas: Canvas; cards: number; left: number }> {
  const [{ list, find }, o, { kinds }] = await Promise.all([trackedNotes(vaultId, t.type), bookFacts.chapters(vaultId), vaultKinds(vaultId)]);
  if (!list.length) throw new HttpError(400, `There are no ${t.type} notes yet, so there's nothing to draw. Make one, or fill in the chapters' facts on the Book page and make notes for the names it finds.`);
  const appears = new Map<number, number>();
  const together = new Map<string, { a: number; b: number; chapters: number }>();
  for (const c of o.chapters) {
    const ids = [...new Set(linkTargets(c.facts[t.prop]).map(find).filter((x): x is number => x !== undefined))].sort((a, b) => a - b);
    for (const id of ids) appears.set(id, (appears.get(id) ?? 0) + 1);
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const key = `${ids[i]}-${ids[j]}`;
        const p = together.get(key) ?? { a: ids[i]!, b: ids[j]!, chapters: 0 };
        p.chapters++;
        together.set(key, p);
      }
    }
  }
  const ids = new Set(list.map((n) => n.id));
  const relations: { from: number; to: number; label: string }[] = [];
  for (const n of list) {
    for (const r of await relationsFrom(vaultId, n.id)) {
      if (ids.has(r.id) && r.id !== n.id) relations.push({ from: n.id, to: r.id, label: kindNamed(kinds, r.property)?.label ?? r.property });
    }
  }
  // Those the chapters or each other name; all of them while nothing names any yet.
  const named = new Set([...appears.keys(), ...relations.flatMap((r) => [r.from, r.to])]);
  const pool = named.size ? list.filter((n) => named.has(n.id)) : list;
  const shown = [...pool].sort((a, b) => (appears.get(b.id) ?? 0) - (appears.get(a.id) ?? 0) || a.title.localeCompare(b.title)).slice(0, MOST_CAST);
  // With few chapters one in common is worth a line; in a long book, two.
  const least = o.chapters.length >= 8 ? 2 : 1;
  return { canvas: castCanvas(shown, relations, [...together.values()].filter((p) => p.chapters >= least)), cards: shown.length, left: pool.length - shown.length };
}

async function threads(vaultId: number, t: Tracked): Promise<{ canvas: Canvas; cards: number; left: number }> {
  const [{ list, find }, o] = await Promise.all([trackedNotes(vaultId, t.type), bookFacts.chapters(vaultId)]);
  if (!list.length) throw new HttpError(400, `There are no ${t.type} notes yet, so there's nothing to draw. Make one, or fill in the chapters' facts on the Book page and make notes for the names it finds.`);
  const titles = new Map<string, number>();
  for (const c of o.chapters) titles.set(c.title.toLowerCase(), (titles.get(c.title.toLowerCase()) ?? 0) + 1);
  const said = (v: string | string[] | null | undefined) => (Array.isArray(v) ? v.join(" ") : (v ?? "")).replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g, (_m, x: string, alias?: string) => alias || x.split("/").pop()!);
  const chapters: ThreadChapter[] = o.chapters.map((c) => ({
    id: c.id,
    title: c.title,
    link: (titles.get(c.title.toLowerCase()) ?? 0) > 1 ? c.path.replace(/\.md$/i, "") : c.title,
    summary: said(c.facts.description).replace(/\s+/g, " ").trim(),
    threads: [...new Set(linkTargets(c.facts[t.prop]).map(find).filter((x): x is number => x !== undefined))],
  }));
  const moved = new Set(chapters.flatMap((c) => c.threads));
  // Threads the chapters move first; one no chapter moves yet still gets its row, to be seen.
  const shown = [...list].sort((a, b) => Number(moved.has(b.id)) - Number(moved.has(a.id)) || a.title.localeCompare(b.title)).slice(0, MOST_THREADS);
  return { canvas: threadsCanvas(shown, chapters), cards: shown.length, left: list.length - shown.length };
}

/** Draw one of the book's boards, or bring it up to date. Returns the board to open. */
export async function draw(vaultId: number, userId: number, which: Which): Promise<{ id: number; path: string; name: string; made: boolean; cards: number; left: number }> {
  const b = await book.get(vaultId);
  if (!b) throw new HttpError(400, "This collection isn't set up as a book: its owner does that in Settings → This collection → Book");
  const t = which === "cast" ? PACKS[b.genre].cast : PACKS[b.genre].threads;
  const { canvas, cards, left } = which === "cast" ? await cast(vaultId, t) : await threads(vaultId, t);
  const path = boardPath(t);
  const had = await notes.findByPath(vaultId, path);
  if (had) {
    await notes.overwriteContent(Number(had.id), (cur) => serialiseCanvas(redraw(parseCanvas(cur), canvas)), userId, "book");
    return { id: Number(had.id), path, name: t.board, made: false, cards, left };
  }
  const made = await notes.createNote(vaultId, userId, path, serialiseCanvas(canvas));
  emit(vaultId, { type: "vault.changed" });
  return { id: made.id, path, name: t.board, made: true, cards, left };
}

// A note's related notes as a board (2026-11-23: this takes the graph view's place). The note
// sits in the middle; the notes it links to or names in a relationship go to its right, the
// ones that link to it to its left, each joined by an arrow that says the kind of relationship
// (a plain link has no label). The arrows are worked out exactly as the board does when a note
// is dropped on it (web/lib/boardRelations.ts), so the two never disagree.
//
// The board is made beside the note, named "<Title> (related)", and is an ordinary board from
// then on. Asked for again, the same board opens; **Add related notes** on it brings in what's
// new since.

import { arrowsFor, type NoteLinks } from "../web/lib/boardRelations";
import { HttpError } from "./auth";
import { type Canvas, type CanvasItem, isCanvasPath, serialiseCanvas } from "./canvas";
import { emit } from "./events";
import * as notes from "./notes";
import { vaultKinds } from "./relationshipIndex";
import { kindNamed } from "./relationships";
import { backlinksWithProperty, relationsFrom } from "./typeIndex";

const CENTRE = { w: 400, h: 300 };
const CARD = { w: 320, h: 200 };
const GAP = 40;
const AWAY = 160; // between the middle card and the columns either side
const PER_COLUMN = 4;
/** More than this and the board is a wall: the rest are left for Add related notes, by hand. */
export const MOST_RELATED = 60;

export interface Related {
  id: number;
  path: string;
  title: string;
}

/** The board for a note and the notes around it. Pure: `related` in the order to lay them out. */
export function relatedCanvas(centre: Related, related: Related[], arrows: { from: number; to: number; label: string | null }[]): Canvas {
  const card = (n: Related) => `n${n.id}`;
  const outward = new Set(arrows.filter((a) => a.from === centre.id).map((a) => a.to));
  const right = related.filter((n) => outward.has(n.id));
  const left = related.filter((n) => !outward.has(n.id));
  const nodes: CanvasItem[] = [{ id: card(centre), type: "file", file: centre.path, x: 0, y: 0, width: CENTRE.w, height: CENTRE.h }];
  const column = (list: Related[], side: 1 | -1) => {
    for (let c = 0; c * PER_COLUMN < list.length; c++) {
      const col = list.slice(c * PER_COLUMN, (c + 1) * PER_COLUMN);
      const tall = col.length * CARD.h + (col.length - 1) * GAP;
      const x = side === 1 ? CENTRE.w + AWAY + c * (CARD.w + GAP) : -AWAY - CARD.w - c * (CARD.w + GAP);
      col.forEach((n, i) => nodes.push({ id: card(n), type: "file", file: n.path, x, y: Math.round(CENTRE.h / 2 - tall / 2 + i * (CARD.h + GAP)), width: CARD.w, height: CARD.h }));
    }
  };
  column(right, 1);
  column(left, -1);
  const on = new Set(nodes.map((n) => n.id));
  // Two notes that link to each other plainly get one arrow with a head at each end.
  const plain = (from: number, to: number) => arrows.some((a) => a.from === from && a.to === to && a.label === null);
  const edges: CanvasItem[] = [];
  for (const a of arrows) {
    if (!on.has(`n${a.from}`) || !on.has(`n${a.to}`)) continue;
    const both = a.label === null && plain(a.to, a.from);
    if (both && a.from > a.to) continue;
    edges.push({ id: `e${edges.length}`, fromNode: `n${a.from}`, toNode: `n${a.to}`, ...(both ? { fromEnd: "arrow" } : {}), ...(a.label ? { label: a.label } : {}) });
  }
  return { nodes, edges, extra: {} };
}

/** A note's links and relationships, as the board asks for them. */
async function linksOf(vaultId: number, noteId: number): Promise<NoteLinks & { notes: Map<number, Related> }> {
  const [back, out, rel] = await Promise.all([backlinksWithProperty(vaultId, noteId), notes.outgoing(vaultId, noteId), relationsFrom(vaultId, noteId)]);
  const found = new Map<number, Related>();
  for (const b of back) if (!isCanvasPath(b.path)) found.set(Number(b.id), { id: Number(b.id), path: b.path, title: b.title });
  for (const r of rel) found.set(r.id, { id: r.id, path: r.path, title: r.title });
  for (const o of out) if (o.id !== null && o.path && !isCanvasPath(o.path) && !found.has(Number(o.id))) found.set(Number(o.id), { id: Number(o.id), path: o.path, title: o.path.split("/").pop()!.replace(/\.md$/i, "") });
  found.delete(noteId);
  return {
    backlinks: back.filter((b) => found.has(Number(b.id))).map((b) => ({ id: Number(b.id), properties: b.properties })),
    outgoing: out.filter((o) => o.id !== null && found.has(Number(o.id))).map((o) => ({ id: Number(o.id) })),
    relations: rel.map((r) => ({ property: r.property, id: r.id })),
    notes: found,
  };
}

/** Open (making it the first time) the board of a note and everything related to it. */
export async function relatedBoard(vaultId: number, userId: number, noteId: number): Promise<{ id: number; made: boolean; related: number; left: number }> {
  const me = await notes.getNote(vaultId, noteId);
  if (isCanvasPath(me.path)) throw new HttpError(400, "A board has no related notes of its own: select a note's card on it and choose Add related notes");
  const path = `${me.path.replace(/\.md$/i, "")} (related).canvas`;
  const had = await notes.findByPath(vaultId, path);
  if (had) return { id: Number(had.id), made: false, related: 0, left: 0 };
  const links = await linksOf(vaultId, noteId);
  if (!links.notes.size) throw new HttpError(400, `Nothing links to “${me.title}” and it links to nothing yet, so there's nothing to put on a board`);
  const all = [...links.notes.values()].sort((a, b) => a.title.localeCompare(b.title));
  const shown = all.slice(0, MOST_RELATED);
  const { kinds } = await vaultKinds(vaultId);
  const arrows = arrowsFor(noteId, links, new Set([noteId, ...shown.map((n) => n.id)]), (p) => kindNamed(kinds, p)?.label ?? p);
  const canvas = relatedCanvas({ id: noteId, path: me.path, title: me.title }, shown, arrows);
  const board = await notes.createNote(vaultId, userId, path, serialiseCanvas(canvas));
  emit(vaultId, { type: "vault.changed" });
  return { id: board.id, made: true, related: shown.length, left: all.length - shown.length };
}

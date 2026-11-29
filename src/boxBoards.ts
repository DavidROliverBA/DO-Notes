// Boxes to boards (F43 step 6): the reverse of src/boardBoxes.ts, now that boards are the visual
// surface again and the map has gone. A box is a hub note that other notes are part of; its
// board shows what's in it as the map drew it: notes as cards, a box inside it as a group, and
// the relationships between them as labelled arrows.
//
// Nothing is taken away: the notes keep their part-of (the explorer and hub notes still place
// them), and the board is a new `.canvas` beside the hub. So Undo is only sending the boards it
// made to Trash, offered for 30 days like the other conversions.

import { HttpError } from "./auth";
import { isCanvasPath, serialiseCanvas } from "./canvas";
import { sql } from "./db";
import { emit } from "./events";
import { UNDO_DAYS } from "./hubs";
import { getLayout } from "./map";
import * as notes from "./notes";
import { boxBoardName, type BoxCanvas, boxCanvasList } from "./partOfTree";

interface Planned {
  box: BoxCanvas;
  /** Where its board goes: beside the hub note. */
  path: string;
  /** The board already there, if this box has one. */
  existing: number | null;
}

async function plan(vaultId: number): Promise<Planned[]> {
  const rows = await sql<{ id: number; path: string; title: string; content: string }[]>`select id, path, title, content from notes where vault_id = ${vaultId}`;
  const md = rows.filter((r) => !isCanvasPath(r.path)).map((r) => ({ id: Number(r.id), path: r.path, title: r.title, content: r.content }));
  const boards = new Map(rows.filter((r) => isCanvasPath(r.path)).map((r) => [r.path.toLowerCase(), Number(r.id)]));
  const saved = new Map((await getLayout(vaultId)).map((l) => [l.note, { ord: l.ord, x: l.x, y: l.y }]));
  const paths = new Map(md.map((n) => [n.id, n.path]));
  return boxCanvasList(md, paths, saved, true).map((box) => {
    const hub = paths.get(box.root)!;
    const path = `${hub.includes("/") ? hub.slice(0, hub.lastIndexOf("/") + 1) : ""}${boxBoardName(box.title)}`;
    return { box, path, existing: boards.get(path.toLowerCase()) ?? null };
  });
}

const text = (b: BoxCanvas) => serialiseCanvas({ nodes: b.nodes as never, edges: b.edges as never, extra: {} });

/** What turning boxes into boards would make. A box that has a board of its name already is left alone. */
export async function previewBoxBoards(vaultId: number) {
  const all = await plan(vaultId);
  return {
    boards: all
      .filter((p) => p.existing === null)
      .map((p) => ({
        box: p.box.title,
        path: p.path,
        notes: p.box.nodes.filter((n) => n.type === "file").length,
        groups: p.box.nodes.filter((n) => n.type === "group").length,
        arrows: p.box.edges.length,
      })),
    have: all.filter((p) => p.existing !== null).length,
  };
}

/** Make a board for every box that hasn't one. */
export async function convertBoxes(vaultId: number, userId: number): Promise<{ restorePoint: number; boards: number }> {
  const todo = (await plan(vaultId)).filter((p) => p.existing === null);
  if (!todo.length) throw new HttpError(400, "There are no boxes to turn into boards");
  const made: number[] = [];
  for (const p of todo) made.push((await notes.createNote(vaultId, userId, p.path, text(p.box))).id);
  const [rp] = (await sql`insert into restore_points (vault_id, kind, data, created_by) values (${vaultId}, 'boxboards', ${sql.json({ made } as never)}, ${userId}) returning id`) as unknown as [{ id: number }];
  emit(vaultId, { type: "vault.changed" });
  return { restorePoint: Number(rp.id), boards: made.length };
}

/** Undo: the boards it made go to Trash (one edited since goes too, and can be restored from there). */
export async function undoBoxBoards(vaultId: number, id: number, userId: number): Promise<{ boards: number }> {
  const [rp] = await sql`select data from restore_points where id = ${id} and vault_id = ${vaultId} and kind = 'boxboards' and undone_at is null and created_at > now() - make_interval(days => ${UNDO_DAYS})`;
  if (!rp) throw new HttpError(404, "That can't be undone any more");
  let boards = 0;
  for (const nid of (rp.data as { made: number[] }).made) {
    await notes.deleteNote(vaultId, nid, userId).then(
      () => boards++,
      () => {},
    );
  }
  await sql`update restore_points set undone_at = now() where id = ${id}`;
  emit(vaultId, { type: "vault.changed" });
  return { boards };
}

/** Open as board: this box's board, made now if it hasn't one. */
export async function boardForBox(vaultId: number, userId: number, noteId: number): Promise<{ id: number; made: boolean }> {
  const p = (await plan(vaultId)).find((x) => x.box.root === noteId);
  if (!p) throw new HttpError(400, "Nothing is part of this note yet, so there's nothing to put on a board");
  if (p.existing !== null) return { id: p.existing, made: false };
  const n = await notes.createNote(vaultId, userId, p.path, text(p.box));
  emit(vaultId, { type: "vault.changed" });
  return { id: n.id, made: true };
}

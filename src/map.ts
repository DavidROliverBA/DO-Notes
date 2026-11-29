// The map's layout (F42 step 3): per collection, each note's order in the box it's in and where
// it was put, kept beside the notes (view state, never in the Markdown). The browser lays the map
// out from this and the notes' relationships (web/lib/mapLayout.ts).

import { sql } from "./db";
import { emit } from "./events";

export interface Placed {
  note: number;
  ord: number | null;
  x: number | null;
  y: number | null;
}

export async function getLayout(vaultId: number): Promise<Placed[]> {
  const rows = await sql`select note_id, ord, x, y from map_layout where vault_id = ${vaultId}`;
  return rows.map((r) => ({ note: Number(r.note_id), ord: r.ord, x: r.x, y: r.y }));
}

/** Set the order and/or position of some notes. A field left out keeps its value; notes that
 *  aren't in the collection are skipped. Everyone with the map open hears of it (F42 step 6). */
export async function setLayout(vaultId: number, items: { note: number; ord?: number | null; x?: number | null; y?: number | null }[], by: number | null = null): Promise<number> {
  if (!items.length) return 0;
  const ids = items.map((i) => i.note);
  const mine = new Set((await sql`select id from notes where vault_id = ${vaultId} and id in ${sql(ids)}`).map((r) => Number(r.id)));
  let n = 0;
  for (const i of items) {
    if (!mine.has(i.note)) continue;
    await sql`
      insert into map_layout (vault_id, note_id, ord, x, y)
      values (${vaultId}, ${i.note}, ${i.ord ?? null}, ${i.x ?? null}, ${i.y ?? null})
      on conflict (vault_id, note_id) do update set
        ord = case when ${i.ord !== undefined} then excluded.ord else map_layout.ord end,
        x = case when ${i.x !== undefined} then excluded.x else map_layout.x end,
        y = case when ${i.y !== undefined} then excluded.y else map_layout.y end,
        updated_at = now()`;
    n++;
  }
  if (n) emit(vaultId, { type: "map.changed", by });
  return n;
}

// ── who has what picked up ────────────────────────────────────────────────────────────────
// The note each person has selected or is dragging on the map, so the others see it outlined in
// that person's colour (as boards showed). Kept in memory only: it's about this moment, and a
// browser says it again every half minute while it holds, so one that went away is forgotten.

export interface Picked {
  by: number;
  name: string;
  note: number;
}
const FRESH = 75_000;
const picked = new Map<number, Map<number, { name: string; note: number; at: number }>>();

/** What the others have picked on this collection's map (not `except`'s own). */
export function selections(vaultId: number, except: number | null = null, now = Date.now()): Picked[] {
  const mine = picked.get(vaultId);
  if (!mine) return [];
  const out: Picked[] = [];
  for (const [by, s] of mine) {
    if (now - s.at > FRESH) mine.delete(by);
    else if (by !== except) out.push({ by, name: s.name, note: s.note });
  }
  if (!mine.size) picked.delete(vaultId);
  return out;
}

/** Say what someone has picked on the map (null: nothing now), and tell everyone with it open. */
export function setSelection(vaultId: number, user: { id: number; name: string }, note: number | null, now = Date.now()): void {
  let mine = picked.get(vaultId);
  const had = mine?.get(user.id)?.note ?? null;
  if (note === null) {
    mine?.delete(user.id);
    if (mine && !mine.size) picked.delete(vaultId);
  } else {
    if (!mine) picked.set(vaultId, (mine = new Map()));
    mine.set(user.id, { name: user.name, note, at: now });
  }
  // Saying the same again only keeps it fresh: nobody needs telling.
  if (had !== note) emit(vaultId, { type: "map.selected", by: user.id, name: user.name, note });
}

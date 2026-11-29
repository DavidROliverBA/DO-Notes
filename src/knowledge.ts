// Knowledge fields on a collection's types (F44 step 1). The ready-made types carry OKF's and
// AI-XF's fields (src/types.ts, `withKnowledge`); this gives them to the types a collection
// already has: what it would add to each, then the change, with a restore point that takes it
// back for 30 days.

import { sql } from "./db";
import { HttpError } from "./auth";
import { UNDO_DAYS } from "./hubs";
import * as notes from "./notes";
import { listTypes, updateType } from "./typeIndex";
import { KNOWLEDGE_PROPS, type TypeDef, withKnowledge, withTypeShape } from "./types";

export interface KnowledgePlan {
  types: { name: string; noteId: number; notes: number; add: string[]; kept: string[] }[];
  /** Types that have every field already. */
  done: string[];
}

interface Snapshot {
  types: { noteId: number; name: string; added: string[] }[];
}

const shapeOf = (t: TypeDef) => ({ icon: t.icon, colour: t.colour, properties: t.properties, cards: t.cards });

/** What adding the knowledge fields would do to each type. */
export async function previewKnowledge(vaultId: number): Promise<KnowledgePlan> {
  const { types } = await listTypes(vaultId);
  const plan: KnowledgePlan = { types: [], done: [] };
  for (const t of types) {
    const k = withKnowledge(t.properties);
    if (k.added.length) plan.types.push({ name: t.name, noteId: t.noteId, notes: t.count, add: k.added, kept: k.kept.filter((n) => !sameAsOurs(t, n)) });
    else plan.done.push(t.name);
  }
  return plan;
}

/** A property a type has under one of our names that is ours already (same kind and choices). */
function sameAsOurs(t: TypeDef, name: string): boolean {
  const mine = t.properties.find((p) => p.name.toLowerCase() === name);
  const ours = KNOWLEDGE_PROPS.find((p) => p.name === name)!;
  return !!mine && mine.kind === ours.kind && JSON.stringify(mine.options ?? []) === JSON.stringify(ours.options ?? []);
}

/** Add the fields to every type that lacks some. Notes aren't touched: a note of the type offers
 *  the new fields, empty, and says nothing more until someone fills one in. */
export async function addKnowledge(vaultId: number, userId: number): Promise<{ restorePoint: number | null; types: number; fields: number }> {
  const { types } = await listTypes(vaultId);
  const snap: Snapshot = { types: [] };
  for (const t of types) {
    const k = withKnowledge(t.properties);
    if (!k.added.length) continue;
    await updateType(vaultId, userId, t.name, { ...shapeOf(t), properties: k.properties });
    snap.types.push({ noteId: t.noteId, name: t.name, added: k.added });
  }
  if (!snap.types.length) return { restorePoint: null, types: 0, fields: 0 };
  const [rp] = await sql`insert into restore_points (vault_id, kind, data, created_by) values (${vaultId}, 'knowledge', ${sql.json(snap as never)}, ${userId}) returning id`;
  return { restorePoint: Number(rp!.id), types: snap.types.length, fields: snap.types.reduce((n, t) => n + t.added.length, 0) };
}

/** Take the fields back off the types they were added to. A field someone has since changed in
 *  the type (another kind, other choices) is theirs now and stays; what notes say stays too. */
export async function undoKnowledge(vaultId: number, id: number, userId: number): Promise<{ types: number; keptEdits: string[] }> {
  const [rp] = await sql`
    select data from restore_points
    where id = ${id} and vault_id = ${vaultId} and kind = 'knowledge' and undone_at is null and created_at > now() - make_interval(days => ${UNDO_DAYS})`;
  if (!rp) throw new HttpError(404, "That can't be undone any more");
  const snap = rp.data as Snapshot;
  const { types } = await listTypes(vaultId);
  const keptEdits: string[] = [];
  let changed = 0;
  for (const s of snap.types) {
    const t = types.find((x) => x.noteId === s.noteId);
    if (!t) continue; // the type has gone
    const mine = new Set(s.added.filter((n) => sameAsOurs(t, n)));
    if (mine.size < s.added.filter((n) => t.properties.some((p) => p.name.toLowerCase() === n)).length) keptEdits.push(t.name);
    if (!mine.size) continue;
    await notes.overwriteContent(t.noteId, (cur) => withTypeShape(cur, { ...shapeOf(t), properties: t.properties.filter((p) => !mine.has(p.name.toLowerCase())) }), userId, "undo");
    changed++;
  }
  await sql`update restore_points set undone_at = now() where id = ${id}`;
  return { types: changed, keptEdits };
}

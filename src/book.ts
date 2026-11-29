// Books (F45, docs/design/F45.md): a collection set up for writing a book. Setting one up writes
// its genre's pack (src/bookPacks.ts) into the collection as ordinary notes, adding only what
// isn't there and removing nothing, and remembers on the collection that it is a book. Marking a
// folder gives every note in it a type (its chapters, its characters), which is how a manuscript
// that was here already becomes a book's.

import { z } from "zod";
import * as assistantSetup from "./assistantSetup";
import { HttpError } from "./auth";
import { type Book, CHAPTER, type Genre, GENRES, PACKS, PULL_OUT_NOTE, readBook } from "./bookPacks";
import { isCanvasPath } from "./canvas";
import { flushNote } from "./collab";
import { sql } from "./db";
import { parseFrontmatter } from "./markdown";
import * as notes from "./notes";
import { withProperties } from "./props";
import { addKinds, vaultKinds } from "./relationshipIndex";
import { RELATIONSHIPS_NOTE } from "./relationships";
import { listTypes } from "./typeIndex";
import { kebabId } from "./aixfId";
import { starterNote, typeOf, TYPES_FOLDER } from "./types";

export const BookInput = z.object({ genre: z.enum(GENRES as [Genre, ...Genre[]]) });

export async function get(vaultId: number): Promise<Book | null> {
  const [v] = await sql`select book from vaults where id = ${vaultId}`;
  return readBook(v?.book);
}

export interface Plan {
  /** Types the pack has that the collection doesn't. */
  types: string[];
  /** Kinds of relationship it would add. */
  kinds: string[];
  /** Notes it would make. */
  notes: string[];
  /** What it would switch on for the assistant. */
  assistant: string[];
}

/** What setting the collection up as this genre's book would add. Nothing is written. */
export async function plan(vaultId: number, genre: Genre): Promise<Plan> {
  const pack = PACKS[genre];
  const [{ types }, { kinds }, setup, pullOut] = await Promise.all([listTypes(vaultId), vaultKinds(vaultId), assistantSetup.get(vaultId), notes.findByPath(vaultId, PULL_OUT_NOTE)]);
  const has = new Set(types.map((t) => t.name.toLowerCase()));
  const known = new Set(kinds.map((k) => k.rel));
  const made: string[] = [];
  if (!pullOut) made.push(PULL_OUT_NOTE);
  if (!setup.instructions && !(await notes.findByPath(vaultId, assistantSetup.DEFAULTS.instructions))) made.push(assistantSetup.DEFAULTS.instructions);
  // The pack's skills, in the collection's skills folder (the usual one until it's chosen).
  const skills = setup.skills ?? assistantSetup.DEFAULTS.skills;
  for (const k of pack.skills) if (!(await notes.findByPath(vaultId, `${skills}/${k.name}.md`))) made.push(`${skills}/${k.name}.md`);
  return {
    types: pack.types.map((t) => t.name).filter((n) => !has.has(n.toLowerCase())),
    kinds: pack.kinds.map((k) => k.label).filter((l) => !known.has(kebabId(l))),
    notes: made,
    assistant: [!setup.instructions && "its instructions", !setup.memory && "its memory", !setup.skills && "its skills", !setup.readFolders && "reading a whole folder at once"].filter(Boolean) as string[],
  };
}

/** For Settings: whether it's a book, what each genre would add, and how many chapters it has. */
export async function status(vaultId: number) {
  const [book, fiction, nonfiction, [c]] = await Promise.all([
    get(vaultId),
    plan(vaultId, "fiction"),
    plan(vaultId, "nonfiction"),
    sql`select count(*)::int as n from notes where vault_id = ${vaultId} and lower(type_name) = ${CHAPTER.toLowerCase()}`,
  ]);
  return { book, plans: { fiction, nonfiction }, chapters: Number(c?.n ?? 0) };
}

/** Set the collection up as a book, or change a book's genre or limits. Adds what its pack has
 *  and the collection lacks; a type, kind or note that is here already is left as it is. */
export async function setUp(vaultId: number, userId: number, input: z.infer<typeof BookInput>): Promise<Plan> {
  const pack = PACKS[input.genre];
  const todo = await plan(vaultId, input.genre);
  for (const t of pack.types) {
    if (todo.types.includes(t.name)) await notes.createNote(vaultId, userId, `${TYPES_FOLDER}/${t.name}.md`, starterNote(t));
  }
  await addKinds(vaultId, userId, pack.kinds, "book");
  const make = async (path: string, content: string) => {
    if (!(await notes.findByPath(vaultId, path))) await notes.createNote(vaultId, userId, path, await notes.withNewId(vaultId, path, content));
  };
  await make(PULL_OUT_NOTE, pack.pullOut);
  // The book's rules are the assistant's instructions: its own starter, when there's none yet.
  const setup = await assistantSetup.get(vaultId);
  if (!setup.instructions) await make(assistantSetup.DEFAULTS.instructions, pack.instructions);
  const skills = setup.skills ?? assistantSetup.DEFAULTS.skills;
  for (const k of pack.skills) await make(`${skills}/${k.name}.md`, k.content);
  await assistantSetup.set(vaultId, userId, {
    ...(setup.instructions ? {} : { instructions: assistantSetup.DEFAULTS.instructions }),
    ...(setup.memory ? {} : { memory: assistantSetup.DEFAULTS.memory }),
    ...(setup.skills ? {} : { skills: assistantSetup.DEFAULTS.skills }),
    readFolders: true,
  });
  const book: Book = { genre: input.genre };
  await sql`update vaults set book = ${sql.json(book as never)} where id = ${vaultId}`;
  return todo;
}

/** No longer a book. Its notes, types and kinds all stay. */
export async function clear(vaultId: number): Promise<void> {
  await sql`update vaults set book = null where id = ${vaultId}`;
}

// ── marking a folder ────────────────────────────────────────────────────────────────────────

export const MarkInput = z.object({ folder: z.string().min(1).max(300), type: z.string().min(1).max(80) });
export const UnmarkInput = z.object({ ids: z.array(z.number().int()).max(2000), type: z.string().min(1).max(80) });

const folderOf = (s: string) =>
  s
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\/+|\/+$/g, "")
    .replace(/\/{2,}/g, "/");
const under = (folder: string) => `${folder.toLowerCase().replace(/[\\%_]/g, "\\$&")}/%`;

/** The notes in a folder that marking would give the type to, and those it would pass over
 *  because they have a type already. Types, boards, the kinds note and the pack's own notes
 *  are never marked. */
async function markable(vaultId: number, folder: string, type: string) {
  const f = folderOf(folder);
  if (!f) throw new HttpError(400, "Which folder?");
  const { types } = await listTypes(vaultId);
  const def = types.find((t) => t.name.toLowerCase() === type.trim().toLowerCase());
  if (!def) throw new HttpError(400, `This collection has no type called “${type}”`);
  const rows = await sql`select id, path, type_name from notes where vault_id = ${vaultId} and lower(path) like ${under(f)} and lower(path) like '%.md' order by lower(path)`;
  const skip = (p: string) => isCanvasPath(p) || p.toLowerCase().startsWith(`${TYPES_FOLDER.toLowerCase()}/`) || p.toLowerCase() === RELATIONSHIPS_NOTE.toLowerCase() || p.toLowerCase() === PULL_OUT_NOTE.toLowerCase();
  const mine = rows.filter((r) => !skip(String(r.path)));
  if (!mine.length) throw new HttpError(404, `No notes in “${f}”`);
  return {
    type: def.name,
    folder: f,
    to: mine.filter((r) => !r.type_name).map((r) => ({ id: Number(r.id), path: String(r.path) })),
    already: mine.filter((r) => String(r.type_name ?? "").toLowerCase() === def.name.toLowerCase()).length,
    other: mine.filter((r) => r.type_name && String(r.type_name).toLowerCase() !== def.name.toLowerCase()).map((r) => ({ path: String(r.path), type: String(r.type_name) })),
  };
}

/** What marking a folder would do. Nothing is written. */
export async function previewMark(vaultId: number, folder: string, type: string) {
  const m = await markable(vaultId, folder, type);
  return { type: m.type, folder: m.folder, count: m.to.length, already: m.already, other: m.other.slice(0, 20), others: m.other.length };
}

/** Give every note in a folder that has no type this one. A note of another type is left. */
export async function markFolder(vaultId: number, userId: number, folder: string, type: string): Promise<{ type: string; ids: number[]; already: number; others: number }> {
  const m = await markable(vaultId, folder, type);
  for (const n of m.to) {
    await flushNote(n.id);
    await notes.overwriteContent(n.id, (cur) => (typeOf(parseFrontmatter(cur).data) ? cur : withProperties(cur, { type: m.type })), userId, "book");
  }
  return { type: m.type, ids: m.to.map((n) => n.id), already: m.already, others: m.other.length };
}

/** Undo for markFolder: take the type back off the notes it was given to, where it's still that. */
export async function unmark(vaultId: number, userId: number, ids: number[], type: string): Promise<{ count: number }> {
  if (!ids.length) return { count: 0 };
  const rows = await sql`select id from notes where vault_id = ${vaultId} and id in ${sql(ids)} and lower(type_name) = ${type.trim().toLowerCase()}`;
  for (const r of rows) {
    await flushNote(Number(r.id));
    await notes.overwriteContent(Number(r.id), (cur) => (String(typeOf(parseFrontmatter(cur).data) ?? "").toLowerCase() === type.trim().toLowerCase() ? withProperties(cur, { type: null }) : cur), userId, "book");
  }
  return { count: rows.length };
}

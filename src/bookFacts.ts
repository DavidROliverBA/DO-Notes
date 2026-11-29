// A chapter's facts (F45 step 2, docs/design/F45.md): what a chapter says, kept as properties
// on the chapter note, so the pictures and the assistant can work from them without reading the
// whole book each time.
//
// Which facts there are is read from the collection's Chapter type: a one-line `description`,
// then each of its own properties. A relation is filled from the notes of the type it points at
// (or a new name, written as a link to a note that isn't there yet), a select is one of its
// options, text is one plain line, a list is a few short plain items.
//
// Filling them in is done by an agent that read the chapter itself (`set_chapter_facts`, over
// MCP). What arrives is data: a note is chosen by its name (or its number in a list), an option
// by its name, and free text is cleaned to a plain line, so a chapter can't make anything else
// be written.
//
// What was written is remembered beside the note (`notes.book_index`, with a hash of the text it
// was read from). A fact the person has changed since is theirs and is left alone; a chapter
// whose text has changed since is "stale".

import { createHash } from "node:crypto";
import { z } from "zod";
import { HttpError } from "./auth";
import { BOOK_FOLDER, CHAPTER, PACKS, PULL_OUT_NOTE } from "./bookPacks";
import * as book from "./book";
import { isCanvasPath } from "./canvas";
import { flushNote } from "./collab";
import { sql } from "./db";
import { plain } from "./knowledgeAssist";
import { normalisePath, normaliseTarget, parseFrontmatter } from "./markdown";
import * as notes from "./notes";
import { withProperties } from "./props";
import { instantNow } from "./trust";
import { listTypes } from "./typeIndex";
import { KNOWLEDGE_PROPS, linkTargets, newTypedNote, type TypeDef, TYPES_FOLDER } from "./types";

const MAX_CANDIDATES = 400;
const MAX_LINKS = 40;
const MAX_TEXT = 400;
const MAX_NAME = 80;

export interface Fact {
  name: string;
  kind: "text" | "select" | "relation" | "list";
  options?: string[];
  /** For a relation: the type it points at, and whether it holds more than one. */
  type?: string;
  many?: boolean;
}

const KNOWLEDGE = new Set(KNOWLEDGE_PROPS.map((p) => p.name.toLowerCase()));

/** The facts a chapter records: its description, then the Chapter type's own properties that
 *  can be filled from text (numbers, dates and tick boxes are left to the person). */
export function factsOf(def: Pick<TypeDef, "properties"> | undefined): Fact[] {
  const out: Fact[] = [{ name: "description", kind: "text" }];
  for (const p of def?.properties ?? []) {
    if (KNOWLEDGE.has(p.name.toLowerCase())) continue;
    if (p.kind === "text" || p.kind === "list") out.push({ name: p.name, kind: p.kind });
    else if (p.kind === "select" && p.options?.length) out.push({ name: p.name, kind: "select", options: p.options });
    else if (p.kind === "relation") out.push({ name: p.name, kind: "relation", type: p.type, many: !!p.many });
  }
  return out;
}

export interface Candidate {
  id: number;
  title: string;
  /** Other names it goes by. */
  aliases: string[];
  about: string;
}

/** A name fit to be a link's target: one plain line with nothing a link can't hold. */
const cleanName = (s: unknown) => plain(s, MAX_NAME * 2).replace(/[[\]|#^]/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
const blank = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
const asList = (v: unknown): string[] => (blank(v) ? [] : (Array.isArray(v) ? v : [v]).map((x) => String(x).trim()).filter(Boolean));
/** Whether two property values say the same thing (one link and a list of one are the same). */
export const sameValue = (a: unknown, b: unknown) => JSON.stringify(asList(a)) === JSON.stringify(asList(b));

/** What was offered, cleaned to what may be written: a value for each fact it names and has
 *  something for. A relation's items are numbers from that type's list, or names; a name that
 *  isn't in the list is kept as a link to a note that isn't there yet. */
export function cleanFacts(offered: Record<string, unknown>, facts: Fact[], candidates: Record<string, Candidate[]>): Record<string, string | string[] | null> {
  const out: Record<string, string | string[] | null> = {};
  const key = (name: string) => Object.keys(offered).find((k) => k.toLowerCase() === name.toLowerCase());
  for (const f of facts) {
    const k = key(f.name);
    if (k === undefined) continue;
    const v = offered[k];
    if (f.kind === "text") out[f.name] = plain(v, MAX_TEXT) || null;
    else if (f.kind === "select") {
      const hit = f.options!.find((o) => o.toLowerCase() === String(v ?? "").trim().toLowerCase());
      if (hit || blank(v)) out[f.name] = hit ?? null;
    } else if (f.kind === "list") {
      const items = [...new Set((Array.isArray(v) ? v : blank(v) ? [] : [v]).map((x) => plain(x, 120)).filter(Boolean))].slice(0, MAX_LINKS);
      out[f.name] = items.length ? items : null;
    } else {
      const list = candidates[(f.type ?? "").toLowerCase()] ?? [];
      const links: string[] = [];
      for (const item of Array.isArray(v) ? v : blank(v) ? [] : [v]) {
        let title = "";
        if (typeof item === "number" && Number.isInteger(item)) title = list[item - 1]?.title ?? "";
        else if (typeof item === "string") {
          const name = cleanName(linkTargets(item)[0] ?? item);
          const want = name.toLowerCase();
          title = list.find((c) => c.title.toLowerCase() === want || c.aliases.some((a) => a.toLowerCase() === want))?.title ?? name;
        }
        const link = title ? `[[${title}]]` : "";
        if (link && !links.includes(link)) links.push(link);
        if (links.length >= MAX_LINKS) break;
      }
      out[f.name] = !links.length ? null : f.many ? links : links[0]!;
    }
  }
  return out;
}

/** A hash of a chapter's text, without its properties: what its facts were read from. */
export function textHash(md: string): string {
  return createHash("sha256").update(parseFrontmatter(md).body.trim()).digest("hex").slice(0, 32);
}

export interface Index {
  /** The text the facts were read from. */
  hash: string;
  at: string;
  /** Who filled them in: a model ("anthropic/claude-…"), or "agent/…" over MCP. */
  by: string;
  /** What was written for each fact (null: found nothing). */
  wrote: Record<string, string | string[] | null>;
}

export type State = "none" | "current" | "stale";
export const stateOf = (index: Index | null | undefined, md: string): State => (!index?.hash ? "none" : index.hash === textHash(md) ? "current" : "stale");

/** A chapter's text with the facts written in. A fact is written when the chapter has nothing
 *  for it, or still has exactly what was written last time; anything else is the person's own,
 *  and kept. Returns the text after, and what to remember as written. */
export function applyFacts(md: string, facts: Fact[], next: Record<string, string | string[] | null>, wrote: Index["wrote"] | undefined): { after: string; written: string[]; kept: string[]; wrote: Index["wrote"] } {
  const fm = parseFrontmatter(md).data;
  const have = (name: string) => Object.keys(fm).find((k) => k.toLowerCase() === name.toLowerCase());
  const changes: Record<string, unknown> = {};
  const written: string[] = [];
  const kept: string[] = [];
  const remember: Index["wrote"] = {};
  for (const f of facts) {
    const k = have(f.name);
    const cur = k ? fm[k] : undefined;
    const was = wrote && f.name in wrote ? wrote[f.name] : undefined;
    const mine = blank(cur) || (was !== undefined && sameValue(cur, was));
    if (!(f.name in next)) {
      if (mine && was !== undefined) remember[f.name] = was;
      continue;
    }
    if (!mine) {
      kept.push(f.name);
      continue;
    }
    const val = next[f.name]!;
    remember[f.name] = val;
    if (sameValue(cur, val)) continue;
    changes[k ?? f.name] = val;
    written.push(f.name);
  }
  return { after: Object.keys(changes).length ? withProperties(md, changes) : md, written, kept, wrote: remember };
}

// ── what the collection has ─────────────────────────────────────────────────────────────────

const isType = (name: string) => sql`lower(type_name) = ${name.toLowerCase()}`;
const notTypeNote = sql`path not ilike ${TYPES_FOLDER + "/%"}`;
const byName = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

async function chapterType(vaultId: number): Promise<TypeDef | undefined> {
  return (await listTypes(vaultId)).types.find((t) => t.name.toLowerCase() === CHAPTER.toLowerCase());
}

function aboutOf(content: string, fm: Record<string, unknown> | null): string {
  if (typeof fm?.description === "string" && fm.description.trim()) return plain(fm.description, 200);
  return plain(
    parseFrontmatter(content)
      .body.replace(/^#\s[^\n]*\n/, "")
      .replace(/^#+\s.*$/gm, "")
      .slice(0, 600),
    200,
  );
}

/** The notes each relation fact can point at, by the type's name in lower case. */
export async function candidatesFor(vaultId: number, facts: Fact[]): Promise<Record<string, Candidate[]>> {
  const out: Record<string, Candidate[]> = {};
  for (const type of new Set(facts.filter((f) => f.kind === "relation" && f.type).map((f) => f.type!.toLowerCase()))) {
    const rows = await sql`select id, title, content, frontmatter from notes where vault_id = ${vaultId} and ${isType(type)} and ${notTypeNote} order by lower(title) limit ${MAX_CANDIDATES}`;
    out[type] = rows.map((r) => ({
      id: Number(r.id),
      title: String(r.title),
      aliases: (Array.isArray(r.frontmatter?.aliases) ? r.frontmatter.aliases : []).map(String),
      about: aboutOf(String(r.content), r.frontmatter ?? null),
    }));
  }
  return out;
}

export interface ChapterRow {
  id: number;
  path: string;
  title: string;
  /** The book it's in: its top folder, when the collection holds more than one. */
  book: string;
  words: number;
  state: State;
  /** Each fact's value now. */
  facts: Record<string, string | string[] | null>;
  /** The facts that are still as they were filled in (the rest are the person's, or empty). */
  filled: string[];
  at: string | null;
  by: string | null;
}

const bookOf = (path: string) => (path.includes("/") ? path.split("/")[0]! : "");

function rowOf(r: { id: unknown; path: unknown; title: unknown; content: unknown; frontmatter: unknown; book_index: unknown }, facts: Fact[]): ChapterRow {
  const content = String(r.content);
  const fm = (r.frontmatter ?? {}) as Record<string, unknown>;
  const index = (r.book_index ?? null) as Index | null;
  const value = (name: string) => {
    const k = Object.keys(fm).find((x) => x.toLowerCase() === name.toLowerCase());
    const v = k ? fm[k] : undefined;
    return blank(v) ? null : Array.isArray(v) ? v.map(String) : String(v);
  };
  const body = parseFrontmatter(content).body;
  return {
    id: Number(r.id),
    path: String(r.path),
    title: String(r.title),
    book: bookOf(String(r.path)),
    words: (body.match(/\S+/g) ?? []).length,
    state: stateOf(index, content),
    facts: Object.fromEntries(facts.map((f) => [f.name, value(f.name)])),
    filled: facts.filter((f) => index?.wrote && f.name in index.wrote && !blank(value(f.name)) && sameValue(value(f.name), index.wrote[f.name])).map((f) => f.name),
    at: index?.at ?? null,
    by: index?.by ?? null,
  };
}

/** The book's chapters in order, with their facts and whether each is up to date; the notes
 *  each fact can point at; and the names chapters use that have no note yet. */
export async function chapters(vaultId: number) {
  const [b, def] = await Promise.all([book.get(vaultId), chapterType(vaultId)]);
  const facts = factsOf(def);
  const [rows, candidates] = await Promise.all([
    sql`select id, path, title, content, frontmatter, book_index from notes where vault_id = ${vaultId} and ${isType(CHAPTER)} and ${notTypeNote} and lower(path) like '%.md'`,
    candidatesFor(vaultId, facts),
  ]);
  const list = rows.map((r) => rowOf(r as never, facts)).sort((x, y) => byName.compare(x.path, y.path));
  // Names in a relation fact that no note of its type answers to.
  const missing = new Map<string, { type: string; name: string; chapters: number }>();
  for (const f of facts.filter((x) => x.kind === "relation" && x.type)) {
    const known = new Set((candidates[f.type!.toLowerCase()] ?? []).flatMap((c) => [c.title, ...c.aliases]).map((n) => normaliseTarget(n)));
    for (const c of list) {
      for (const t of new Set(linkTargets(c.facts[f.name]).map((x) => x.split("/").pop()!.trim()))) {
        if (known.has(normaliseTarget(t))) continue;
        const key = `${f.type!.toLowerCase()}\u0000${t.toLowerCase()}`;
        const m = missing.get(key) ?? { type: f.type!, name: t, chapters: 0 };
        m.chapters++;
        missing.set(key, m);
      }
    }
  }
  return {
    book: b,
    hasType: !!def,
    facts,
    chapters: list,
    tracked: Object.fromEntries(Object.entries(candidates).map(([type, cs]) => [type, cs.map((c) => ({ id: c.id, title: c.title, about: c.about }))])),
    missing: [...missing.values()].sort((x, y) => y.chapters - x.chapters || byName.compare(x.name, y.name)),
  };
}

async function chapterNote(vaultId: number, noteId: number) {
  await flushNote(noteId);
  const n = await notes.getNote(vaultId, noteId);
  if (isCanvasPath(n.path) || String(n.type ?? "").toLowerCase() !== CHAPTER.toLowerCase()) throw new HttpError(400, `“${n.title}” isn't a ${CHAPTER}: give it that type first`);
  const [row] = await sql`select book_index from notes where id = ${noteId}`;
  return { n, index: (row?.book_index ?? null) as Index | null };
}

// ── filling them in ─────────────────────────────────────────────────────────────────────────

/** Write facts to a chapter and remember what was written. `hash` is the text they were read from. */
async function save(vaultId: number, noteId: number, userId: number, facts: Fact[], next: Record<string, string | string[] | null>, index: Index | null, by: string, hash: string, reason: string) {
  let result: ReturnType<typeof applyFacts> | null = null;
  await notes.overwriteContent(
    noteId,
    (cur) => {
      result = applyFacts(cur, facts, next, index?.wrote);
      return result.after;
    },
    userId,
    reason,
  );
  const r = result as ReturnType<typeof applyFacts> | null;
  if (!r) throw new HttpError(500, "The chapter couldn't be read");
  const kept: Index = { hash, at: instantNow(), by, wrote: r.wrote };
  await sql`update notes set book_index = ${sql.json(kept as never)} where id = ${noteId} and vault_id = ${vaultId}`;
  return { written: r.written, kept: r.kept, state: "current" as State, at: kept.at, by };
}

/** What an agent's facts for a chapter would write (`set_chapter_facts`, its preview and its run). */
export async function planFacts(vaultId: number, noteId: number, offered: Record<string, unknown>) {
  const { n, index } = await chapterNote(vaultId, noteId);
  const facts = factsOf(await chapterType(vaultId));
  const unknown = Object.keys(offered).filter((k) => !facts.some((f) => f.name.toLowerCase() === k.toLowerCase()));
  if (unknown.length) throw new HttpError(400, `Not facts a chapter records here: ${unknown.join(", ")}. They are: ${facts.map((f) => f.name).join(", ")}`);
  const next = cleanFacts(offered, facts, await candidatesFor(vaultId, facts));
  return { n, index, facts, next, ...applyFacts(n.content, facts, next, index?.wrote) };
}

export async function setFacts(vaultId: number, noteId: number, userId: number, offered: Record<string, unknown>, by: string, reason = "mcp") {
  const p = await planFacts(vaultId, noteId, offered);
  return { path: p.n.path, title: p.n.title, ...(await save(vaultId, noteId, userId, p.facts, p.next, p.index, by, textHash(p.n.content), reason)) };
}

// ── names with no note yet ──────────────────────────────────────────────────────────────────

export const MissingInput = z.object({ type: z.string().min(1).max(80), names: z.array(z.string().min(1).max(MAX_NAME)).min(1).max(100) });

/** Make a note of a type for each name chapters use that has none: in the folder the type's
 *  notes are mostly in, else the pack's folder for it, else one named after the type. */
export async function makeMissing(vaultId: number, userId: number, type: string, names: string[]): Promise<{ made: { id: number; path: string }[] }> {
  const def = (await listTypes(vaultId)).types.find((t) => t.name.toLowerCase() === type.trim().toLowerCase());
  if (!def) throw new HttpError(400, `This collection has no type called “${type}”`);
  const rows = await sql`select path from notes where vault_id = ${vaultId} and ${isType(def.name)} and ${notTypeNote}`;
  const count = new Map<string, number>();
  for (const r of rows) {
    const f = String(r.path).includes("/") ? String(r.path).slice(0, String(r.path).lastIndexOf("/")) : "";
    count.set(f, (count.get(f) ?? 0) + 1);
  }
  const b = await book.get(vaultId);
  const pack = b ? PACKS[b.genre] : null;
  const packFolder = pack ? [pack.cast, pack.threads].find((t) => t.type.toLowerCase() === def.name.toLowerCase())?.folder : undefined;
  const folder = [...count.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? packFolder ?? `${def.name}s`;
  const template = parseFrontmatter((await notes.getNote(vaultId, def.noteId)).content).body;
  const made: { id: number; path: string }[] = [];
  for (const raw of [...new Set(names.map(cleanName).filter(Boolean))]) {
    if (await notes.resolveLink(vaultId, raw)) continue;
    const path = normalisePath(`${folder ? `${folder}/` : ""}${raw.replace(/[\\/:*?"<>]/g, " ").replace(/\s+/g, " ").trim()}`);
    if (await notes.findByPath(vaultId, path)) continue;
    const n = await notes.createNote(vaultId, userId, path, await notes.withNewId(vaultId, path, newTypedNote(def, template.replace(/\{\{title\}\}/g, raw))));
    made.push({ id: n.id, path: n.path });
  }
  return { made };
}

/** The pack's folder isn't a place for chapters or tracked things. */
export const isPackNote = (path: string) => path.toLowerCase().startsWith(`${BOOK_FOLDER.toLowerCase()}/`);

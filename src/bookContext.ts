// The book in an agent's context (F45 step 3, docs/design/F45.md): `book_context`. It gives the
// book in outline: the things it tracks (characters, places, threads; concepts, arguments) with
// a line each, and every chapter in order with the facts it records (src/bookFacts.ts). That is
// enough for most questions about structure. Named a chapter, it adds that chapter and the ones
// just before it, whole, and the author's rules for the book (the collection's instructions).

import * as assistantSetup from "./assistantSetup";
import { HttpError } from "./auth";
import { CHAPTER } from "./bookPacks";
import * as bookFacts from "./bookFacts";
import { flushNote } from "./collab";
import { sql } from "./db";
import { parseFrontmatter } from "./markdown";
import * as notes from "./notes";

/** How much of the outline goes into every conversation: about 20,000 tokens at most. */
const OUTLINE_CHARS = 80_000;
const TRACKED_CHARS = 20_000;
/** The most of one chapter's text book_context gives: about 25,000 tokens. */
export const CHAPTER_CHARS = 100_000;
const RULES_CHARS = 20_000;

const said = (v: string | string[] | null | undefined) =>
  (Array.isArray(v) ? v : v ? [v] : [])
    .map((x) => x.replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g, (_m, t: string, alias?: string) => alias || t.split("/").pop()!))
    .join(", ");
const oneLine = (s: string, max: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

type Outline = Awaited<ReturnType<typeof bookFacts.chapters>>;

/** A chapter as one line of the outline: its number, title, summary and other facts. */
function chapterLine(c: Outline["chapters"][number], n: number, facts: Outline["facts"], summary: number): string {
  const others = facts.filter((f) => f.name !== "description" && c.facts[f.name]).map((f) => `${f.name}: ${oneLine(said(c.facts[f.name]), 200)}`);
  const about = c.facts.description ? oneLine(said(c.facts.description), summary) : "";
  const flag = c.state === "none" && !about ? " (facts not filled in)" : c.state === "stale" ? " (text changed since its facts were filled in)" : "";
  return `${n}. ${c.title}${flag}${about ? `: ${about}` : ""}${others.length ? ` [${others.join("; ")}]` : ""}`;
}

/** The outline as text: the tracked things, then the chapters, book by book. */
function outlineText(o: Outline): string {
  const lines: string[] = [];
  let room = TRACKED_CHARS;
  for (const [type, list] of Object.entries(o.tracked)) {
    if (!list.length) continue;
    const name = o.facts.find((f) => f.type?.toLowerCase() === type)?.type ?? type;
    lines.push(`${name}s:`);
    let left = 0;
    for (const t of list) {
      const line = `- ${t.title}${t.about ? `: ${oneLine(t.about, 160)}` : ""}`;
      if (room - line.length < 0) left++;
      else (lines.push(line), (room -= line.length));
    }
    if (left) lines.push(`- …and ${left} more (list_notes shows them)`);
    lines.push("");
  }
  // Summaries in full when they fit; shortened when the book is long.
  const full = o.chapters.reduce((n, c, i) => n + chapterLine(c, i + 1, o.facts, 600).length, 0);
  const summary = full <= OUTLINE_CHARS ? 600 : 160;
  let book: string | null = null;
  let used = 0;
  let n = 0;
  for (const c of o.chapters) {
    n++;
    if (c.book !== book && (c.book || book !== null)) lines.push(c.book ? `${c.book}:` : "Not in a folder:");
    book = c.book;
    const line = chapterLine(c, n, o.facts, summary);
    if (used + line.length > OUTLINE_CHARS) {
      lines.push(`…and ${o.chapters.length - n + 1} more chapters (book_chapters lists them all)`);
      break;
    }
    used += line.length;
    lines.push(line);
  }
  return lines.join("\n").trimEnd();
}

const textOf = (content: string) => {
  const body = parseFrontmatter(content).body.trim();
  return body.length > CHAPTER_CHARS ? `${body.slice(0, CHAPTER_CHARS)}\n…(cut off: read_note for the rest)` : body;
};

/** What `book_context` returns: the outline, and around one chapter, the full text. */
export async function contextFor(vaultId: number, noteId: number | null, before = 1) {
  const o = await bookFacts.chapters(vaultId);
  if (!o.hasType) throw new HttpError(400, "This collection has no Chapter type, so it has no chapters. Its owner sets it up as a book in Settings → This collection → Book.");
  const at = noteId === null ? -1 : o.chapters.findIndex((c) => c.id === noteId);
  if (noteId !== null && at === -1) throw new HttpError(400, `That note isn't a ${CHAPTER} of this book. book_chapters lists the chapters.`);
  const whole = async (c: Outline["chapters"][number]) => {
    await flushNote(c.id);
    const [n] = await sql`select content from notes where id = ${c.id}`;
    return { path: c.path, title: c.title, text: textOf(String(n?.content ?? "")) };
  };
  const setup = await assistantSetup.get(vaultId);
  const hit = setup.instructions ? await notes.findByPath(vaultId, setup.instructions) : undefined;
  const rules = hit ? parseFrontmatter((await notes.getNote(vaultId, hit.id)).content).body.trim().slice(0, RULES_CHARS) || undefined : undefined;
  const earlier = at > 0 ? o.chapters.slice(Math.max(0, at - Math.max(0, Math.min(3, before))), at) : [];
  return {
    genre: o.book?.genre ?? null,
    ...(rules ? { rules_from_the_author: rules } : {}),
    outline: outlineText(o),
    ...(at >= 0
      ? {
          chapter: { number: at + 1, of: o.chapters.length, ...(await whole(o.chapters[at]!)) },
          before_it: await Promise.all(earlier.map(whole)),
          ...(o.chapters[at + 1] ? { after_it: { title: o.chapters[at + 1]!.title, description: said(o.chapters[at + 1]!.facts.description) || null } } : {}),
        }
      : {}),
  };
}

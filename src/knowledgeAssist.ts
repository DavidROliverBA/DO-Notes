// Relationships and verification, as agents write them (F44 step 3). An agent that has read a
// note adds a relationship with `add_relationship` or marks the note as verified with
// `mark_verified` (src/tools.ts); this file is the parts those share with the app's own buttons:
// how a link points at a note, where a relationship is written, and what "verified" records.
// Nothing here asks a model.

import { kebabId } from "./aixfId";
import { HttpError } from "./auth";
import { isCanvasPath } from "./canvas";
import { flushNote } from "./collab";
import { sql } from "./db";
import { findInlineKinds, setLinkKind } from "./inlineKinds";
import { normaliseTarget, parseFrontmatter } from "./markdown";
import * as notes from "./notes";
import { withProperties } from "./props";
import { contentHash, instantMs, instantNow, type Trust, trustOf, verifications, withoutLastVerified, withVerified } from "./trust";
import { linkTargets } from "./types";

/** One plain line: no line breaks, links, HTML or DO Notes syntax. */
export const plain = (s: unknown, max: number) =>
  String(s ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/!?\[\[([^\]]*)\]\]/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(^|[\s(,;])#(?=[\p{L}\p{N}_\-/])/gu, "$1")
    .replace(/%%|==|::/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);


const blank = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

async function liveNote(vaultId: number, noteId: number) {
  await flushNote(noteId);
  const n = await notes.getNote(vaultId, noteId);
  if (isCanvasPath(n.path)) throw new HttpError(400, "A board has no knowledge fields");
  return n;
}


/** How a link in a note's text points at another note, and the link to write for it. */
export async function linkTo(vaultId: number, other: notes.Note): Promise<{ points: (target: string) => boolean; link: string }> {
  const path = other.path.replace(/\.md$/i, "").toLowerCase();
  const names = new Set([other.title.toLowerCase(), path, ...((other.frontmatter?.aliases instanceof Array ? other.frontmatter.aliases : []) as unknown[]).map((a) => String(a).toLowerCase())]);
  if (typeof other.frontmatter?.id === "string") names.add(other.frontmatter.id.toLowerCase());
  const points = (t: string) => {
    const x = normaliseTarget(t);
    return names.has(x) || path.endsWith(`/${x}`);
  };
  const [dup] = await sql`select count(*)::int as same from notes where vault_id = ${vaultId} and lower(title) = lower(${other.title})`;
  return { points, link: `[[${Number(dup?.same) > 1 ? other.path.replace(/\.md$/i, "") : other.title}]]` };
}


/** Add a relationship to a note (the agents' tool): on the link in its text when it has a plain
 *  link to the other note and `inText` isn't false, else as a property. Pure: the text after, or
 *  null when the note says it already. */
export function withRelationship(md: string, key: string, link: string, points: (t: string) => boolean, inText: boolean | undefined): string | null {
  const fm = parseFrontmatter(md).data;
  const have = Object.keys(fm).find((k) => kebabId(k) === kebabId(key));
  if (have && linkTargets(fm[have]).some(points)) return null;
  if (findInlineKinds(md).some((k) => kebabId(k.key) === kebabId(key) && k.links.some((l) => points(l.target)))) return null;
  if (inText !== false) {
    const next = setLinkKind(md, points, null, key, inText ? link : undefined);
    if (next !== null) return next;
  }
  const cur = have ? fm[have] : undefined;
  const list = (Array.isArray(cur) ? cur : blank(cur) ? [] : [cur]).map(String);
  return withProperties(md, { [have ?? key]: list.length ? [...list, link] : link });
}

// ── verified ────────────────────────────────────────────────────────────────────────────────

/** Mark a note as verified, by a person or a model, and remember what it said. */
export async function markVerified(vaultId: number, noteId: number, userId: number, by: string, reason = "edit"): Promise<{ by: string; at: string; trust: Trust }> {
  await liveNote(vaultId, noteId);
  const at = instantNow();
  await notes.overwriteContent(noteId, (cur) => withVerified(cur, by, at), userId, reason);
  return { by, at, trust: await rememberVerified(vaultId, noteId) };
}

/** Keep the hash of what the note says now, as what was verified, and since when it has said it:
 *  unchanged since the last mark, the earlier marks stay current; changed, only this one is
 *  (OKF v0.3 §5.3). */
export async function rememberVerified(vaultId: number, noteId: number): Promise<Trust> {
  await flushNote(noteId);
  const n = await notes.getNote(vaultId, noteId);
  const hash = contentHash(n.content);
  const [old] = await sql<{ verified_hash: string | null; verified_since: Date | null }[]>`
    select verified_hash, verified_since from notes where id = ${noteId}`;
  const latest = instantMs(verifications(parseFrontmatter(n.content).data).at(-1)?.at);
  const since = old?.verified_hash === hash && old.verified_since ? old.verified_since : new Date(latest ?? Date.now());
  await sql`update notes set verified_hash = ${hash}, verified_since = ${since} where id = ${noteId}`;
  return trustOf(n.content, hash, since);
}

/** Take the latest verification back (Undo). What was verified before it is no longer known. */
export async function unmarkVerified(vaultId: number, noteId: number, userId: number): Promise<{ trust: Trust }> {
  await liveNote(vaultId, noteId);
  await notes.overwriteContent(noteId, withoutLastVerified, userId);
  await flushNote(noteId);
  await sql`update notes set verified_hash = null, verified_since = null where id = ${noteId}`;
  return { trust: (await notes.getNote(vaultId, noteId)).trust };
}

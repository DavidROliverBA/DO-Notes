// Share one note by link (F38): a read-only, unlisted page of one note at /s/<slug>/, without
// publishing a site. Like a published site (F18, src/publish.ts) it's a snapshot: the page and the
// files it shows are copied when it's shared and when it's updated, so later edits stay private
// until then; it runs no script; a link to any other note shows as plain words. Stopping sharing
// keeps the snapshot, so Undo puts the same page back. One link per note; owners and editors make it.

import { randomBytes } from "node:crypto";
import { HttpError, type User } from "./auth";
import { sql } from "./db";
import { parseFrontmatter } from "./markdown";
import { type MediumPicture, mediumWarnings, PICTURE, pictureWidth } from "./medium";
import { origin } from "./oauth";
import { encodeSitePath, renderSingle, SHARE_PAGE_HEADERS, sharedPage, siteStylesheet, stripHidden } from "./publish";
import { assertRoom } from "./storage";

const slugOf = () => randomBytes(12).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 16).padEnd(16, "0");

export interface ShareState {
  shared: boolean;
  live: boolean;
  url: string | null;
  updatedAt: string | null;
  /** The note has changed since the page was made. */
  stale: boolean;
  /** The page is drawn for Medium's importer (Publish to Medium). */
  medium: boolean;
  /** The page's own address (`url` redirects to it): what Medium imports and links back to. */
  pageUrl: string | null;
}

export async function shareState(vaultId: number, noteId: number): Promise<ShareState> {
  const [s] = await sql`select s.slug, s.page, s.live, s.medium, s.updated_at, s.source_md5, md5(n.content) as now from shared_notes s join notes n on n.id = s.note_id where s.note_id = ${noteId} and s.vault_id = ${vaultId}`;
  if (!s) return { shared: false, live: false, url: null, updatedAt: null, stale: false, medium: false, pageUrl: null };
  return { shared: true, live: s.live, url: `/s/${s.slug}/`, updatedAt: new Date(s.updated_at).toISOString(), stale: s.source_md5 !== s.now, medium: s.medium, pageUrl: `/s/${s.slug}/${encodeSitePath(s.page)}` };
}

/** Make the page, or update it to the note as it is now. `medium` draws it for Medium's importer
 *  (Publish to Medium); left out, the page keeps the form it had. */
export async function shareNote(vaultId: number, noteId: number, user: User, tz?: string, medium?: boolean): Promise<ShareState> {
  if (medium === undefined) medium = !!(await sql`select medium from shared_notes where note_id = ${noteId} and vault_id = ${vaultId}`)[0]?.medium;
  const r = await renderSingle(vaultId, noteId, tz, { medium });
  const [{ bytes }] = (await sql`select coalesce(sum(size), 0)::float8 as bytes from attachments where vault_id = ${vaultId} and path = any(${r.files})`) as unknown as [{ bytes: number }];
  await assertRoom(bytes + r.html.length);
  await sql.begin(async (tx) => {
    const [s] = await tx`
      insert into shared_notes (vault_id, note_id, slug, page, title, html, source_md5, medium, meta, created_by)
      values (${vaultId}, ${noteId}, ${slugOf()}, ${r.page}, ${r.title}, ${r.html}, ${r.md5}, ${medium}, ${tx.json(r.meta as any)}, ${user.id})
      on conflict (note_id) do update set page = excluded.page, title = excluded.title, html = excluded.html, source_md5 = excluded.source_md5, medium = excluded.medium, meta = excluded.meta, live = true, updated_at = now()
      returning id`;
    await tx`delete from shared_note_files where share_id = ${s!.id}`;
    await tx`insert into shared_note_files (share_id, path, mime, data)
             select ${s!.id}, path, mime, data from attachments where vault_id = ${vaultId} and path = any(${r.files})`;
  });
  return shareState(vaultId, noteId);
}

/** Before Publish to Medium: what Medium would lose from the note, the Medium address it was
 *  published at (`medium_url`), and its share page. Pictures' widths are read from their headers. */
export async function mediumCheck(vaultId: number, noteId: number): Promise<{ warnings: string[]; mediumUrl: string | null; share: ShareState }> {
  const [n] = await sql`select content from notes where id = ${noteId} and vault_id = ${vaultId}`;
  if (!n) throw new HttpError(404, "Note not found");
  const { data, body } = parseFrontmatter(n.content);
  // The pictures the page would show (its cover included), as it would be drawn.
  const r = await renderSingle(vaultId, noteId, undefined, { medium: true });
  const files = r.files.filter((f) => PICTURE.test(f));
  const rows = files.length ? await sql<{ path: string; size: number; head: Uint8Array }[]>`select path, size::float8 as size, substring(data from 1 for 262144) as head from attachments where vault_id = ${vaultId} and path = any(${files})` : [];
  const pictures: MediumPicture[] = rows.map((f) => ({ path: f.path, bytes: f.size, width: pictureWidth(new Uint8Array(f.head)) }));
  for (const m of r.html.matchAll(/<img [^>]*?src="(https?:[^"]+)"/g)) pictures.push({ path: m[1]!.replace(/&amp;/g, "&"), bytes: null, width: null });
  const url = typeof data.medium_url === "string" && data.medium_url.trim() ? data.medium_url.trim() : null;
  return { warnings: mediumWarnings(stripHidden(body), pictures), mediumUrl: url, share: await shareState(vaultId, noteId) };
}

/** Stop sharing (the page goes at once), or put it back (Undo). */
export async function setShareLive(vaultId: number, noteId: number, live: boolean): Promise<ShareState> {
  const r = await sql`update shared_notes set live = ${live} where note_id = ${noteId} and vault_id = ${vaultId} returning 1`;
  if (!r.length) throw new HttpError(404, "This note isn't shared");
  return shareState(vaultId, noteId);
}

const notFound = () => new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "X-Robots-Tag": "noindex" } });

/** GET /s/<slug>/…: the page, its stylesheet, and the files it shows. */
export async function serveShared(req: Request): Promise<Response> {
  if (req.method !== "GET" && req.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  const m = /^\/s\/([a-z0-9]{16})(\/.*)?$/.exec(new URL(req.url).pathname);
  if (!m) return notFound();
  const [s] = await sql`select id, page, title, html, medium, meta, updated_at from shared_notes where slug = ${m[1]!} and live`;
  if (!s) return notFound();
  const base = `/s/${m[1]}/`;
  if (m[2] === undefined || m[2] === "/") return new Response(null, { status: 302, headers: { Location: base + encodeSitePath(s.page), "Cache-Control": "no-cache" } });
  let path: string;
  try {
    path = decodeURIComponent(m[2].slice(1));
  } catch {
    return notFound();
  }
  if (path === "_share/style.css") return new Response(await siteStylesheet(), { headers: { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" } });
  if (path === s.page) return new Response(sharedPage(s.page, s.title, s.html, new Date(s.updated_at), { base: origin(req) + base, meta: s.meta ?? {}, medium: s.medium }), { headers: SHARE_PAGE_HEADERS });
  const [f] = await sql`select mime, data from shared_note_files where share_id = ${s.id} and path = ${path}`;
  if (f)
    return new Response(new Uint8Array(f.data), {
      headers: { "Content-Type": f.mime, "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex", "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox" },
    });
  return notFound();
}

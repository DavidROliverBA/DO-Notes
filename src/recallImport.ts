// Bring cards in from Recall (read-later, after Recall): each card the person saved there becomes a
// Weblink note in the collection they choose, like a page saved here: the source's address, the
// day it was saved, Recall's tags as tags, the person's notes and Recall's summaries under
// `## Notes`, and the saved article or transcript under `## Article`. It reads through their own
// Recall connection (Settings → Connections, read-only sign-in), with Recall's read tools
// (filter_by_metadata to list, fetch to read): an import is the person's own request, not the
// assistant's, so it doesn't use the assistant's tool choices.
//
// It runs in the background, one card at a time, and can be stopped by a restart at any point:
// a card already brought in (its `recall_id`) or a page already saved (its `url`) is left alone,
// so running it again carries on where it stopped and later picks up new cards.

import { articleSection, tidyMarkdown } from "./article";
import { HttpError, type User } from "./auth";
import { clientFor, type ConnectionRow, wrap } from "./connections";
import { sql } from "./db";
import { countWords, normalisePath, readingMinutes } from "./markdown";
import * as notes from "./notes";
import { settings } from "./settings";
import { requireRole } from "./vaults";
import { ensureWeblinkType } from "./weblinks";

/** Pages of a long card read (Recall gives about 40,000 characters a page). */
const MAX_PAGES = 15;
const MAX_LIST_PAGES = 40;

export interface CardListing {
  id: string;
  title: string;
  created_at: string;
  source_url?: string | null;
}

export interface FetchedCard {
  id: string;
  title: string;
  url?: string;
  text: string;
  metadata?: { source_url?: string | null; created_at?: string; tags?: { name?: string; path?: string }[] };
}

const yaml = (s: string) => JSON.stringify(s);
const day = (iso: string | undefined) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : new Intl.DateTimeFormat("en-CA", { timeZone: settings.timeZone }).format(new Date()));
const fileTitle = (s: string) => s.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100) || "Recall card";
const safeUrl = (u: string) => u.replace(/[()\s]/g, (c) => (c === "(" ? "%28" : c === ")" ? "%29" : "%20"));

/** A Recall tag path ("Technology / AI / Impact on Society") as a tag: technology/ai/impact-on-society. */
export function tagFor(t: { name?: string; path?: string }): string {
  return (t.path || t.name || "")
    .split("/")
    .map((p) =>
      p
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "-")
        .replace(/[^\p{L}\p{N}_-]/gu, "")
        .replace(/-{2,}/g, "-")
        .replace(/^-|-$/g, ""),
    )
    .filter(Boolean)
    .join("/")
    .slice(0, 80);
}

/** The card's text split into Recall's two parts: the person's notes and summaries, and the
 *  saved content. */
export function splitCard(text: string): { notes: string; content: string } {
  const t = text.replace(/\r\n?/g, "\n");
  const n = t.search(/(^|\n)## Notes[ \t]*\n/);
  const c = t.search(/(^|\n)## Content[ \t]*\n/);
  const after = (i: number) => t.slice(i).replace(/^\n?## [^\n]*\n/, "");
  if (c === -1) return { notes: n === -1 ? "" : after(n).trim(), content: n === -1 ? t.trim() : "" };
  return { notes: n === -1 || n > c ? "" : t.slice(n, c).replace(/^\n?## [^\n]*\n/, "").trim(), content: after(c).trim() };
}

/** The note for a card. Pure. */
export function cardNote(card: FetchedCard, listed: CardListing): { title: string; content: string } {
  const title = fileTitle(card.title || listed.title);
  const source = card.metadata?.source_url || listed.source_url || "";
  const recallUrl = card.url && /^https:\/\//.test(card.url) ? card.url : "";
  const url = source || recallUrl;
  let site = "Recall";
  try {
    if (source) site = new URL(source).hostname.replace(/^www\./, "");
  } catch {}
  const saved = day(card.metadata?.created_at || listed.created_at);
  const tags = [...new Set((card.metadata?.tags ?? []).map(tagFor).filter(Boolean))];
  const { notes: mine, content } = splitCard(card.text ?? "");
  const article = tidyMarkdown(content);
  const words = countWords(article);
  const content_ = [
    "---",
    "type: Weblink",
    ...(url ? [`url: ${yaml(url)}`] : []),
    `site: ${yaml(site)}`,
    `saved: ${saved}`,
    `recall_id: ${yaml(card.id || listed.id)}`,
    ...(tags.length ? [`tags: [${tags.map(yaml).join(", ")}]`] : []),
    ...(article ? [`words: ${words}`, `reading time: ${yaml(`${readingMinutes(words)} min`)}`] : []),
    "---",
    `# ${title}`,
    "",
    [url && source ? `[Open ${site}](${safeUrl(url)})` : "", recallUrl ? `[Open in Recall](${safeUrl(recallUrl)})` : ""].filter(Boolean).join(" · "),
    "",
    "## Notes",
    "",
    ...(mine ? [tidyMarkdown(mine), ""] : []),
    ...(article ? [articleSection({ byline: "", published: "", cut: content.length > article.length + 1000 }, article, url || recallUrl || "https://recall.it", saved)] : []),
  ].join("\n");
  return { title, content: content_.replace(/\n{3,}/g, "\n\n") };
}

// ── talking to Recall ───────────────────────────────────────────────────────────────────────

async function recallConnection(userId: number): Promise<ConnectionRow> {
  const [c] = await sql<ConnectionRow[]>`select * from connections where user_id = ${userId} and preset = 'recall' order by created_at limit 1`;
  if (!c) throw new HttpError(404, "Connect Recall first: Settings → Connections → Recall");
  if (c.status !== "ok") throw new HttpError(409, "Recall's tools changed and are waiting for you to review them: Settings → Connections → Recall");
  return c;
}

/** Every card saved since `since` (or all), oldest first. */
async function listCards(c: ConnectionRow, since: string | null): Promise<CardListing[]> {
  const client = await clientFor(c);
  const out: CardListing[] = [];
  let cursor: string | null = null;
  try {
    for (let page = 0; page < MAX_LIST_PAGES; page++) {
      const r = (await client.call("filter_by_metadata", { date_field: "created_at", sort_order: "asc", limit: 500, ...(since ? { date_from: since } : {}), ...(cursor ? { cursor } : {}) })) as any;
      for (const x of Array.isArray(r?.results) ? r.results : []) if (typeof x?.id === "string") out.push({ id: x.id, title: String(x.title ?? ""), created_at: String(x.created_at ?? ""), source_url: x.source_url ?? null });
      cursor = r?.has_more && typeof r?.next_cursor === "string" ? r.next_cursor : null;
      if (!cursor) break;
    }
  } catch (e) {
    throw wrap(c, e);
  }
  return out;
}

async function fetchCard(c: ConnectionRow, id: string): Promise<FetchedCard> {
  const client = await clientFor(c);
  let first: FetchedCard | null = null;
  let text = "";
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const r = (await client.call("fetch", { id, part: "all", ...(cursor ? { cursor } : {}) })) as any;
    if (!first) first = { id: String(r?.id ?? id), title: String(r?.title ?? ""), url: typeof r?.url === "string" ? r.url : undefined, text: "", metadata: r?.metadata };
    text += typeof r?.text === "string" ? r.text : "";
    cursor = r?.has_more && typeof r?.next_cursor === "string" ? r.next_cursor : null;
    if (!cursor) break;
  }
  return { ...first!, text };
}

/** Which of these cards are already in the collection: brought in before, or the same page saved. */
async function alreadyHere(vaultId: number, cards: CardListing[]): Promise<Set<string>> {
  const ids = cards.map((c) => c.id);
  const urls = cards.map((c) => c.source_url).filter((u): u is string => !!u);
  const rows = await sql`select frontmatter->>'recall_id' as rid, frontmatter->>'url' as url from notes where vault_id = ${vaultId} and (frontmatter->>'recall_id' = any(${ids}) or (lower(type_name) = 'weblink' and frontmatter->>'url' = any(${urls})))`;
  const rids = new Set(rows.map((r) => r.rid).filter(Boolean));
  const seenUrls = new Set(rows.map((r) => r.url).filter(Boolean));
  return new Set(cards.filter((c) => rids.has(c.id) || (c.source_url && seenUrls.has(c.source_url))).map((c) => c.id));
}

// ── the import ──────────────────────────────────────────────────────────────────────────────

export interface ImportStatus {
  vaultId: number | null;
  running: boolean;
  /** Cards to bring in this time, brought in, left out (already here), and that failed. */
  total: number;
  imported: number;
  skipped: number;
  failed: number;
  error: string | null;
  finishedAt: string | null;
}

const jobs = new Map<number, ImportStatus>();
const idle = (): ImportStatus => ({ vaultId: null, running: false, total: 0, imported: 0, skipped: 0, failed: 0, error: null, finishedAt: null });

export function importStatus(userId: number): ImportStatus {
  return { ...(jobs.get(userId) ?? idle()) };
}

/** What an import would do: how many cards are new to the collection, and how many are here. */
export async function planImport(user: User, vaultId: number, since: string | null): Promise<{ cards: number; already: number; oldest: string | null; newest: string | null }> {
  await requireRole(vaultId, user, "editor");
  const c = await recallConnection(user.id);
  const cards = await listCards(c, since);
  const here = await alreadyHere(vaultId, cards);
  const todo = cards.filter((x) => !here.has(x.id));
  return { cards: todo.length, already: here.size, oldest: todo[0]?.created_at.slice(0, 10) ?? null, newest: todo.at(-1)?.created_at.slice(0, 10) ?? null };
}

/** Start bringing cards in, in the background; one import per person at a time. */
export async function startImport(user: User, vaultId: number, since: string | null, folder = "Weblinks"): Promise<ImportStatus> {
  await requireRole(vaultId, user, "editor");
  if (jobs.get(user.id)?.running) throw new HttpError(409, "An import from Recall is already running");
  const c = await recallConnection(user.id);
  const status: ImportStatus = { ...idle(), vaultId, running: true };
  jobs.set(user.id, status);
  const job = (async () => {
    try {
      const cards = await listCards(c, since);
      const here = await alreadyHere(vaultId, cards);
      status.skipped = here.size;
      const todo = cards.filter((x) => !here.has(x.id));
      status.total = todo.length;
      if (todo.length) await ensureWeblinkType(vaultId, user.id);
      for (const listed of todo) {
        try {
          // Checked again: a page saved meanwhile, or a second run, isn't brought in twice.
          if ((await alreadyHere(vaultId, [listed])).size) {
            status.skipped++;
            continue;
          }
          const card = await fetchCard(c, listed.id);
          const { title, content } = cardNote(card, listed);
          const path = await notes.freeNotePath(vaultId, normalisePath(`${folder}/${title}`));
          await notes.createNote(vaultId, user.id, path, await notes.withNewId(vaultId, path, content));
          status.imported++;
        } catch (e) {
          // A full disk or a lost sign-in stops it; anything else skips the one card.
          if (e instanceof HttpError && (e.status === 507 || e.status === 409 || e.status === 401)) throw e;
          status.failed++;
          console.warn(`Recall card ${listed.id} not brought in: ${e instanceof Error ? e.message : e}`);
        }
      }
    } catch (e) {
      status.error = e instanceof Error ? e.message : String(e);
    } finally {
      status.running = false;
      status.finishedAt = new Date().toISOString();
    }
  })();
  running.add(job);
  void job.finally(() => running.delete(job));
  return { ...status };
}

/** Imports still running (tests wait on them). */
export const running = new Set<Promise<void>>();

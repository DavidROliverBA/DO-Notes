// Folders to hub notes (F42 step 2): a collection placed by its relationships instead of folders.
// Each folder becomes a hub note (`Kitchen/` → the note *Kitchen*, which is the folder's own
// `Kitchen/Kitchen.md` or `index.md` when it has one), every note in it gets `part-of:
// [[Kitchen]]`, and a folder inside another is a hub part of the outer one. Paths go flat, so a
// title must be unique: two notes called Overview become *Overview (Kitchen)* and *Overview
// (Garden)*, and links to them are fixed (renameNote rewrites them). The app's own places stay as
// folders: Types, the daily notes, the Inbox, Templates and attachments; boards (.canvas) stay
// where they are until F42 step 7 turns them into boxes. A collection that mirrors real files (a
// GitHub repo, a folder on the Mac) keeps every file where it is: hubs are added inside their
// folders and only part-of changes.
//
// Before anything changes, a restore point keeps every note's path and text and the stored
// folders; Undo (for 30 days) puts back what it changed, and for a note edited since, keeps the
// edits and takes back only the part-of and renamed links.

import { HttpError } from "./auth";
import { sql } from "./db";
import { emit } from "./events";
import { parseFrontmatter, rewriteWikiLinks, titleFromPath } from "./markdown";
import * as notes from "./notes";
import { withProperties } from "./props";
import { linkTargets } from "./types";

/** Top-level folders the app needs, kept as places (they show as the explorer's lenses). */
export const KEPT_FOLDERS = ["types", "daily", "inbox", "templates", "attachments"];
export const UNDO_DAYS = 30;

export interface PlanNote {
  id: number;
  path: string;
}

export interface Hub {
  folder: string;
  title: string;
  /** Where the hub note ends up. */
  path: string;
  /** The folder's own note, when it had one (`Kitchen/Kitchen.md`, `Kitchen/index.md`). */
  noteId: number | null;
  /** The hub it's part of (its folder's folder), as a link target. */
  partOf: string | null;
  /** How part-of links name it: its title, or (when files stay where they are) its path. */
  link: string;
}

export interface Move {
  id: number;
  from: string;
  to: string;
  /** The hub it goes under, as a link target. */
  partOf: string;
}

export interface HubPlan {
  hubs: Hub[];
  moves: Move[];
  /** Notes whose title changes so it's unique without folders. */
  renamed: { from: string; to: string }[];
  /** Folders left as they are: the app's own places, and boards'. */
  kept: string[];
  /** Whether paths go flat (false for a collection that mirrors real files). */
  flatten: boolean;
}

const folderOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
const lastPart = (folder: string) => folder.slice(folder.lastIndexOf("/") + 1);
const isKept = (folder: string) => KEPT_FOLDERS.includes(folder.split("/")[0]!.toLowerCase()) || folder.split("/").some((p) => p.startsWith("."));
const isMd = (path: string) => /\.md$/i.test(path);

/** What converting would do. Pure: the preview and the conversion use the same plan. */
export function planHubs(all: PlanNote[], storedFolders: string[], flatten: boolean): HubPlan {
  const kept = new Set<string>();
  const folders = new Set<string>();
  const addFolder = (f: string) => {
    for (let at = f; at; at = folderOf(at)) {
      if (isKept(at)) kept.add(at.split("/")[0]!);
      else folders.add(at);
    }
  };
  for (const n of all) {
    const f = folderOf(n.path);
    if (!f) continue;
    if (!isMd(n.path)) kept.add(f); // a board's folder stays, for the board
    addFolder(f);
  }
  storedFolders.forEach(addFolder);
  // A folder that holds only boards stays a folder (nothing in it could say it's part of a hub).
  const under = (f: string) => all.filter((n) => n.path.toLowerCase().startsWith(`${f.toLowerCase()}/`));
  const stored = new Set(storedFolders.map((f) => f.toLowerCase()));
  const onlyBoards = (f: string) => !stored.has(f.toLowerCase()) && under(f).length > 0 && under(f).every((n) => !isMd(n.path));
  const convert = [...folders].filter((f) => !isKept(f) && !onlyBoards(f)).sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));

  // Each folder's own note, if it has one.
  const own = new Map<string, PlanNote>();
  for (const f of convert) {
    const name = lastPart(f).toLowerCase();
    const inside = all.filter((n) => folderOf(n.path).toLowerCase() === f.toLowerCase() && isMd(n.path));
    const hit = inside.find((n) => titleFromPath(n.path).toLowerCase() === name) ?? inside.find((n) => titleFromPath(n.path).toLowerCase() === "index");
    if (hit) own.set(f, hit);
  }

  // Titles: what stays where it is keeps its title; every hub and moved note needs one that's
  // unique (case aside), tried as itself, then with its folder's name, then its whole folder
  // path, then a number.
  const taken = new Set<string>();
  const movingIds = new Set<number>();
  for (const n of all) if (convert.some((f) => folderOf(n.path).toLowerCase() === f.toLowerCase()) && isMd(n.path)) movingIds.add(n.id);
  if (flatten) for (const n of all) if (!movingIds.has(n.id) && isMd(n.path)) taken.add(titleFromPath(n.path).toLowerCase()); // a board's name is its file's, not a note's
  // A title two moving notes (or hubs) would share is made specific for all of them, not only
  // the second: Overview (Kitchen) and Overview (Garden).
  const wanted = new Map<string, number>();
  const want = (t: string) => wanted.set(t.toLowerCase(), (wanted.get(t.toLowerCase()) ?? 0) + 1);
  for (const f of convert) if (!own.has(f)) want(lastPart(f));
  for (const n of all) if (movingIds.has(n.id)) want([...own].find(([, o]) => o.id === n.id) ? lastPart(folderOf(n.path)) : titleFromPath(n.path));
  const claim = (wanted0: string, folder: string): string => {
    if (!flatten) return wanted0;
    const shared = (wanted.get(wanted0.toLowerCase()) ?? 0) > 1;
    const tries = [...(shared && folder ? [] : [wanted0]), folder ? `${wanted0} (${lastPart(folder)})` : wanted0, folder ? `${wanted0} (${folder.split("/").join(" ")})` : wanted0];
    for (const t of tries) if (!taken.has(t.toLowerCase())) return taken.add(t.toLowerCase()), t;
    for (let i = 2; ; i++) {
      const t = `${tries.at(-1)} ${i}`;
      if (!taken.has(t.toLowerCase())) return taken.add(t.toLowerCase()), t;
    }
  };

  // Hubs, outer folders first, so a hub knows its parent's final title.
  const hubLink = new Map<string, string>();
  const hubs: Hub[] = [];
  for (const f of convert) {
    const title = claim(lastPart(f), folderOf(f));
    const mine = own.get(f);
    const parent = folderOf(f);
    const path = flatten ? `${title}.md` : mine ? mine.path : `${f}/${title}.md`;
    const link = flatten ? title : path.replace(/\.md$/i, "");
    hubLink.set(f.toLowerCase(), link);
    hubs.push({ folder: f, title, path, noteId: mine?.id ?? null, partOf: parent ? (hubLink.get(parent.toLowerCase()) ?? null) : null, link });
  }
  const ownIds = new Set([...own.values()].map((n) => n.id));

  const moves: Move[] = [];
  const renamed: { from: string; to: string }[] = [];
  for (const h of hubs) if (flatten && h.noteId !== null && titleFromPath(own.get(h.folder)!.path) !== h.title) renamed.push({ from: own.get(h.folder)!.path, to: h.path });
  for (const n of [...all].sort((a, b) => a.path.localeCompare(b.path))) {
    if (!movingIds.has(n.id) || ownIds.has(n.id)) continue;
    const f = folderOf(n.path);
    const title = claim(titleFromPath(n.path), f);
    const to = flatten ? `${title}.md` : n.path;
    moves.push({ id: n.id, from: n.path, to, partOf: hubLink.get(f.toLowerCase())! });
    if (title !== titleFromPath(n.path)) renamed.push({ from: n.path, to });
  }
  return { hubs, moves, renamed, kept: [...kept].sort(), flatten };
}

// ── against the database ────────────────────────────────────────────────────────────────────

async function vaultKind(vaultId: number): Promise<{ flatten: boolean }> {
  const [v] = await sql`
    select exists(select 1 from vault_git g where g.vault_id = ${vaultId}) as git,
           exists(select 1 from vault_folder f where f.vault_id = ${vaultId}) as folder`;
  return { flatten: !v?.git && !v?.folder };
}

export async function previewHubs(vaultId: number): Promise<HubPlan> {
  const rows = await sql<PlanNote[]>`select id, path from notes where vault_id = ${vaultId}`;
  const { flatten } = await vaultKind(vaultId);
  return planHubs(rows.map((r) => ({ id: Number(r.id), path: r.path })), await notes.listFolders(vaultId), flatten);
}

/** Add `[[hub]]` to a note's part-of (keeping any part-of it has). */
function addPartOf(content: string, hub: string): string {
  const fm = parseFrontmatter(content).data;
  const key = Object.keys(fm).find((k) => k.toLowerCase().replace(/[\s_]+/g, "-") === "part-of") ?? "part-of";
  const had = fm[key];
  const list = (Array.isArray(had) ? had : had ? [had] : []).map(String);
  if (list.some((l) => linkTargets(l)[0]?.toLowerCase() === hub.toLowerCase())) return content;
  const link = `[[${hub}]]`;
  return withProperties(content, { [key]: list.length ? [...list, link] : link });
}

interface Snapshot {
  notes: { id: number; path: string; content: string }[];
  folders: string[];
  /** Hub notes the conversion made (Undo moves them to Trash). */
  made: number[];
  /** Each note's text just after the conversion, to tell whether it's been edited since. */
  after: Record<string, string>;
  /** Titles that changed: new title → the path it had. */
  renamed: Record<string, string>;
  /** The part-of each note was given. */
  partOf: Record<string, string>;
}

export async function convertToHubs(vaultId: number, userId: number): Promise<{ restorePoint: number; hubs: number; moved: number; renamed: number }> {
  const [v] = await sql`select relationships_at from vaults where id = ${vaultId}`;
  if (v?.relationships_at) throw new HttpError(409, "This collection already uses relationships instead of folders");
  const plan = await previewHubs(vaultId);
  if (!plan.hubs.length) throw new HttpError(400, "There are no folders to turn into hub notes");
  const before = await sql<{ id: number; path: string; content: string }[]>`select id, path, content from notes where vault_id = ${vaultId}`;
  const folders = await notes.listFolders(vaultId);
  const [{ id: rp }] = (await sql`
    insert into restore_points (vault_id, kind, data, created_by)
    values (${vaultId}, 'hubs', ${sql.json({ notes: before.map((n) => ({ id: Number(n.id), path: n.path, content: n.content })), folders, made: [], after: {}, renamed: {}, partOf: {} } as never)}, ${userId})
    returning id`) as unknown as [{ id: number }];

  const { made, partOf, renamed } = await applyHubPlan(vaultId, userId, plan, before);
  if (plan.flatten) {
    const gone = plan.hubs.map((h) => h.folder.toLowerCase());
    await sql`delete from folders where vault_id = ${vaultId} and lower(path) in ${sql(gone)}`;
    emit(vaultId, { type: "folders.changed", by: userId });
  }
  const after = await sql<{ id: number; content: string }[]>`select id, content from notes where vault_id = ${vaultId}`;
  const data: Snapshot = { notes: before.map((n) => ({ id: Number(n.id), path: n.path, content: n.content })), folders, made, after: Object.fromEntries(after.map((n) => [String(n.id), n.content])), renamed, partOf };
  await sql`update restore_points set data = ${sql.json(data as never)} where id = ${rp}`;
  await sql`update vaults set relationships_at = now() where id = ${vaultId}`;
  emit(vaultId, { type: "vault.changed" });
  return { restorePoint: Number(rp), hubs: plan.hubs.length, moved: plan.moves.length, renamed: Object.keys(renamed).length };
}

/** Carry out a plan: hubs made or moved up, notes moved and given part-of. Returns what changed,
 *  for Undo. Used by the conversion and by an import into a collection that's already placed by
 *  relationships (which converts the folders it brings). */
export async function applyHubPlan(vaultId: number, userId: number, plan: HubPlan, before: { id: number; path: string }[]): Promise<{ made: number[]; partOf: Record<string, string>; renamed: Record<string, string> }> {
  const made: number[] = [];
  const partOf: Record<string, string> = {};
  const renamed: Record<string, string> = {};
  // Hubs: the folder's own note moves up and says what it's part of; otherwise a new note.
  for (const h of plan.hubs) {
    if (h.noteId !== null) {
      const cur = before.find((n) => Number(n.id) === h.noteId)!;
      if (cur.path !== h.path) await notes.renameNote(vaultId, h.noteId, h.path, userId);
      if (titleFromPath(cur.path) !== h.title) renamed[h.title] = cur.path;
      if (h.partOf) {
        await notes.overwriteContent(h.noteId, (c) => addPartOf(c, h.partOf!), userId, "hubs");
        partOf[h.noteId] = h.partOf;
      }
    } else {
      const content = `${h.partOf ? `---\npart-of: "[[${h.partOf}]]"\n---\n` : ""}# ${h.title}\n`;
      const n = await notes.createNote(vaultId, userId, h.path, content);
      made.push(n.id);
      if (h.partOf) partOf[n.id] = h.partOf;
    }
  }
  for (const m of plan.moves) {
    if (m.to !== m.from) await notes.renameNote(vaultId, m.id, m.to, userId);
    if (titleFromPath(m.to) !== titleFromPath(m.from)) renamed[titleFromPath(m.to)] = m.from;
    await notes.overwriteContent(m.id, (c) => addPartOf(c, m.partOf), userId, "hubs");
    partOf[m.id] = m.partOf;
  }
  return { made, partOf, renamed };
}

export async function listRestorePoints(vaultId: number) {
  const rows = await sql`
    select id, kind, created_at from restore_points
    where vault_id = ${vaultId} and undone_at is null and created_at > now() - make_interval(days => ${UNDO_DAYS})
    order by created_at desc`;
  return rows.map((r) => ({ id: Number(r.id), kind: r.kind as string, created_at: r.created_at as string, until: new Date(new Date(r.created_at).getTime() + UNDO_DAYS * 86_400_000).toISOString() }));
}

/** Undo a conversion: hubs it made go to Trash, every note gets its path back, and its text back
 *  if no one has edited it since; one that was edited keeps its edits, losing only the part-of
 *  the conversion added, with links to renamed notes pointed back at their old paths. */
export async function undoRestorePoint(vaultId: number, id: number, userId: number): Promise<{ restored: number; keptEdits: string[]; notMoved: string[] }> {
  const [rp] = await sql`
    select data from restore_points
    where id = ${id} and vault_id = ${vaultId} and undone_at is null and created_at > now() - make_interval(days => ${UNDO_DAYS})`;
  if (!rp) throw new HttpError(404, "That can't be undone any more");
  const d = rp.data as Snapshot;
  for (const nid of d.made) await notes.deleteNote(vaultId, nid, userId).catch(() => {});
  const now = new Map((await sql<{ id: number; path: string; content: string }[]>`select id, path, content from notes where vault_id = ${vaultId}`).map((n) => [Number(n.id), n]));
  const keptEdits: string[] = [];
  const notMoved: string[] = [];
  let restored = 0;
  const backLinks = (text: string) => Object.entries(d.renamed).reduce((t, [title, path]) => rewriteWikiLinks(t, (x) => x === title.toLowerCase(), path.replace(/\.md$/i, "")), text);
  for (const n of d.notes) {
    const cur = now.get(n.id);
    if (!cur) continue; // deleted since
    if (cur.path !== n.path) {
      try {
        await notes.renameNote(vaultId, n.id, n.path, userId, false);
      } catch {
        notMoved.push(cur.path);
      }
    }
    if (cur.content === n.content) continue;
    if (cur.content === d.after[String(n.id)]) await notes.overwriteContent(n.id, n.content, userId, "undo");
    else {
      const hub = d.partOf[String(n.id)];
      await notes.overwriteContent(n.id, (c) => backLinks(hub ? removePartOf(c, hub) : c), userId, "undo");
      keptEdits.push(titleFromPath(n.path));
    }
    restored++;
  }
  if (d.folders.length) await sql`insert into folders ${sql(d.folders.map((path) => ({ vault_id: vaultId, path })))} on conflict do nothing`;
  await sql`update restore_points set undone_at = now() where id = ${id}`;
  await sql`update vaults set relationships_at = null where id = ${vaultId}`;
  emit(vaultId, { type: "folders.changed", by: userId });
  emit(vaultId, { type: "vault.changed" });
  return { restored, keptEdits, notMoved };
}

/** Take `[[hub]]` out of a note's part-of. */
function removePartOf(content: string, hub: string): string {
  const fm = parseFrontmatter(content).data;
  const key = Object.keys(fm).find((k) => k.toLowerCase().replace(/[\s_]+/g, "-") === "part-of");
  if (!key) return content;
  const list = (Array.isArray(fm[key]) ? fm[key] : [fm[key]]).map(String).filter((l) => linkTargets(l)[0]?.toLowerCase() !== hub.toLowerCase());
  return withProperties(content, { [key]: list.length === 0 ? null : list.length === 1 ? list[0] : list });
}

/** Restore points older than UNDO_DAYS go (with the housekeeping that tidies Trash). */
export async function pruneRestorePoints(): Promise<number> {
  const r = await sql`delete from restore_points where created_at < now() - make_interval(days => ${UNDO_DAYS}) returning 1`;
  return r.length;
}

// The folders being edited, each a collection: every .md file read into memory (so links,
// backlinks, tags and search need no server), the other files kept as handles for images. Several
// can be open at once; one is current, and everything below acts on it unless given another.
// Two ways in:
//
// - A real folder (Chrome and Edge, through the File System Access API): edits are written back
//   to the files a moment after typing stops. The folders are remembered, to reopen with a click.
// - Files picked or dropped (Safari and Firefox, which can't write to a folder): edits stay in
//   this tab, and "Download changes" saves them as a zip of the changed files.
// - In the Mac and iPhone apps, a folder on the device (standalone/nativeFolders.ts): the app
//   reads and writes the files, and its handles stand in for the browser's.
//
// An open folder is kept up to date (`refresh`): a file added, changed, moved or removed by
// something else shows here without opening the folder again. The apps watch the folder and say
// when; Chrome and Edge are asked when the window comes back to the front (and told as it happens
// where the browser has FileSystemObserver).

import { zipSync, strToU8 } from "fflate";
import { extractTags, findWikiLinks, isAttachmentPath, normalisePath, normaliseTarget, parseFrontmatter, resolveFile, rewriteWikiLinks, titleFromPath } from "../src/markdown";
import type { Note, NoteSummary } from "../web/lib/api";
import { resolveLocal } from "../web/lib/links";
import { canvasLinks, isCanvasPath, parseCanvas } from "../src/canvas";
import { merge3 } from "../src/merge3";
import * as native from "./nativeFolders";

type Dir = FileSystemDirectoryHandle;

interface Entry {
  folder: number;
  summary: NoteSummary;
  content: string;
  /** Worked out when first asked for and dropped when the text changes: its [[link]] targets,
   *  and its text lowercased for search. */
  links?: string[];
  lower?: string;
  /** Changed in this tab and not yet written (or, without a folder, not yet downloaded). */
  dirty: boolean;
  /** When the file last changed, as this tab last saw it: a different time means it may have
   *  been changed by something else. Unknown after a write of our own. */
  disk?: number;
  /** While dirty: the text the file had when the changes here began, to merge with if the file
   *  changes too. */
  base?: string;
}

interface Folder {
  id: number;
  name: string;
  /** The folder on disk, or null for files read into the tab. */
  root: Dir | null;
  /** Attachments by lowercased path: a handle in folder mode, the File itself otherwise. */
  files: Map<string, { path: string; get: () => Promise<File>; modified?: number }>;
  /** Its notes, sorted by path, rebuilt when notes come, go or change their tags, type or aliases. */
  list: NoteSummary[];
  /** Stops whatever is watching it. */
  unwatch?: () => void;
}

const notes = new Map<number, Entry>();
const folders = new Map<number, Folder>();
let current: Folder | null = null;
let seq = 0;
let folderSeq = 0;
// Two signals. The note list changes when notes come, go, move, or change their tags, type or
// aliases, or another folder becomes current: everything built from it (the tree, link lookups,
// backlinks) rebuilds then, and not on every keystroke. Status is the cheap one: what's unsaved.
const listeners = new Set<() => void>();
const EMPTY: NoteSummary[] = [];
const emit = (folder = current?.id) => {
  const f = folder === undefined ? undefined : folders.get(folder);
  if (f) f.list = [...notes.values()].filter((e) => e.folder === f.id).map((e) => e.summary);
  listeners.forEach((l) => l());
  emitStatus();
};
const statusListeners = new Set<() => void>();
let status = 0;
const emitStatus = () => {
  status++;
  statusListeners.forEach((f) => f());
};

export const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));
export const subscribeStatus = (f: () => void) => (statusListeners.add(f), () => void statusListeners.delete(f));
export const statusVersion = () => status;
/** The current folder's notes. */
export const allNotes = () => current?.list ?? EMPTY;
/** A folder's notes (the current one's without an id). */
export const notesOf = (folder?: number) => (folder === undefined ? allNotes() : (folders.get(folder)?.list ?? EMPTY));
export const vaultName = () => current?.name ?? "";
/** The current folder's id: the collection id the shared client code asks the server about. */
export const vaultId = () => current?.id ?? 0;
/** True when edits go straight back to the files on disk. */
export const canWrite = () => !!current?.root;
export const getNote = (id: number) => notes.get(id);
export const isOpen = () => current !== null;

/** The open folders, in the order they were opened. */
export const openFolders = () => [...folders.values()].map((f) => ({ id: f.id, name: f.name, writes: !!f.root, dirty: dirtyIn(f.id) }));

/** In the app: the open folders' ids there, the current one last. */
export const nativeIds = (): string[] => {
  const ids = [...folders.values()].filter((f) => f !== current && f.root instanceof native.NativeDir).map((f) => (f.root as unknown as native.NativeDir).id);
  if (current?.root instanceof native.NativeDir) ids.push((current.root as unknown as native.NativeDir).id);
  return ids;
};

const dirtyIn = (folder: number) => {
  let n = 0;
  for (const e of notes.values()) if (e.folder === folder && e.dirty) n++;
  return n;
};
/** Unsaved notes in the current folder (or, with `all`, in every open folder). */
export const dirtyCount = (all = false) => (all ? [...folders.keys()].reduce((n, id) => n + dirtyIn(id), 0) : current ? dirtyIn(current.id) : 0);

/** A note's [[link]] targets, without #headings. */
export function linksOf(id: number): string[] {
  const e = notes.get(id);
  if (!e) return [];
  // A board links to the notes on its cards, and to [[links]] written on its text cards.
  if (isCanvasPath(e.summary.path)) return (e.links ??= canvasLinks(parseCanvas(e.content) ?? { nodes: [], edges: [], extra: {} }));
  return (e.links ??= findWikiLinks(e.content).map((l) => l.target.split("#")[0]!.trim()));
}
export function lowerOf(id: number): string {
  const e = notes.get(id);
  return e ? (e.lower ??= e.content.toLowerCase()) : "";
}

/** The files that are notes here: Markdown, and boards (`.canvas`, JSON Canvas: F43 step 7). */
const NOTE_FILE = /\.(md|canvas)$/i;

export const supportsFolders = () => typeof (window as any).showDirectoryPicker === "function";

function summarise(id: number, path: string, content: string, updated: number): NoteSummary {
  // A board has no properties or tags of its own.
  const board = isCanvasPath(path);
  const { data } = board ? { data: {} as Record<string, unknown> } : parseFrontmatter(content);
  const raw = data.aliases ?? data.alias;
  const aliases = (Array.isArray(raw) ? raw : raw ? [raw] : []).map((a) => String(a).toLowerCase());
  return {
    id,
    path,
    title: titleFromPath(path),
    tags: board ? [] : extractTags(content),
    type: typeof data.type === "string" ? data.type : null,
    updated_at: new Date(updated).toISOString(),
    aliases: aliases.length ? aliases : null,
    names: aliases.length ? (Array.isArray(raw) ? raw : [raw]).map((a) => String(a).trim()).filter(Boolean) : null,
    icon: typeof data.icon === "string" && !/^Types\/[^/]+\.md$/i.test(path) ? data.icon : null,
    width: data.width === "wide" || data.width === "full" ? data.width : null,
    cover: typeof data.cover === "string" ? data.cover : null,
  };
}

function addFolder(label: string, root: Dir | null): Folder {
  const f: Folder = { id: ++folderSeq, name: label || "Folder", root, files: new Map(), list: [] };
  folders.set(f.id, f);
  return f;
}

/** Make another open folder the current one. */
export function switchTo(id: number) {
  const f = folders.get(id);
  if (!f || f === current) return;
  current = f;
  emit();
}

/** Close a folder (its pending writes go first); the next open one becomes current. */
export async function closeFolder(id: number): Promise<void> {
  const f = folders.get(id);
  if (!f) return;
  if (f.root) await flush(undefined, id);
  f.unwatch?.();
  for (const [nid, e] of notes) if (e.folder === id) (clearTimeout(timers.get(nid)), notes.delete(nid));
  for (const [k, u] of blobUrls) if (k.startsWith(`${id}:`)) (URL.revokeObjectURL(u), blobUrls.delete(k));
  folders.delete(id);
  if (current === f) current = [...folders.values()].at(-1) ?? null;
  emit();
}

const SKIP = /^(\.|node_modules$)/; // hidden folders (.git, app settings) and dependencies

/** Open a folder chosen with the system picker: every .md file, and the rest as attachments. If
 *  it's open already, it becomes current instead of being read twice. */
export async function openFolder(dir: Dir): Promise<void> {
  for (const f of folders.values()) {
    if (f.root && (await f.root.isSameEntry(dir))) {
      current = f;
      void remember(dir);
      return emit();
    }
  }
  const folder = addFolder(dir.name, dir);
  try {
    const { md, files } = await scan(dir);
    folder.files = files;
    const read = await pool(md, 32, async ({ fh }) => {
      const f = await fh.getFile();
      return { content: await f.text(), modified: f.lastModified };
    });
    md.forEach(({ path }, i) => {
      const id = ++seq;
      const { content, modified } = read[i]!;
      notes.set(id, { folder: folder.id, summary: summarise(id, path, content, modified), content, dirty: false, disk: modified });
    });
  } catch (e) {
    folders.delete(folder.id);
    throw e;
  }
  watchFolder(folder);
  current = folder;
  void remember(dir);
  emit();
}

type Found = { path: string; fh: FileSystemFileHandle };

/** Every note and attachment under a folder. Every folder is listed at once, and the notes are
 *  then read many at a time: one by one, a vault of thousands takes seconds. */
async function scan(dir: Dir): Promise<{ md: Found[]; files: Folder["files"] }> {
  const md: Found[] = [];
  const files: Folder["files"] = new Map();
  const walk = async (d: Dir, prefix: string): Promise<void> => {
    const sub: Promise<void>[] = [];
    for await (const [entryName, h] of (d as any).entries() as AsyncIterable<[string, FileSystemHandle]>) {
      if (SKIP.test(entryName)) continue;
      const path = prefix ? `${prefix}/${entryName}` : entryName;
      if (h.kind === "directory") sub.push(walk(h as Dir, path));
      else {
        const fh = h as FileSystemFileHandle;
        if (NOTE_FILE.test(entryName)) md.push({ path, fh });
        else if (isAttachmentPath(path)) files.set(path.toLowerCase(), { path, get: () => fh.getFile(), modified: (fh as any).modified });
      }
    }
    await Promise.all(sub);
  };
  await walk(dir, "");
  md.sort((a, b) => a.path.localeCompare(b.path));
  return { md, files };
}

// ── keeping up with the folder ────────────────────────────────────────────────────────

/** When a file last changed: the apps know from their listing, a browser has to ask the file. */
const modifiedOf = async (fh: FileSystemFileHandle): Promise<number> => (fh as any).modified ?? (await fh.getFile()).lastModified;

const running = new Map<number, Promise<void>>();
const again = new Set<number>();

/** Look at a folder again (the current one, without an id) and take in what something else did
 *  to it: notes added, changed, moved or removed, and its attachments. One look at a time for
 *  each folder; asked for during one, another follows it. */
export function refresh(id = current?.id): Promise<void> {
  const f = id === undefined ? undefined : folders.get(id);
  if (!f?.root) return Promise.resolve();
  const busy = running.get(f.id);
  if (busy) {
    again.add(f.id);
    return busy;
  }
  const run = (async () => {
    try {
      do {
        again.delete(f.id);
        await look(f);
      } while (again.has(f.id) && folders.has(f.id));
    } catch (e) {
      // The folder couldn't be read this time (offline, moved away): what's here stays as it is.
      console.warn("folder not read again:", e);
    } finally {
      running.delete(f.id);
    }
  })();
  running.set(f.id, run);
  return run;
}

/** Every open folder that's a real one. */
export const refreshAll = () => Promise.all([...folders.values()].map((f) => refresh(f.id))).then(() => {});

async function look(f: Folder): Promise<void> {
  const root = f.root!;
  await (root as any).reload?.();
  const { md, files } = await scan(root);
  if (!folders.has(f.id)) return;
  const here = new Map<string, [number, Entry]>();
  for (const [id, e] of notes) if (e.folder === f.id) here.set(e.summary.path, [id, e]);
  let changed = false;

  // Attachments: the list as it is now; a picture that changed is read again when next shown.
  for (const [key, was] of f.files) {
    const now = files.get(key);
    if (now && now.modified === was.modified) continue;
    const k = `${f.id}:${was.path}`;
    const url = blobUrls.get(k);
    if (url) (URL.revokeObjectURL(url), blobUrls.delete(k));
    changed = true;
  }
  if (files.size !== f.files.size) changed = true;
  f.files = files;

  // Notes that are still there: read again only if the file's time moved.
  const seen = new Set<string>();
  const added: Found[] = [];
  for (const found of md) {
    seen.add(found.path);
    const hit = here.get(found.path);
    if (!hit) {
      added.push(found);
      continue;
    }
    const [id, e] = hit;
    const modified = await modifiedOf(found.fh).catch(() => undefined);
    if (modified === undefined || modified === e.disk) continue;
    const file = await found.fh.getFile().catch(() => null);
    if (!file) continue;
    const text = await file.text();
    e.disk = (found.fh as any).modified ?? file.lastModified;
    if (takeIn(id, e, text)) changed = true;
  }

  // Gone from the folder, unless it's waiting to be written (then it's written again).
  const gone = [...here.values()].filter(([, e]) => !seen.has(e.summary.path) && !e.dirty);

  // New files; one with the very text of a note that's gone is that note, moved.
  const texts = await pool(added, 32, async ({ fh }) => {
    const file = await fh.getFile();
    return { content: await file.text(), modified: (fh as any).modified ?? file.lastModified };
  });
  added.forEach(({ path }, i) => {
    const { content, modified } = texts[i]!;
    const at = gone.findIndex(([, e]) => e.content === content);
    if (at !== -1) {
      const [[id, e]] = gone.splice(at, 1) as [[number, Entry]];
      e.summary = summarise(id, path, content, modified);
      e.disk = modified;
    } else {
      const id = ++seq;
      notes.set(id, { folder: f.id, summary: summarise(id, path, content, modified), content, dirty: false, disk: modified });
    }
    changed = true;
  });
  for (const [id] of gone) {
    clearTimeout(timers.get(id));
    clearTimeout(summaryTimers.get(id));
    notes.delete(id);
    changed = true;
  }
  if (changed) emit(f.id);
}

/** A note's file changed under it. Nothing unsaved here: the file's text is the note's. Changes
 *  here too: both are kept when they touch different lines; when they don't, the text here
 *  stays and the file's goes into a note beside it, so neither is lost. True if the note changed. */
function takeIn(id: number, e: Entry, text: string): boolean {
  if (text === e.content) {
    e.base = undefined;
    return false;
  }
  if (e.dirty) {
    const base = e.base ?? "";
    if (text === base) return false; // our own write hasn't landed yet
    const merged = merge3(base, e.content, text);
    e.base = text;
    // A board merged line by line (a card or arrow to a line) must still be a board.
    if (!merged.clean || (isCanvasPath(e.summary.path) && !parseCanvas(merged.text))) {
      const root = rootOf(e);
      const ext = isCanvasPath(e.summary.path) ? ".canvas" : ".md";
      const copy = e.summary.path.replace(/\.(md|canvas)$/i, "") + ` (changed elsewhere ${new Date().toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", " ")})${ext}`;
      if (root) void writeFile(root, copy, text).then(() => refresh(e.folder)).catch((err) => saveError?.(err));
      return false;
    }
    if (merged.text === e.content) return false;
    e.content = merged.text;
  } else {
    e.content = text;
  }
  e.links = e.lower = undefined;
  e.summary = summarise(id, e.summary.path, e.content, e.disk ?? Date.now());
  if (e.dirty) {
    clearTimeout(timers.get(id));
    timers.set(id, setTimeout(() => void flush(id), 500));
  }
  // An open editor holds its own copy of the text: it takes the difference in.
  window.dispatchEvent(new CustomEvent("cp-note-updated", { detail: id }));
  return true;
}

let nativeListening = false;
let browserListening = false;

/** Have a folder kept up to date for as long as it's open. */
function watchFolder(f: Folder) {
  const root = f.root as any;
  if (!root) return;
  if (root instanceof native.NativeDir) {
    if (!nativeListening) {
      nativeListening = true;
      native.onChanged((nid) => {
        for (const x of folders.values()) if (x.root instanceof native.NativeDir && (x.root as unknown as native.NativeDir).id === nid) void refresh(x.id);
      });
    }
    void native.watch(root.id);
    f.unwatch = () => {
      const others = [...folders.values()].some((x) => x !== f && x.root instanceof native.NativeDir && (x.root as unknown as native.NativeDir).id === root.id);
      if (!others) void native.unwatch(root.id);
    };
    return;
  }
  // A browser: when the window comes back to the front, and as it happens where the browser can say.
  if (!browserListening) {
    browserListening = true;
    const back = () => document.visibilityState === "visible" && void refreshAll();
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
  }
  const Observer = (window as any).FileSystemObserver;
  if (typeof Observer !== "function") return;
  try {
    let t: ReturnType<typeof setTimeout> | undefined;
    const o = new Observer(() => {
      clearTimeout(t);
      t = setTimeout(() => void refresh(f.id), 300);
    });
    void Promise.resolve(o.observe(root, { recursive: true })).catch(() => {});
    f.unwatch = () => (clearTimeout(t), o.disconnect());
  } catch {
    // No observer for this folder: the window coming back is enough.
  }
}

/** `work` on each item, at most `limit` at once; results in the items' order. */
async function pool<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await work(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return out;
}

/** Read files picked or dropped without folder access: kept in this tab only. */
export async function openFiles(picked: File[], label: string): Promise<void> {
  const folder = addFolder(label, null);
  const md: { path: string; f: File }[] = [];
  for (const f of picked) {
    // A folder pick gives "Folder/sub/note.md"; drop the folder's own name.
    const rel = ((f as any).webkitRelativePath || f.name).split("/");
    if (rel.length > 1) rel.shift();
    const path = rel.join("/");
    if (path.split("/").some((p: string) => SKIP.test(p))) continue;
    if (NOTE_FILE.test(path)) md.push({ path, f });
    else if (isAttachmentPath(path)) folder.files.set(path.toLowerCase(), { path, get: async () => f });
  }
  md.sort((a, b) => a.path.localeCompare(b.path));
  const texts = await pool(md, 32, ({ f }) => f.text());
  md.forEach(({ path, f }, i) => {
    const id = ++seq;
    notes.set(id, { folder: folder.id, summary: summarise(id, path, texts[i]!, f.lastModified), content: texts[i]!, dirty: false });
  });
  current = folder;
  emit();
}

/** A note as the shared client code expects it (embeds fetch notes through web/lib/api). */
export function noteFor(id: number): Note | undefined {
  const e = notes.get(id);
  if (!e) return undefined;
  return { ...e.summary, vault_id: e.folder, content: e.content, frontmatter: parseFrontmatter(e.content).data, version: 1, updated_by_name: null, role: "editor" };
}

// ── writing ───────────────────────────────────────────────────────────────────────────

async function fileHandle(root: Dir, path: string, create: boolean): Promise<FileSystemFileHandle> {
  const parts = path.split("/");
  let d = root;
  for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p, { create });
  return d.getFileHandle(parts.at(-1)!, { create });
}

async function writeFile(root: Dir, path: string, data: string | Blob) {
  const w = await (await fileHandle(root, path, true)).createWritable();
  await w.write(data);
  await w.close();
}

async function removeFile(root: Dir, path: string) {
  const parts = path.split("/");
  let d = root;
  for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p);
  await d.removeEntry(parts.at(-1)!);
}

const rootOf = (e: Entry) => folders.get(e.folder)?.root ?? null;

const timers = new Map<number, ReturnType<typeof setTimeout>>();
const summaryTimers = new Map<number, ReturnType<typeof setTimeout>>();
const sameList = (a: string[] | null | undefined, b: string[] | null | undefined) => (a ?? []).join("\n") === (b ?? []).join("\n");
let saveError: ((e: unknown) => void) | null = null;
export const onSaveError = (f: (e: unknown) => void) => void (saveError = f);

/** The editor's text changed: keep it, and write it to disk shortly. */
export function setContent(id: number, content: string) {
  const e = notes.get(id);
  if (!e || e.content === content) return;
  const wasDirty = e.dirty;
  if (!wasDirty) e.base = e.content;
  e.content = content;
  e.links = e.lower = undefined;
  e.dirty = true;
  clearTimeout(timers.get(id));
  if (rootOf(e)) timers.set(id, setTimeout(() => void flush(id), 500));
  if (!wasDirty) emitStatus();
  // Tags, type and aliases are read again once typing pauses; the list changes only if they did.
  clearTimeout(summaryTimers.get(id));
  summaryTimers.set(
    id,
    setTimeout(() => {
      const cur = notes.get(id);
      if (!cur) return;
      const next = summarise(id, cur.summary.path, cur.content, Date.now());
      const changed = !sameList(next.tags, cur.summary.tags) || next.type !== cur.summary.type || next.icon !== cur.summary.icon || next.width !== cur.summary.width || next.cover !== cur.summary.cover || !sameList(next.aliases, cur.summary.aliases);
      if (changed) {
        cur.summary = next;
        emit(cur.folder);
      } else cur.summary.updated_at = next.updated_at;
    }, 400),
  );
}

/** Write one note now, or every pending one (in one folder, or in all of them). */
export async function flush(id?: number, folder?: number): Promise<void> {
  const ids = id !== undefined ? [id] : [...notes.keys()].filter((i) => folder === undefined || notes.get(i)!.folder === folder);
  for (const i of ids) {
    const e = notes.get(i);
    const root = e && rootOf(e);
    if (!e?.dirty || !root) continue;
    clearTimeout(timers.get(i));
    const content = e.content;
    try {
      await writeFile(root, e.summary.path, content);
      e.disk = undefined;
      if (e.content === content) (e.dirty = false), (e.base = undefined);
      else e.base = content;
      emitStatus();
    } catch (err) {
      saveError?.(err);
    }
  }
  emit();
}

const exists = (path: string) => allNotes().some((n) => n.path.toLowerCase() === path.toLowerCase());

/** A new note at `path` (".md" added) in the current folder; a number is appended if the name
 *  is taken. */
export async function createNote(input: string, content = ""): Promise<NoteSummary> {
  if (!current) throw new Error("Open a folder first.");
  let path = normalisePath(input);
  const ext = isCanvasPath(path) ? ".canvas" : "";
  for (let n = 2; exists(path); n++) path = normalisePath(`${input.replace(/\.(md|canvas)$/i, "")} ${n}${ext}`);
  const id = ++seq;
  // Dirty until it's written, so a look at the folder meanwhile doesn't take it for removed.
  const e: Entry = { folder: current.id, summary: summarise(id, path, content, Date.now()), content, dirty: true };
  notes.set(id, e);
  if (current.root) {
    await writeFile(current.root, path, content);
    if (e.content === content) e.dirty = false;
  }
  emit();
  return notes.get(id)!.summary;
}

/** Notes in the same folder whose [[links]] lead to this one. */
export function backlinksOf(id: number): NoteSummary[] {
  const e = notes.get(id);
  if (!e) return [];
  const list = notesOf(e.folder);
  return list.filter((n) => n.id !== id && linksOf(n.id).some((t) => resolveLocal(list, t)?.id === id));
}

/** Move a note to a new path. Links to it in the other notes are rewritten, as the app does: the
 *  bare title, or the path when another note has the same title. Returns how many notes changed. */
export async function renameNote(id: number, input: string): Promise<{ note: NoteSummary; relinked: number }> {
  const e = notes.get(id)!;
  const to = normalisePath(input);
  if (to === e.summary.path) return { note: e.summary, relinked: 0 };
  const from = e.summary.path;
  const caseOnly = to.toLowerCase() === from.toLowerCase();
  if (!caseOnly && exists(to)) throw new Error(`There's already a note at ${to}`);
  // Find the linkers before the rename, while their links still lead to the old name.
  const linkers = backlinksOf(id);
  const oldKeys = new Set([e.summary.title.toLowerCase(), from.replace(/\.md$/i, "").toLowerCase()].map(normaliseTarget));
  const root = rootOf(e);
  if (root) {
    await flush(id);
    if (caseOnly) {
      // On a Mac the two names are one file: writing the new one and deleting the old would
      // delete the note. Go through a temporary name instead.
      const tmp = `${from}.renaming`;
      await writeFile(root, tmp, e.content);
      await removeFile(root, from);
      await writeFile(root, to, e.content);
      await removeFile(root, tmp);
    } else {
      await writeFile(root, to, e.content);
      await removeFile(root, from);
    }
  }
  e.summary = summarise(id, to, e.content, Date.now());
  const title = titleFromPath(to);
  const replacement = notesOf(e.folder).filter((n) => n.title.toLowerCase() === title.toLowerCase()).length > 1 ? to.replace(/\.md$/i, "") : title;
  let relinked = 0;
  for (const l of linkers) {
    const src = notes.get(l.id)!;
    const next = rewriteWikiLinks(src.content, (t) => oldKeys.has(t) || [...oldKeys].some((k) => k.endsWith("/" + t)), replacement);
    if (next === src.content) continue;
    setContent(l.id, next);
    relinked++;
    // An open editor holds its own copy of the text: tell it to start again from this one.
    window.dispatchEvent(new CustomEvent("cp-note-replaced", { detail: l.id }));
  }
  emit(e.folder);
  return { note: e.summary, relinked };
}

export async function deleteNote(id: number): Promise<void> {
  const e = notes.get(id);
  if (!e) return;
  clearTimeout(timers.get(id));
  const root = rootOf(e);
  if (root) await removeFile(root, e.summary.path);
  notes.delete(id);
  emit(e.folder);
}

/** Save a pasted or dropped file next to the notes, in attachments/ (under `name` when given);
 *  returns its path. */
export async function addAttachment(file: File, name?: string): Promise<string> {
  if (!current) throw new Error("Open a folder first.");
  const ext = file.type.split("/")[1]?.replace("jpeg", "jpg") ?? "png";
  const given = name ?? file.name;
  const base = given && !/^image\.\w+$/i.test(given) ? given.replace(/[\\/]/g, " ") : `Pasted image ${new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14)}.${ext}`;
  let path = `attachments/${base}`;
  for (let n = 2; current.files.has(path.toLowerCase()); n++) path = `attachments/${base.replace(/(\.\w+)?$/, ` ${n}$1`)}`;
  if (current.root) await writeFile(current.root, path, file);
  current.files.set(path.toLowerCase(), { path, get: async () => file });
  return path;
}

/** Every changed note of the current folder (without folder access) as one zip, to save. */
export function changesZip(): Blob {
  const out: Record<string, Uint8Array> = {};
  for (const e of notes.values()) if (e.folder === current?.id && e.dirty) out[e.summary.path] = strToU8(e.content);
  return new Blob([zipSync(out)], { type: "application/zip" });
}
export function markAllSaved() {
  for (const e of notes.values()) if (e.folder === current?.id) e.dirty = false;
  emit();
}

// ── attachments ───────────────────────────────────────────────────────────────────────

const blobUrls = new Map<string, string>();
const TYPES: Record<string, string> = {
  svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", bmp: "image/bmp",
  pdf: "application/pdf", mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm",
};

/** A URL for an attachment a note names: its path, relative to the note (`from`, for ./ and ../),
 *  or (as wikilinks allow) just its name; resolved as the server does (resolveFile). */
export async function attachmentUrl(path: string, folder = current?.id, from = ""): Promise<string | null> {
  const f = folder === undefined ? undefined : folders.get(folder);
  if (!f) return null;
  const found = resolveFile([...f.files.values()].map((x) => x.path), from, path);
  const hit = found ? f.files.get(found.toLowerCase()) : undefined;
  if (!hit) return null;
  let url = blobUrls.get(`${f.id}:${hit.path}`);
  if (!url) {
    const file = await hit.get();
    // Files read from a folder can come without a type, and an SVG won't show without one.
    const ext = hit.path.split(".").pop()!.toLowerCase();
    url = URL.createObjectURL(file.type ? file : new Blob([file], { type: TYPES[ext] ?? "application/octet-stream" }));
    blobUrls.set(`${f.id}:${hit.path}`, url);
  }
  return url;
}

// ── the folders, to reopen with one click ──────────────────────────────────────────────

const DB = "commonplace-standalone";
function idb(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("handles");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
async function get<T>(key: string): Promise<T | null> {
  const db = await idb();
  return new Promise((ok) => {
    const r = db.transaction("handles").objectStore("handles").get(key);
    r.onsuccess = () => ok((r.result as T) ?? null);
    r.onerror = () => ok(null);
  });
}
async function put(key: string, value: unknown) {
  const db = await idb();
  db.transaction("handles", "readwrite").objectStore("handles").put(value, key);
}

const MAX_REMEMBERED = 12;

/** The folders opened before, the last one first (older versions kept only the last). */
export async function rememberedFolders(): Promise<Dir[]> {
  try {
    const list = (await get<Dir[]>("folders")) ?? [];
    const last = await get<Dir>("last");
    if (last && !(await someSame(list, last))) list.unshift(last);
    return list;
  } catch {
    return [];
  }
}
async function someSame(list: Dir[], d: Dir) {
  for (const x of list) if (await x.isSameEntry(d)) return true;
  return false;
}
async function remember(dir: Dir) {
  // The apps keep their own list (and the right to open each folder again).
  if ((dir as unknown) instanceof native.NativeDir) return;
  try {
    const rest: Dir[] = [];
    for (const d of await rememberedFolders()) if (!(await d.isSameEntry(dir))) rest.push(d);
    await put("folders", [dir, ...rest].slice(0, MAX_REMEMBERED));
    await put("last", null);
  } catch {
    // Not kept (a private window): the folder is just picked again next time.
  }
}
/** Take a folder off the list on the welcome screen (its files are left alone). */
export async function forgetFolder(dir: Dir) {
  try {
    const rest: Dir[] = [];
    for (const d of await rememberedFolders()) if (!(await d.isSameEntry(dir))) rest.push(d);
    await put("folders", rest);
    await put("last", null);
  } catch {
    // Nothing kept to forget.
  }
}

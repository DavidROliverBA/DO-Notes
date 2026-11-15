// Folders on the device, in the Mac and iPhone apps (ios/Local/LocalFolders.swift): the app shows
// this file from its own bundle, and stands in for the browser's File System Access API, which a
// web view doesn't have. A folder picked with the system's own picker comes back as an id; the
// handles here look enough like FileSystemDirectoryHandle and FileSystemFileHandle for
// standalone/vault.ts to read, write and remove files through them without knowing the difference.
// The app also watches each open folder and says when something in it changed (`onChanged`).
//
// One message handler, `cpFolders`, with a reply to every message:
//   list                         → [{ id, name }]            the folders opened before
//   pick                         → { id, name } | null       the system's folder picker
//   forget { id }                                             off the list (files untouched)
//   tree { id }                  → [{ path, modified, size }] every file, hidden folders left out
//   read { id, path }            → { text, modified }
//   data { id, path }            → { base64, modified }
//   write { id, path, text | base64 } → { modified }         folders made as needed
//   remove { id, path }
//   watch { id } / unwatch { id }
//   library                                                   back to the server's library

export interface NativeFolder {
  id: string;
  name: string;
}

interface Listed {
  path: string;
  modified: number;
  size: number;
}

const handler = () => (window as any).webkit?.messageHandlers?.cpFolders as { postMessage: (m: unknown) => Promise<any> } | undefined;

/** True in the Mac or iPhone app showing folders on the device. */
export const inApp = () => !!handler();

async function ask<T>(op: string, args: Record<string, unknown> = {}): Promise<T> {
  const h = handler();
  if (!h) throw new Error("Folders on this device need the DO Notes app.");
  try {
    return (await h.postMessage({ op, ...args })) as T;
  } catch (e) {
    // The app's reason, as it gave it.
    throw new Error(typeof e === "string" ? e : (e as Error)?.message || "The folder couldn't be read.");
  }
}

export const knownFolders = () => ask<NativeFolder[]>("list");
export const forget = (id: string) => ask<void>("forget", { id });
export const backToLibrary = () => ask<void>("library");
export const watch = (id: string) => ask<void>("watch", { id }).catch(() => {});
export const unwatch = (id: string) => ask<void>("unwatch", { id }).catch(() => {});

/** The system's folder picker; null when it's closed without a choice. */
export async function pick(): Promise<NativeDir | null> {
  const f = await ask<NativeFolder | null>("pick");
  return f ? open(f) : null;
}

/** A folder opened before, read again. */
export async function open(f: NativeFolder): Promise<NativeDir> {
  const root = new NativeDir(f.id, f.name, "", { files: new Map(), dirs: new Set() });
  await root.reload();
  return root;
}

/** The app saw something change in a folder (a file added, changed, moved or removed). */
export function onChanged(f: (id: string) => void): () => void {
  const on = (e: Event) => f(String((e as CustomEvent).detail));
  window.addEventListener("cp-folder-changed", on);
  return () => window.removeEventListener("cp-folder-changed", on);
}

const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
async function base64(blob: Blob): Promise<string> {
  const u = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

/** What's in the folder, as the app last listed it: shared by every handle under one root. */
interface Listing {
  files: Map<string, Listed>;
  dirs: Set<string>;
}

const notFound = (name: string) => Object.assign(new Error(`${name} isn't in the folder`), { name: "NotFoundError" });

export class NativeDir {
  readonly kind = "directory";
  constructor(
    readonly id: string,
    readonly name: string,
    private prefix: string,
    private listing: Listing,
  ) {}

  /** List the folder again (the root's handles all see it). */
  async reload(): Promise<void> {
    const files = await ask<Listed[]>("tree", { id: this.id });
    this.listing.files = new Map(files.map((f) => [f.path, f]));
    this.listing.dirs = new Set();
    for (const f of files) {
      const parts = f.path.split("/");
      for (let i = 1; i < parts.length; i++) this.listing.dirs.add(parts.slice(0, i).join("/"));
    }
  }

  private at(name: string) {
    return this.prefix ? `${this.prefix}/${name}` : name;
  }

  async isSameEntry(other: unknown): Promise<boolean> {
    return other instanceof NativeDir && other.id === this.id && other.prefix === this.prefix;
  }

  async *entries(): AsyncGenerator<[string, NativeDir | NativeFile]> {
    const under = this.prefix ? `${this.prefix}/` : "";
    for (const d of this.listing.dirs) {
      if (d.startsWith(under) && !d.slice(under.length).includes("/")) yield [d.slice(under.length), new NativeDir(this.id, d.slice(under.length), d, this.listing)];
    }
    for (const f of this.listing.files.values()) {
      if (f.path.startsWith(under) && !f.path.slice(under.length).includes("/")) yield [f.path.slice(under.length), new NativeFile(this.id, f.path, this.listing)];
    }
  }

  async getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<NativeDir> {
    const path = this.at(name);
    // Folders are made when a file is written into them.
    if (!this.listing.dirs.has(path) && !opts?.create) throw notFound(path);
    this.listing.dirs.add(path);
    return new NativeDir(this.id, name, path, this.listing);
  }

  async getFileHandle(name: string, opts?: { create?: boolean }): Promise<NativeFile> {
    const path = this.at(name);
    if (!this.listing.files.has(path) && !opts?.create) throw notFound(path);
    return new NativeFile(this.id, path, this.listing);
  }

  async removeEntry(name: string): Promise<void> {
    const path = this.at(name);
    await ask("remove", { id: this.id, path });
    this.listing.files.delete(path);
  }
}

export class NativeFile {
  readonly kind = "file";
  readonly name: string;
  constructor(
    private id: string,
    readonly path: string,
    private listing: Listing,
  ) {
    this.name = path.split("/").at(-1)!;
  }

  /** When the file last changed, as listed: known without reading it. */
  get modified(): number | undefined {
    return this.listing.files.get(this.path)?.modified;
  }

  async getFile(): Promise<File> {
    if (/\.(md|markdown|txt|canvas|json|svg|csv)$/i.test(this.path)) {
      const r = await ask<{ text: string; modified: number }>("read", { id: this.id, path: this.path });
      return new File([r.text], this.name, { lastModified: r.modified });
    }
    const r = await ask<{ base64: string; modified: number }>("data", { id: this.id, path: this.path });
    return new File([bytes(r.base64)], this.name, { lastModified: r.modified });
  }

  async createWritable() {
    let data: string | Blob = "";
    return {
      write: async (d: string | Blob) => void (data = d),
      close: async () => {
        const body = typeof data === "string" ? { text: data } : { base64: await base64(data) };
        const r = await ask<{ modified: number }>("write", { id: this.id, path: this.path, ...body });
        this.listing.files.set(this.path, { path: this.path, modified: r.modified, size: typeof data === "string" ? data.length : data.size });
      },
    };
  }
}

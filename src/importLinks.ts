// Matching an imported note's links to pictures by file name. A single note with its pictures
// loose beside it (or a zip laid out differently from the links) often links to
// `diagrams/01-topology.png` when the upload has `01-topology.png` somewhere else. A link that
// already finds its file is left alone; one that doesn't, and whose file name exactly one
// uploaded file has, is pointed at that file; if several uploaded files share the name, it's left
// alone and reported. Pure: no database, so it can be tested on its own.

import { findWikiLinks, isAttachmentPath, maskCode, resolveFile } from "./markdown";

export interface Relinked {
  content: string;
  /** Links pointed at an uploaded file by its name. */
  matched: number;
  /** Links left alone because more than one uploaded file has that name. */
  ambiguous: string[];
}

const MD_LINK = /(!?)\[[^\]\n]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const EXTERNAL = /^([a-z][a-z0-9+.-]*:|\/\/)/i;

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** "diagrams/01%20topology.png#x" → "01 topology.png" (lower case): what a link is matched by. */
export function fileNameOf(target: string): string {
  const t = decode(target.split("#")[0]!.split("?")[0]!).trim().replace(/\\/g, "/");
  return (t.split("/").pop() ?? "").toLowerCase();
}

/** A vault path as a Markdown link's address: each segment encoded, brackets too, so it stays one link. */
const asHref = (path: string) =>
  path
    .split("/")
    .map((s) => encodeURIComponent(s).replace(/\(/g, "%28").replace(/\)/g, "%29"))
    .join("/");

export interface FileIndex {
  files: string[];
  lower: Set<string>;
  byName: Map<string, string[]>;
}

/** `files`: every file path in the collection after the import (to tell what resolves);
 *  `uploaded`: the paths this import stored its files at. Built once for a whole import. */
export function indexFiles(files: string[], uploaded: string[]): FileIndex {
  const byName = new Map<string, string[]>();
  for (const p of uploaded) {
    const k = fileNameOf(p);
    byName.set(k, [...(byName.get(k) ?? []), p]);
  }
  return { files, lower: new Set(files.map((f) => f.toLowerCase())), byName };
}

/** Point `md`'s links to files at the uploaded file with the same name, where they don't resolve. */
export function relinkByName(md: string, notePath: string, index: FileIndex): Relinked {
  const { files, lower, byName } = index;
  const dir = notePath.includes("/") ? notePath.slice(0, notePath.lastIndexOf("/") + 1) : "";
  const edits: { from: number; to: number; text: string }[] = [];
  const ambiguous: string[] = [];
  /** The uploaded file a target should point at, or null to leave it. */
  const pick = (target: string): string | null => {
    if (!isAttachmentPath(decode(target.split("#")[0]!))) return null;
    const hits = byName.get(fileNameOf(target)) ?? [];
    if (!hits.length) return null; // nothing to point it at: leave it, without searching
    // The usual case, a link that names its file's path, is answered without a scan.
    const t = decode(target.split("#")[0]!.split("?")[0]!).trim().replace(/^\.?\//, "").toLowerCase();
    if (lower.has(t) || (!t.includes("../") && lower.has((dir + t).toLowerCase()))) return null;
    if (resolveFile(files, notePath, target)) return null;
    if (hits.length > 1) ambiguous.push(target);
    return hits.length === 1 ? hits[0]! : null;
  };

  for (const l of findWikiLinks(md)) {
    const to = pick(l.target);
    if (!to) continue;
    const hash = l.target.includes("#") ? l.target.slice(l.target.indexOf("#")) : "";
    edits.push({ from: l.from, to: l.to, text: `${l.embed ? "!" : ""}[[${to}${hash}${l.alias ? `|${l.alias}` : ""}]]` });
  }
  for (const m of maskCode(md).matchAll(MD_LINK)) {
    const at = m.index! + m[0].indexOf("](") + 2;
    const href = md.slice(at, at + m[2]!.length);
    if (EXTERNAL.test(href) || href.startsWith("#")) continue;
    const to = pick(href);
    if (!to) continue;
    const hash = href.includes("#") ? href.slice(href.indexOf("#")) : "";
    edits.push({ from: at, to: at + href.length, text: asHref(to) + hash });
  }

  edits.sort((a, b) => a.from - b.from);
  let out = "";
  let at = 0;
  for (const e of edits) {
    if (e.from < at) continue;
    out += md.slice(at, e.from) + e.text;
    at = e.to;
  }
  return { content: out + md.slice(at), matched: edits.length, ambiguous };
}

// Folders rebuilt from part-of (F42 step 4): for a collection placed by relationships, an export
// (zip, Obsidian) and a published site's navigation put each note in the folders of its first
// part-of chain; a hub (a note others are part of) becomes `Folder/Folder.md`, as other editors
// expect a folder note to be. Notes with no part-of stay at the top; the app's own places (Types,
// Daily, …) are left where they are. A ring (A part of B part of A) stops where it repeats.
// Shared with the browser: no server imports.

import { arranged, buildModel, subtree, tops } from "../web/lib/mapLayout";
import { normaliseTarget, parseFrontmatter } from "./markdown";
import { linkTargets } from "./types";

export interface TreeNote {
  id: number;
  path: string;
  title: string;
  content: string;
}

/** The note a note's first part-of names, resolved by title or path; null if none or unknown. */
export function firstParents(notes: TreeNote[]): Map<number, number> {
  const byKey = new Map<string, number>();
  for (const n of notes) {
    byKey.set(n.title.toLowerCase(), byKey.has(n.title.toLowerCase()) ? -1 : n.id); // -1: two notes share it
    byKey.set(n.path.replace(/\.md$/i, "").toLowerCase(), n.id);
  }
  const out = new Map<number, number>();
  for (const n of notes) {
    const fm = parseFrontmatter(n.content).data;
    const key = Object.keys(fm).find((k) => k.toLowerCase().replace(/[\s_]+/g, "-") === "part-of");
    if (!key) continue;
    const first = (Array.isArray(fm[key]) ? fm[key] : [fm[key]]).map((v) => linkTargets(v)[0]).find(Boolean);
    const target = first ? byKey.get(normaliseTarget(first).toLowerCase()) : undefined;
    if (target !== undefined && target !== -1 && target !== n.id) out.set(n.id, target);
  }
  return out;
}

const safe = (title: string) => title.replace(/[/\\]/g, "-").trim() || "Untitled";

/** Each top-level note's path in folders rebuilt from part-of. Notes already in a folder keep
 *  theirs. */
export function foldersFromPartOf(notes: TreeNote[]): Map<number, string> {
  const top = notes.filter((n) => !n.path.includes("/") && /\.md$/i.test(n.path));
  const onTop = new Set(top.map((n) => n.id));
  const parents = firstParents(notes);
  const parent = (id: number) => {
    const p = parents.get(id);
    return p !== undefined && onTop.has(p) ? p : undefined;
  };
  const hubs = new Set(top.map((n) => parent(n.id)).filter((x): x is number => x !== undefined));
  const byId = new Map(notes.map((n) => [n.id, n]));
  const out = new Map<number, string>();
  for (const n of notes) {
    if (!onTop.has(n.id)) {
      out.set(n.id, n.path);
      continue;
    }
    const chain: string[] = [];
    const seen = new Set([n.id]);
    for (let p = parent(n.id); p !== undefined && !seen.has(p); p = parent(p)) {
      seen.add(p);
      chain.unshift(safe(byId.get(p)!.title));
    }
    const file = n.path;
    out.set(n.id, hubs.has(n.id) ? [...chain, safe(n.title), file].join("/") : [...chain, file].join("/"));
  }
  return out;
}

export interface BoxCanvas {
  /** The box: the hub note everything on the board is part of. */
  root: number;
  title: string;
  nodes: Record<string, unknown>[];
  edges: Record<string, unknown>[];
}

/** Each box as a board: what's in it laid out as the map did (Arrange on), a box inside it as a
 *  group, its notes as file cards at `paths`, and relationships between them as labelled arrows.
 *  `everywhere`: boxes in any folder (the app turning boxes into boards, F43 step 6), not only
 *  those at the top level (an export of a collection placed by relationships). */
export function boxCanvasList(notes: TreeNote[], paths: Map<number, string>, saved: Map<number, { ord: number | null; x: number | null; y: number | null }>, everywhere = false): BoxCanvas[] {
  const top = notes.filter((n) => (everywhere || !n.path.includes("/")) && /\.md$/i.test(n.path));
  const ids = top.map((n) => n.id);
  const onTop = new Set(ids);
  const byId = new Map(notes.map((n) => [n.id, n]));
  const parents = new Map([...firstParents(notes)].filter(([c, p]) => onTop.has(c) && onTop.has(p)));
  const model = buildModel(ids, parents, saved, (id) => byId.get(id)?.title ?? "");
  const { R } = arranged(model, false);
  const byTitle = new Map(notes.map((n) => [n.title.toLowerCase(), n.id]));
  const S = 1.5; // cards a little bigger than the map's, as Obsidian draws them
  const out: BoxCanvas[] = [];
  for (const root of tops(model)) {
    const inside = [...subtree(model, root)].filter((id) => id !== root);
    const o = R.get(root)!;
    const at = (id: number) => {
      const r = R.get(id)!;
      return { x: Math.round((r.x - o.x) * S), y: Math.round((r.y - o.y) * S), width: Math.round(r.w * S), height: Math.round(r.h * S) };
    };
    const nodes = inside.map((id) =>
      R.get(id)!.area ? { id: `n${id}`, type: "group", label: byId.get(id)!.title, ...at(id) } : { id: `n${id}`, type: "file", file: paths.get(id) ?? byId.get(id)!.path, ...at(id) },
    );
    const here = new Set(inside);
    const edges: Record<string, unknown>[] = [];
    for (const id of inside) {
      const fm = parseFrontmatter(byId.get(id)!.content).data;
      for (const [key, value] of Object.entries(fm)) {
        const first = key.toLowerCase().replace(/[\s_]+/g, "-") === "part-of" ? 1 : 0; // its first part-of is the box it's drawn in
        const targets = (Array.isArray(value) ? value : [value]).flatMap((v) => linkTargets(v)).slice(first);
        for (const t of targets) {
          const to = byTitle.get(normaliseTarget(t).toLowerCase());
          if (to !== undefined && here.has(to) && to !== id) edges.push({ id: `e${edges.length}`, fromNode: `n${id}`, toNode: `n${to}`, label: key });
        }
      }
    }
    out.push({ root, title: byId.get(root)!.title, nodes, edges });
  }
  return out;
}

/** The file name a box's board has. */
export const boxBoardName = (title: string) => `${safe(title)}.canvas`;

/** One JSON Canvas board per top-level box (F42 step 7), so a collection still opens as boards in
 *  Obsidian. Each is marked as made from a box, so importing it back doesn't make the box twice. */
export function boxCanvases(notes: TreeNote[], paths: Map<number, string>, saved: Map<number, { ord: number | null; x: number | null; y: number | null }>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const b of boxCanvasList(notes, paths, saved)) out[boxBoardName(b.title)] = JSON.stringify({ nodes: b.nodes, edges: b.edges, commonplace: { box: b.title } }, null, "\t");
  return out;
}

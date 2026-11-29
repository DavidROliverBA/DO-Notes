// The explorer (F42 step 1): notes placed by their relationships instead of folders. A
// relationship is a property whose value links another note (`part-of: [[Kitchen]]`); the graph
// (src/graph.ts) already lists them as labelled edges. Which end sits under which comes from the
// kind (`nestsHow` in src/relationships.ts): the note that names the other sits under it, container
// kinds (`has-part`) the other way round, and symmetric kinds (`relates-to`) don't nest. A note
// under two things shows under both; its first place is its part-of parent if it has one.
// Shared with the browser: no server imports.

import { kebabId } from "./aixfId";
import { isCanvasPath } from "./canvas";
import { DAILY } from "./graphParts";
import { type Kind, nestsHow, phraseNamed, RELATIONSHIPS_NOTE } from "./relationships";

export interface ExplorerNote {
  id: number;
  title: string;
  path: string;
}

export interface ExplorerEdge {
  source: number;
  target: number;
  /** The property (or properties, joined with ", ") the link is written in; null for a link in
   *  the text, which places nothing. */
  label: string | null;
}

/** One kind of child under a note: "Parts", "Depended on by"… */
export interface Group {
  /** The heading, shown when a note has more than one group. */
  name: string;
  /** The kind, as a property key would say it (`part-of`). */
  rel: string;
  ids: number[];
}

export interface Explorer {
  /** Notes nothing places under anything else, that have something under them. */
  roots: number[];
  /** A note's children, grouped by kind, Parts first. */
  children: Map<number, Group[]>;
  /** A note's first place (when it has more than one, the others say "also under" it). */
  primary: Map<number, number>;
  /** Every place a note has. */
  parents: Map<number, number[]>;
  /** In no place and with nothing under them, outside the lenses: the to-file list. */
  loose: number[];
  /** Boards (`.canvas` notes), wherever they're kept (F43). */
  boards: number[];
  daily: number[];
  inbox: number[];
  templates: number[];
}

/** Notes the app keeps as places, not in the tree: type definitions and the list of kinds. */
export const isSystemNote = (path: string) => /^Types\//i.test(path) || path.toLowerCase() === RELATIONSHIPS_NOTE.toLowerCase();
const isInbox = (path: string) => /^Inbox\//i.test(path);
const isTemplate = (path: string) => /^Templates\//i.test(path);

const PARTS = "Parts";

/** The heading for children placed by this kind, read from the parent's side. */
function groupName(k: Kind, reversed: boolean): string {
  if (k.rel === "part-of" || k.rel === "has-part") return PARTS;
  return reversed ? k.label : k.inverse;
}

/** A property that isn't a known kind still places notes ("any relationship"), named by its key. */
function adHoc(key: string): Kind {
  const label = key.trim();
  return { rel: kebabId(label), label, inverse: label[0] ? label[0].toUpperCase() + label.slice(1) : label, hint: "", source: "own", nests: "yes" };
}

export function buildExplorer(notes: ExplorerNote[], edges: ExplorerEdge[], kinds: Kind[]): Explorer {
  const byId = new Map(notes.map((n) => [n.id, n]));
  const title = (id: number) => byId.get(id)?.title ?? "";
  const shown = (id: number) => {
    const n = byId.get(id);
    return !!n && !isSystemNote(n.path);
  };
  // parent → kind → children
  const under = new Map<number, Map<string, { name: string; rel: string; ids: Set<number> }>>();
  const parents = new Map<number, Map<number, string>>(); // child → parent → rel
  const place = (parent: number, child: number, k: Kind, reversed: boolean) => {
    if (parent === child || !shown(parent) || !shown(child)) return;
    const name = groupName(k, reversed);
    const key = name === PARTS ? "part-of" : `${k.rel}${reversed ? ":r" : ""}`;
    const groups = under.get(parent) ?? new Map();
    const g = groups.get(key) ?? { name, rel: name === PARTS ? "part-of" : k.rel, ids: new Set<number>() };
    g.ids.add(child);
    groups.set(key, g);
    under.set(parent, groups);
    const ps = parents.get(child) ?? new Map<number, string>();
    if (!ps.has(parent) || g.rel === "part-of") ps.set(parent, g.rel);
    parents.set(child, ps);
  };
  for (const e of edges) {
    if (!e.label) continue;
    for (const key of e.label.split(", ")) {
      const found = phraseNamed(kinds, key);
      const kind = found?.kind ?? adHoc(key);
      // Written backwards (`has-part`'s other name in the other note): the subject is the target.
      const [subject, object] = found?.back ? [e.target, e.source] : [e.source, e.target];
      const how = nestsHow(kind);
      if (how === "no") continue;
      if (how === "yes") place(object, subject, kind, false);
      else place(subject, object, kind, true);
    }
  }

  const byTitle = (a: number, b: number) => title(a).localeCompare(title(b)) || a - b;
  const children = new Map<number, Group[]>();
  for (const [parent, groups] of under) {
    const list = [...groups.values()].map((g) => ({ name: g.name, rel: g.rel, ids: [...g.ids].sort(byTitle) }));
    list.sort((a, b) => Number(b.name === PARTS) - Number(a.name === PARTS) || a.name.localeCompare(b.name));
    children.set(parent, list);
  }
  const primary = new Map<number, number>();
  const parentList = new Map<number, number[]>();
  for (const [child, ps] of parents) {
    const list = [...ps.keys()].sort((a, b) => Number(ps.get(b) === "part-of") - Number(ps.get(a) === "part-of") || byTitle(a, b));
    parentList.set(child, list);
    primary.set(child, list[0]!);
  }

  // Roots: placed nothing under anything. Then, so a ring of notes (A in B in A) isn't lost, the
  // first note of anything still unreached.
  const roots = [...under.keys()].filter((id) => !parents.has(id)).sort(byTitle);
  const reached = new Set<number>();
  const walk = (id: number) => {
    if (reached.has(id)) return;
    reached.add(id);
    for (const g of children.get(id) ?? []) g.ids.forEach(walk);
  };
  roots.forEach(walk);
  for (const id of [...under.keys()].sort(byTitle)) {
    if (reached.has(id)) continue;
    roots.push(id);
    walk(id);
  }

  const placed = (id: number) => under.has(id) || parents.has(id);
  const rest = notes.filter((n) => !isSystemNote(n.path) && !placed(n.id));
  const ids = (list: ExplorerNote[]) => list.map((n) => n.id).sort(byTitle);
  return {
    roots,
    children,
    primary,
    parents: parentList,
    boards: ids(notes.filter((n) => isCanvasPath(n.path))),
    daily: ids(notes.filter((n) => DAILY.test(n.path))).reverse(),
    inbox: ids(notes.filter((n) => isInbox(n.path) && !isSystemNote(n.path))),
    templates: ids(notes.filter((n) => isTemplate(n.path))),
    loose: ids(rest.filter((n) => !isCanvasPath(n.path) && !DAILY.test(n.path) && !isInbox(n.path) && !isTemplate(n.path))),
  };
}

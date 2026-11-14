// The map (F42 step 3): the explorer's tree drawn as areas you can find your way round. A note
// with notes in it is a box round them; a note in two places is drawn in its first and joined to
// the other by a line; other relationships are lines whose pattern and end mark say the kind.
// Arrange on (each box lays out what it holds, and the rest slide aside while you drag) or off
// (things stay where they're dropped); ⇶ Tidy lays everything out as Floe does (ELK). Dragging a
// note into a box puts it there (writes its part-of, web/lib/placing.ts); ⌥ also puts it there;
// the tray takes it out. Order and positions are view state, kept per collection (src/map.ts).
// On a phone the map is look-only: pan and pinch. Step 6: a box opens as a map of its own
// (?box=), others' moves arrive live (the "map.changed" event), moves made offline wait on the
// device and go when it's back, "Relationships here" says every line as a sentence, Relate to…
// and Tidy from here work from the keyboard, and a small map in the corner shows where you are.

import { useEffect, useMemo, useRef, useState } from "react";
import { buildExplorer, type ExplorerEdge, isSystemNote } from "../../src/explorer";
import { DAILY } from "../../src/graphParts";
import { type Kind, nestsHow, phraseNamed } from "../../src/relationships";
import { api, type NoteSummary } from "../lib/api";
import type { GraphType } from "../lib/graph";
import { emojiIcon } from "../lib/look";
import { MAP_SELECT, MAP_SELECTED } from "../lib/mapBus";
import { arranged, buildModel, CH, CW, depth, dropTarget, free, HEAD, inside, isBox, kidsOf, type Layout, lineFor, type MapModel, noteAt, orderAt, PAD, type Rect, rounded, route, type Shape, strays, subtree, tops } from "../lib/mapLayout";
import { placeNote } from "../lib/placing";
import { editRelations, linkFor } from "../lib/relations";
import { provide } from "../lib/commands";
import { currentSearch, navigate, noteUrl } from "../lib/router";
import { useNarrow } from "../lib/useNarrow";
import { Icon } from "../ui/Icon";
import { MenuPopover } from "../ui/Menu";
import { Modal } from "../ui/Modal";
import { PanelToggle } from "../ui/PanelToggle";
import { chooseDialog, promptDialog, toast, toastError } from "../ui/overlays";
import { useGraphData } from "./Graph";

interface Props {
  vaultId: number;
  notes: NoteSummary[];
  canWrite: boolean;
  leftOpen: boolean;
  onToggleLeft: () => void;
}

type Saved = Map<number, { ord: number | null; x: number | null; y: number | null }>;
interface LineKind {
  rel: string;
  label: string;
}
/** One line: from the note that says it to the other, or a second place. */
interface Line {
  from: number;
  to: number;
  rel: string;
  label: string;
}

const SHAPES: { id: Shape; label: string }[] = [
  { id: "curved", label: "Curved" },
  { id: "straight", label: "Straight" },
  { id: "elbow", label: "Right angles" },
];
const ROOT_COLOURS = ["--tc-blue", "--tc-green", "--tc-purple", "--tc-orange", "--tc-cyan", "--tc-pink"];
const FLOE = { NODE_SEP: 50, LAYER_SEP: 90 };

const loadJSON = <T,>(key: string, fallback: T): T => {
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(key) ?? "{}") };
  } catch {
    return fallback;
  }
};


/** The box the map is opened at (?box=<note id>), kept up to date as the app navigates. */
function useBox(): number | null {
  const read = () => {
    const b = Number(new URLSearchParams(currentSearch()).get("box"));
    return Number.isInteger(b) && b > 0 ? b : null;
  };
  const [box, setBox] = useState(read);
  useEffect(() => {
    const on = () => setBox(read());
    window.addEventListener("cp:navigate", on);
    window.addEventListener("popstate", on);
    return () => (window.removeEventListener("cp:navigate", on), window.removeEventListener("popstate", on));
  }, []);
  return box;
}

const KINDS_TO_RELATE = [
  { rel: "part-of", label: "Part of" },
  { rel: "depends-on", label: "Depends on" },
  { rel: "references", label: "References" },
  { rel: "relates-to", label: "Relates to" },
];

export function MapView(p: Props) {
  const narrow = useNarrow();
  const boxId = useBox();
  const [listing, setListing] = useState(false);
  const canEdit = p.canWrite && !narrow;
  const graph = useGraphData(p.vaultId, p.notes);
  const [kinds, setKinds] = useState<Kind[] | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [arrange, setArrangeState] = useState(() => localStorage.getItem(`cp:map:arrange:${p.vaultId}`) !== "off");
  const [lines, setLinesState] = useState(() => loadJSON<{ shape: Shape; hidden: string[] }>("cp:map:lines", { shape: "curved", hidden: ["link"] }));
  const [view, setView] = useState({ tx: 40, ty: 40, k: 1 });
  const [sel, setSel] = useState<number | null>(null);
  const [multi, setMulti] = useState<Set<number>>(new Set());
  const [drag, setDrag] = useState<{ id: number; dx: number; dy: number; drop: number | "strip" | null; tip: string; cx: number; cy: number; alt: boolean } | null>(null);
  const [linking, setLinking] = useState<{ from: number; x: number; y: number; over: number | null } | null>(null);
  const [menu, setMenu] = useState<{ kind: "lines" | "tidy" | "link"; anchor: Element; from?: number; to?: number } | null>(null);
  const [routes, setRoutes] = useState<{ sig: string; routes: Record<string, [number, number][]> } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const fitted = useRef(false);

  const loadSaved = () =>
    api<{ items: { note: number; ord: number | null; x: number | null; y: number | null }[] }>(`/vaults/${p.vaultId}/map`)
      .then((r) => setSaved(new Map(r.items.map((i) => [i.note, { ord: i.ord, x: i.x, y: i.y }]))))
      .catch(toastError);
  // Moves made somewhere else (or by someone else) arrive live.
  useEffect(() => {
    const on = () => void loadSaved();
    window.addEventListener("cp:map-changed", on);
    return () => window.removeEventListener("cp:map-changed", on);
  }, [p.vaultId]);
  // Moves made offline wait on this device and go when it's back.
  const pendingKey = `cp:map:pending:${p.vaultId}`;
  const flush = async () => {
    const items = JSON.parse(localStorage.getItem(pendingKey) ?? "[]");
    if (!items.length) return;
    try {
      await api(`/vaults/${p.vaultId}/map`, { method: "PUT", body: { items } });
      localStorage.removeItem(pendingKey);
    } catch {}
  };
  useEffect(() => {
    void flush();
    const on = () => void flush();
    window.addEventListener("online", on);
    return () => window.removeEventListener("online", on);
  }, [p.vaultId]);
  useEffect(() => {
    setSaved(null);
    fitted.current = false;
    void loadSaved();
    api<{ kinds: Kind[] }>(`/vaults/${p.vaultId}/relationships`).then((r) => setKinds(r.kinds), toastError);
  }, [p.vaultId]);

  const byId = useMemo(() => new Map(p.notes.map((n) => [n.id, n])), [p.notes]);
  const title = (id: number) => byId.get(id)?.title ?? "";
  const types = useMemo(() => new Map((graph?.types ?? []).map((t: GraphType) => [t.name.toLowerCase(), t])), [graph]);
  const typeOf = (id: number) => {
    const t = byId.get(id)?.type;
    return t ? types.get(t.toLowerCase()) : undefined;
  };

  // ── the model ─────────────────────────────────────────────────────────────────────────────
  const ready = graph && kinds && saved;
  const tree = useMemo(() => (graph && kinds ? buildExplorer(p.notes, graph.edges as ExplorerEdge[], kinds) : null), [p.notes, graph, kinds]);
  const allIds = useMemo(() => p.notes.filter((n) => /\.md$/i.test(n.path) && !isSystemNote(n.path) && !DAILY.test(n.path)).map((n) => n.id), [p.notes]);
  // Opened at a box: only it and what's inside it, the box on top.
  const ids = useMemo(() => (tree && boxId !== null && allIds.includes(boxId) ? [...subtree(buildModel(allIds, tree.primary, new Map(), title), boxId)] : allIds), [allIds, tree, boxId]);
  const model: MapModel | null = useMemo(() => (tree && saved ? buildModel(ids, tree.primary, saved, title) : null), [tree, saved, ids]);
  useEffect(() => void (fitted.current = false), [boxId]);
  const layoutOf = (m: MapModel) => (arrange ? arranged(m, narrow) : free(m, narrow));
  const base: Layout | null = useMemo(() => (model ? layoutOf(model) : null), [model, arrange, narrow]);

  // Every line: relationships that aren't the box something is drawn in, and second places.
  const allLines: Line[] = useMemo(() => {
    if (!graph || !kinds || !model) return [];
    const out: Line[] = [];
    const seen = new Set<string>();
    const add = (l: Line) => {
      const k = `${l.from} ${l.to} ${l.rel}`;
      if (!seen.has(k) && l.from !== l.to && model.parent.has(l.from) && model.parent.has(l.to)) (seen.add(k), out.push(l));
    };
    for (const e of graph.edges) {
      if (!e.label) {
        add({ from: e.source, to: e.target, rel: "link", label: "Links to" });
        continue;
      }
      for (const key of e.label.split(", ")) {
        const found = phraseNamed(kinds, key);
        const k = found?.kind;
        const [from, to] = found?.back ? [e.target, e.source] : [e.source, e.target];
        const rel = k?.rel ?? key;
        // The box it's drawn in already says this one.
        const how = k ? nestsHow(k) : "yes";
        if ((how === "yes" && model.parent.get(from) === to) || (how === "reversed" && model.parent.get(to) === from)) continue;
        add({ from, to, rel: rel === "has-part" ? "part-of" : rel, label: rel === "part-of" || rel === "has-part" ? "Also in" : (k?.label ?? key) });
      }
    }
    return out;
  }, [graph, kinds, model]);
  const lineKinds: LineKind[] = useMemo(() => {
    const m = new Map<string, string>();
    for (const l of allLines) if (!m.has(l.rel)) m.set(l.rel, l.label);
    return [...m].map(([rel, label]) => ({ rel, label })).sort((a, b) => (a.rel === "link" ? 1 : b.rel === "link" ? -1 : a.label.localeCompare(b.label)));
  }, [allLines]);
  const relList = lineKinds.map((k) => k.rel);

  // ── while dragging: where things would be if it were dropped now ──────────────────────────
  const preview: Layout | null = useMemo(() => {
    if (!drag || !model || !arrange) return null;
    const target = drag.drop === "strip" ? null : drag.drop;
    if (drag.alt) return null;
    const m: MapModel = { ...model, parent: new Map(model.parent), order: new Map(model.order) };
    m.parent.set(drag.id, target ?? null);
    const sibs = target != null ? kidsOf(m, target) : isBox(m, drag.id) ? tops(m) : strays(m);
    const at = { x: (drag.cx - view.tx) / view.k, y: (drag.cy - view.ty) / view.k };
    orderAt(base!, sibs, drag.id, at.x, at.y).forEach((k, i) => m.order.set(k, i));
    return arranged(m, narrow);
  }, [drag?.drop, drag?.alt, drag && Math.round(drag.cx / 30), drag && Math.round(drag.cy / 30), model, arrange]);

  const moving = useMemo(() => (drag && model ? subtree(model, drag.id) : new Set<number>()), [drag?.id, model]);
  const rectOf = (id: number): Rect | undefined => {
    const r = moving.has(id) || !preview ? base?.R.get(id) : (preview.R.get(id) ?? base?.R.get(id));
    if (!r) return r;
    return drag && moving.has(id) ? { ...r, x: r.x + drag.dx, y: r.y + drag.dy } : r;
  };
  const strip = (preview ?? base)?.strip ?? null;

  // ── fit and zoom ──────────────────────────────────────────────────────────────────────────
  const fitTo = (rs: Rect[], maxK = 1) => {
    const el = box.current;
    if (!el || !rs.length) return;
    const x1 = Math.min(...rs.map((r) => r.x));
    const y1 = Math.min(...rs.map((r) => r.y));
    const x2 = Math.max(...rs.map((r) => r.x + r.w));
    const y2 = Math.max(...rs.map((r) => r.y + r.h));
    const W = el.clientWidth;
    const H = el.clientHeight;
    const k = Math.max(0.3, Math.min(maxK, (W - 80) / Math.max(1, x2 - x1), (H - 120) / Math.max(1, y2 - y1)));
    setView({ k, tx: (W - (x2 - x1) * k) / 2 - x1 * k, ty: Math.max(20, (H - (y2 - y1) * k) / 2 - y1 * k) });
  };
  const fitAll = () => base && fitTo([...base.R.values(), ...(base.strip ? [base.strip] : [])]);
  useEffect(() => {
    if (base && !fitted.current && base.R.size) {
      fitted.current = true;
      if (narrow) setView({ k: 0.85, tx: 12, ty: 12 });
      else fitAll();
    }
  }, [base]);
  const zoomBy = (f: number) => {
    const el = box.current!;
    const cx = el.clientWidth / 2;
    const cy = el.clientHeight / 2;
    setView((v) => {
      const k = Math.min(2.5, Math.max(0.3, v.k * f));
      return { k, tx: cx - (cx - v.tx) * (k / v.k), ty: cy - (cy - v.ty) * (k / v.k) };
    });
  };
  /** Bring a note into view with the smallest move. */
  const reveal = (id: number) => {
    const r = base?.R.get(id);
    const el = box.current;
    if (!r || !el) return;
    setView((v) => {
      const l = r.x * v.k + v.tx;
      const t = r.y * v.k + v.ty;
      const rr = l + r.w * v.k;
      const b = t + r.h * v.k;
      const W = el.clientWidth;
      const H = el.clientHeight;
      return { ...v, tx: v.tx + (l < 40 ? 40 - l : rr > W - 40 ? Math.max(40 - l, W - 40 - rr) : 0), ty: v.ty + (t < 40 ? 40 - t : b > H - 40 ? Math.max(40 - t, H - 40 - b) : 0) };
    });
  };

  // The explorer and the map follow each other.
  const select = (id: number | null) => {
    setSel(id);
    window.dispatchEvent(new CustomEvent(MAP_SELECTED, { detail: id }));
  };
  useEffect(() => {
    const on = (e: Event) => {
      const id = (e as CustomEvent<number>).detail;
      setSel(id);
      reveal(id);
    };
    window.addEventListener(MAP_SELECT, on);
    return () => window.removeEventListener(MAP_SELECT, on);
  });
  useEffect(() => () => void window.dispatchEvent(new CustomEvent(MAP_SELECTED, { detail: null })), []);

  // ── saving ────────────────────────────────────────────────────────────────────────────────
  async function saveLayout(items: { note: number; ord?: number | null; x?: number | null; y?: number | null }[]) {
    if (!items.length) return;
    setSaved((s) => {
      const next = new Map(s ?? []);
      for (const i of items) {
        const had = next.get(i.note) ?? { ord: null, x: null, y: null };
        next.set(i.note, { ord: i.ord !== undefined ? i.ord : had.ord, x: i.x !== undefined ? i.x : had.x, y: i.y !== undefined ? i.y : had.y });
      }
      return next;
    });
    await api(`/vaults/${p.vaultId}/map`, { method: "PUT", body: { items } }).catch((e) => {
      if (e?.status !== 0) return toastError(e);
      const had = JSON.parse(localStorage.getItem(pendingKey) ?? "[]");
      localStorage.setItem(pendingKey, JSON.stringify([...had, ...items]));
      toast("You're offline: the map keeps these moves on this device and sends them when you're back");
    });
  }
  const snapshot = (ids: Iterable<number>) => [...ids].map((note) => ({ note, ...(saved?.get(note) ?? { ord: null, x: null, y: null }) }));

  function setArrange(on: boolean) {
    if (!base || on === arrange) return;
    const L = base;
    if (on) {
      // Order each box's notes by where they are now, reading left to right, top to bottom.
      const order = [...L.R.keys()].sort((a, b) => Math.round(L.R.get(a)!.y / 40) - Math.round(L.R.get(b)!.y / 40) || L.R.get(a)!.x - L.R.get(b)!.x);
      void saveLayout(order.map((note, i) => ({ note, ord: i })));
    } else void saveLayout([...L.R].filter(([, r]) => !r.area).map(([note, r]) => ({ note, x: r.x, y: r.y })));
    setArrangeState(on);
    localStorage.setItem(`cp:map:arrange:${p.vaultId}`, on ? "on" : "off");
    toast(on ? "Arrange on: boxes arrange themselves and make room as you drag" : "Arrange off: notes and boxes stay where you put them");
  }
  const setLines = (next: typeof lines) => {
    setLinesState(next);
    localStorage.setItem("cp:map:lines", JSON.stringify(next));
  };

  // ── moving ────────────────────────────────────────────────────────────────────────────────
  async function drop(id: number, target: number | "strip" | null, alt: boolean, dx: number, dy: number, at: { x: number; y: number }) {
    if (!model || !base) return;
    const child = byId.get(id);
    if (!child) return;
    const to = target === "strip" ? null : target;
    const cur = model.parent.get(id) ?? null;
    if (to !== null && subtree(model, id).has(to)) return toast(`Can't put “${child.title}” inside itself`);
    const before = snapshot(subtree(model, id));
    let undoPlace: false | (() => Promise<void>) = false;
    try {
      if (alt ? to !== null && to !== cur : to !== cur) undoPlace = await placeNote(p.vaultId, p.notes, child, to === null ? null : byId.get(to)!, alt);
      if (arrange && !alt) {
        const m: MapModel = { ...model, parent: new Map(model.parent) };
        m.parent.set(id, to);
        const sibs = to !== null ? kidsOf(m, to) : isBox(m, id) ? tops(m) : strays(m);
        const list = orderAt(base, sibs, id, at.x, at.y);
        before.push(...snapshot(list.filter((k) => k !== id)));
        await saveLayout(list.map((note, i) => ({ note, ord: i })));
      } else if (!arrange && !alt) {
        let ox = dx;
        let oy = dy;
        // Into a single note: tuck it just inside, so the note becomes a box round it.
        if (to !== null && !base.R.get(to)!.area) {
          const r = base.R.get(id)!;
          const t = base.R.get(to)!;
          ox = t.x + PAD - r.x;
          oy = t.y + HEAD + PAD - r.y;
        }
        const items = [...subtree(model, id)].map((k) => {
          const r = base.R.get(k)!;
          return { note: k, x: r.x + ox, y: r.y + oy };
        });
        await saveLayout(items);
      }
    } catch (e) {
      return toastError(e);
    }
    const said = alt && to !== null ? `“${child.title}” is now in ${title(to)} too` : to === cur ? `Moved “${child.title}”` : to !== null ? `Moved “${child.title}” into ${title(to)}` : `Took “${child.title}” out of ${cur !== null ? title(cur) : "its place"}`;
    toast(said, {
      undo: async () => {
        if (undoPlace) await undoPlace();
        await saveLayout(before);
      },
    });
  }

  async function link(from: number, to: number, rel: string) {
    const a = byId.get(from);
    const b = byId.get(to);
    if (!a || !b) return;
    try {
      const undo = await editRelations(p.vaultId, [{ note: from, key: rel, add: linkFor(b, p.notes) }]);
      if (!undo) return;
      const k = kinds?.find((x) => x.rel === rel);
      toast(`“${a.title}” ${(k?.label ?? rel).toLowerCase()} ${b.title}`, { undo });
    } catch (e) {
      toastError(e);
    }
  }

  async function group() {
    if (!model || multi.size < 2) return;
    const chosen = [...multi];
    const name = await promptDialog({ title: `Group ${chosen.length} notes`, message: "A new note that holds them", label: "Name", value: "New group", action: "Group" });
    if (!name) return;
    const parents = chosen.map((i) => model.parent.get(i) ?? null);
    const common = parents.every((x) => x === parents[0]) ? parents[0]! : null;
    try {
      let path = `${name.replace(/[/\\]/g, "-")}.md`;
      for (let i = 2; p.notes.some((n) => n.path.toLowerCase() === path.toLowerCase()); i++) path = `${name} ${i}.md`;
      const parent = common !== null ? byId.get(common) : null;
      const hub = await api<NoteSummary>(`/vaults/${p.vaultId}/notes`, { body: { path, content: `${parent ? `---\npart-of: "${linkFor(parent, p.notes)}"\n---\n` : ""}# ${name}\n` } });
      const all = [...p.notes, hub];
      const undos: (() => Promise<void>)[] = [];
      for (const i of chosen) {
        const u = await placeNote(p.vaultId, all, byId.get(i)!, hub);
        if (u) undos.push(u);
      }
      setMulti(new Set());
      select(hub.id);
      toast(`Grouped ${chosen.length} notes into “${name}”`, {
        undo: async () => {
          for (const u of undos.reverse()) await u();
          await api(`/vaults/${p.vaultId}/notes/${hub.id}`, { method: "DELETE" });
        },
      });
    } catch (e) {
      toastError(e);
    }
  }

  // ── Tidy, as Floe does it (ELK's layered layout) ──────────────────────────────────────────
  const posSig = (L: Layout | null) => (L ? [...L.R].map(([id, r]) => `${id}:${Math.round(r.x)},${Math.round(r.y)}`).join("|") : "");
  async function tidy(direction: "RIGHT" | "DOWN") {
    if (!model || !base) return;
    const { default: ELK } = await import("elkjs/lib/elk.bundled.js");
    const group = { "elk.algorithm": "layered", "elk.direction": direction, "elk.padding": `[top=${HEAD + PAD},left=${PAD},bottom=${PAD},right=${PAD}]`, "elk.spacing.nodeNode": String(FLOE.NODE_SEP), "elk.layered.spacing.nodeNodeBetweenLayers": String(FLOE.LAYER_SEP) };
    type N = { id: string; width?: number; height?: number; layoutOptions?: Record<string, string>; children?: N[] };
    const node = (id: number, seen = new Set<number>()): N => {
      const kids = seen.has(id) ? [] : kidsOf(model, id);
      return kids.length ? { id: `n${id}`, layoutOptions: group, children: kids.map((k) => node(k, new Set([...seen, id]))) } : { id: `n${id}`, width: CW, height: CH };
    };
    const shown = allLines.filter((l) => !lines.hidden.includes(l.rel) && !subtree(model, l.from).has(l.to) && !subtree(model, l.to).has(l.from));
    const graphIn = {
      id: "root",
      layoutOptions: { ...group, "elk.padding": "[top=0,left=0,bottom=0,right=0]", "elk.edgeRouting": "ORTHOGONAL", "elk.hierarchyHandling": "INCLUDE_CHILDREN", "elk.json.edgeCoords": "ROOT", "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP", "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF", "elk.spacing.edgeNode": "28", "elk.spacing.edgeEdge": "20" },
      children: [...tops(model), ...strays(model)].map((id) => node(id)),
      edges: shown.map((l) => ({ id: `${l.from}-${l.to}-${l.rel}`, sources: [`n${l.from}`], targets: [`n${l.to}`] })),
    };
    let out: any;
    try {
      out = await new ELK().layout(graphIn as never);
    } catch (e) {
      return toast(`Tidy didn't work: ${e instanceof Error ? e.message : String(e)}`, { tone: "error" });
    }
    const before = snapshot(model.ids);
    const items: { note: number; x: number; y: number }[] = [];
    (function walk(n: any, ox: number, oy: number) {
      for (const c of n.children ?? []) {
        const x = ox + (c.x ?? 0);
        const y = oy + (c.y ?? 0);
        if (!c.children?.length) items.push({ note: Number(c.id.slice(1)), x, y });
        walk(c, x, y);
      }
    })(out, 0, 0);
    const got: Record<string, [number, number][]> = {};
    (function collect(n: any) {
      for (const e of n.edges ?? []) {
        const s = e.sections?.[0];
        if (s) got[e.id] = [s.startPoint, ...(s.bendPoints ?? []), s.endPoint].map((q: { x: number; y: number }) => [q.x, q.y]);
      }
      for (const c of n.children ?? []) collect(c);
    })(out);
    setArrangeState(false);
    localStorage.setItem(`cp:map:arrange:${p.vaultId}`, "off");
    await saveLayout(items);
    const m: MapModel = { ...model, pos: new Map(items.map((i) => [i.note, { x: i.x, y: i.y }])) };
    const L = free(m, narrow);
    setRoutes({ sig: posSig(L), routes: got });
    fitTo([...L.R.values()]);
    toast(`Tidied ${direction === "RIGHT" ? "left to right" : "top to bottom"}`, { undo: () => saveLayout(before) });
  }

  /** Tidy from one note: the notes joined to it, laid out to the right of it (Floe's layout). */
  async function tidyHere(id: number) {
    if (!model || !base) return;
    const near = new Set<number>([id]);
    for (const l of allLines) {
      if (l.from === id) near.add(l.to);
      if (l.to === id) near.add(l.from);
    }
    for (const k of kidsOf(model, id)) near.add(k);
    const nodes = [...near].filter((n) => n === id || !isBox(model, n));
    if (nodes.length < 2) return toast(`Nothing is joined to “${title(id)}” yet`);
    const { default: ELK } = await import("elkjs/lib/elk.bundled.js");
    const edges = allLines.filter((l) => nodes.includes(l.from) && nodes.includes(l.to) && l.from !== l.to).map((l, i) => ({ id: `e${i}`, sources: [`n${l.from}`], targets: [`n${l.to}`] }));
    for (const k of kidsOf(model, id)) if (nodes.includes(k)) edges.push({ id: `k${k}`, sources: [`n${id}`], targets: [`n${k}`] });
    const out: any = await new ELK().layout({ id: "root", layoutOptions: { "elk.algorithm": "layered", "elk.direction": "RIGHT", "elk.spacing.nodeNode": String(FLOE.NODE_SEP), "elk.layered.spacing.nodeNodeBetweenLayers": String(FLOE.LAYER_SEP) }, children: nodes.map((n) => ({ id: `n${n}`, width: CW, height: CH })), edges } as never);
    const at = base.R.get(id)!;
    const me = out.children.find((c: { id: string }) => c.id === `n${id}`);
    const before = snapshot(nodes);
    const items = out.children.filter((c: { id: string }) => Number(c.id.slice(1)) !== id || !isBox(model, id)).map((c: { id: string; x: number; y: number }) => ({ note: Number(c.id.slice(1)), x: at.x + c.x - me.x, y: at.y + c.y - me.y }));
    if (arrange) (setArrangeState(false), localStorage.setItem(`cp:map:arrange:${p.vaultId}`, "off"), await saveLayout([...base.R].filter(([, r]) => !r.area).map(([note, r]) => ({ note, x: r.x, y: r.y }))));
    await saveLayout(items);
    toast(`Laid out what's joined to “${title(id)}”`, { undo: () => saveLayout(before) });
  }

  async function relateTo(from: number) {
    const options = p.notes.filter((n) => n.id !== from && model?.parent.has(n.id)).sort((a, b) => a.title.localeCompare(b.title)).map((n) => ({ value: String(n.id), label: n.title, hint: n.type ?? undefined }));
    const to = await chooseDialog({ title: `Relate “${title(from)}” to…`, options, placeholder: "Find a note…", empty: "No note by that name" });
    if (!to) return;
    const rel = await chooseDialog({ title: `“${title(from)}” … “${title(Number(to))}”`, options: KINDS_TO_RELATE.map((k) => ({ value: k.rel, label: k.label })), placeholder: "Which relationship?" });
    if (rel) await link(from, Number(to), rel);
  }

  // What the map can do from ⌘K.
  useEffect(() => {
    provide("map", {
      listRelationships: () => setListing(true),
      selected: sel !== null ? title(sel) : null,
      relateTo: () => sel !== null && void relateTo(sel),
      tidyHere: () => sel !== null && void tidyHere(sel),
      openAsMap: sel !== null && model && isBox(model, sel) ? () => navigate(`/v/${p.vaultId}/map?box=${sel}`) : null,
    });
  });
  useEffect(() => () => provide("map", null), []);

  // ── pointer: pan, pinch, drag, link ───────────────────────────────────────────────────────
  const press = useRef<any>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dwell = useRef<{ id: number | null; timer?: ReturnType<typeof setTimeout>; on: boolean }>({ id: null, on: false });
  const local = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    return { cx: e.clientX - r.left, cy: e.clientY - r.top };
  };
  const toWorld = (cx: number, cy: number) => ({ x: (cx - view.tx) / view.k, y: (cy - view.ty) / view.k });

  function aim(id: number, x: number, y: number, alt: boolean): { drop: number | "strip" | null; tip: string } {
    const m = model!;
    const L = base!;
    const skip = subtree(m, id);
    const boxy = isBox(m, id);
    const cur = m.parent.get(id) ?? null;
    // Hold over a note for half a second to put it inside (as Finder opens a folder).
    let hover: number | null = null;
    let bd = -1;
    for (const [k, r] of L.R) {
      if (skip.has(k) || !inside(r, x, y) || (!boxy && r.area) || k === cur) continue;
      const d = depth(m, k) * 2 + (r.area ? 0 : 1);
      if (d > bd) (bd = d), (hover = k);
    }
    if (hover !== dwell.current.id) {
      clearTimeout(dwell.current.timer);
      dwell.current = { id: hover, on: false };
      if (hover !== null) dwell.current.timer = setTimeout(() => ((dwell.current.on = true), setDrag((d) => (d ? { ...d, ...aim(d.id, x, y, d.alt) } : d))), 500);
    }
    let drop: number | "strip" | null;
    if (dwell.current.on && hover !== null) drop = hover;
    else if (boxy) drop = cur !== null && inside(L.R.get(cur)!, x, y) ? cur : null;
    else drop = dropTarget(m, L, x, y, skip);
    const t = (n: number) => title(n);
    const tip =
      drop === "strip" || drop === null
        ? cur !== null
          ? alt
            ? ""
            : `Take out of ${t(cur)}`
          : boxy
            ? "Move here · hold over a box to put it inside"
            : "Move here"
        : drop === cur && !alt
          ? arrange
            ? "Change the order"
            : "Move here"
          : `${alt ? "Also put in" : "Put in"} ${t(drop)}`;
    return { drop, tip };
  }

  function onPointerDown(e: React.PointerEvent) {
    if (e.button !== 0 || (e.target as HTMLElement).closest(".map-ctl, .map-selbar, .map-info, .map-mini")) return;
    setMenu(null);
    const { cx, cy } = local(e);
    pointers.current.set(e.pointerId, { x: cx, y: cy });
    box.current!.setPointerCapture(e.pointerId);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      press.current = { mode: "pinch", d: Math.hypot(a!.x - b!.x, a!.y - b!.y), view, mid: { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 } };
      return;
    }
    const handle = (e.target as HTMLElement).closest<HTMLElement>("[data-handle]");
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-id]");
    if (handle && canEdit) {
      const w = toWorld(cx, cy);
      press.current = { mode: "link" };
      setLinking({ from: Number(handle.dataset.handle), x: w.x, y: w.y, over: null });
      return;
    }
    if (el) {
      press.current = { mode: "maybe", id: Number(el.dataset.id), cx, cy, shift: e.shiftKey, touch: e.pointerType !== "mouse" };
      return;
    }
    press.current = { mode: "pan", cx, cy, view, moved: false };
  }

  function onPointerMove(e: React.PointerEvent) {
    const pr = press.current;
    if (!pr) return;
    const { cx, cy } = local(e);
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: cx, y: cy });
    if (pr.mode === "pinch" && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const k = Math.min(2.5, Math.max(0.3, (pr.view.k * Math.hypot(a!.x - b!.x, a!.y - b!.y)) / pr.d));
      setView({ k, tx: pr.mid.x - (pr.mid.x - pr.view.tx) * (k / pr.view.k), ty: pr.mid.y - (pr.mid.y - pr.view.ty) * (k / pr.view.k) });
      return;
    }
    if (pr.mode === "pan") {
      if (Math.abs(cx - pr.cx) + Math.abs(cy - pr.cy) > 3) pr.moved = true;
      setView({ ...pr.view, tx: pr.view.tx + cx - pr.cx, ty: pr.view.ty + cy - pr.cy });
      return;
    }
    if (pr.mode === "link") {
      const w = toWorld(cx, cy);
      setLinking((l) => (l ? { ...l, x: w.x, y: w.y, over: noteAt(model!, base!, w.x, w.y, new Set([l.from])) } : l));
      return;
    }
    if (pr.mode === "maybe" && Math.abs(cx - pr.cx) + Math.abs(cy - pr.cy) > 4) {
      if (!canEdit || pr.touch) {
        press.current = { mode: "pan", cx: pr.cx, cy: pr.cy, view, moved: true };
        return;
      }
      pr.mode = "drag";
    }
    if (pr.mode === "drag") {
      const w = toWorld(cx, cy);
      setDrag({ id: pr.id, dx: (cx - pr.cx) / view.k, dy: (cy - pr.cy) / view.k, cx, cy, alt: e.altKey, ...aim(pr.id, w.x, w.y, e.altKey) });
    }
  }

  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    const pr = press.current;
    press.current = null;
    if (!pr) return;
    clearTimeout(dwell.current.timer);
    dwell.current = { id: null, on: false };
    if (pr.mode === "pinch") return;
    if (pr.mode === "pan") {
      if (!pr.moved) (select(null), setMulti(new Set()));
      return;
    }
    if (pr.mode === "link") {
      const l = linking;
      setLinking(null);
      const at = l && l.over !== null ? box.current?.querySelector(`[data-id="${l.over}"]`) : null;
      if (l && l.over !== null && l.over !== l.from && at) setMenu({ kind: "link", anchor: at, from: l.from, to: l.over });
      return;
    }
    if (pr.mode === "maybe") {
      if (pr.shift && canEdit) {
        const next = new Set(multi);
        next.has(pr.id) ? next.delete(pr.id) : next.add(pr.id);
        setMulti(next);
      } else (setMulti(new Set()), select(pr.id));
      return;
    }
    if (pr.mode === "drag" && drag) {
      const { cx, cy } = local(e);
      const at = toWorld(cx, cy);
      const d = drag;
      setDrag(null);
      void drop(d.id, d.drop, e.altKey, d.dx, d.dy, at);
    }
  }

  function onWheel(e: React.WheelEvent) {
    const { cx, cy } = local(e);
    if (e.ctrlKey || e.metaKey) {
      setView((v) => {
        const k = Math.min(2.5, Math.max(0.3, v.k * Math.exp(-e.deltaY * 0.01)));
        return { k, tx: cx - (cx - v.tx) * (k / v.k), ty: cy - (cy - v.ty) * (k / v.k) };
      });
    } else setView((v) => ({ ...v, tx: v.tx - e.deltaX, ty: v.ty - e.deltaY }));
  }
  // React's wheel listener is passive; stop the page scrolling under the map.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const stop = (e: WheelEvent) => e.preventDefault();
    el.addEventListener("wheel", stop, { passive: false });
    return () => el.removeEventListener("wheel", stop);
  }, [ready]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, [contenteditable]")) return;
      if ((e.metaKey || e.ctrlKey) && e.key === "g" && multi.size > 1) (e.preventDefault(), void group());
      else if (e.key === "Escape") (setMulti(new Set()), setMenu(null));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const open = (id: number) => navigate(noteUrl(p.vaultId, id));

  // ── drawing ───────────────────────────────────────────────────────────────────────────────
  if (!ready || !model || !base) {
    return (
      <div className="map-view">
        <MapHeader {...p} box={boxId !== null ? title(boxId) : null} />
        <div className="muted pad">Loading the map…</div>
      </div>
    );
  }
  const roots = tops(model);
  const colourOf = (id: number) => {
    const t = typeOf(id);
    if (t) return `var(--tc-${t.colour})`;
    let c = id;
    for (let i = 0; model.parent.get(c) != null && i < 100; i++) c = model.parent.get(c)!;
    return `var(${ROOT_COLOURS[Math.max(0, roots.indexOf(c)) % ROOT_COLOURS.length]})`;
  };
  const tidied = !arrange && !drag && routes && routes.sig === posSig(base) ? routes.routes : null;
  const ends = (id: number) => {
    const r = rectOf(id)!;
    return r.area ? { x: r.x, y: r.y, w: r.w, h: HEAD } : r;
  };
  const order = [...base.R.keys()].sort((a, b) => Number(moving.has(a)) - Number(moving.has(b)) || depth(model, a) - depth(model, b) || (base.R.get(a)!.area ? -1 : 1));
  const shownLines = allLines.filter((l) => !lines.hidden.includes(l.rel) && base.R.has(l.from) && base.R.has(l.to) && !subtree(model, l.from).has(l.to) && !subtree(model, l.to).has(l.from));
  const markers = relList.map((rel) => ({ rel, s: lineFor(rel, relList) }));
  const selected = sel !== null ? byId.get(sel) : undefined;
  const placesOf = (id: number) => (tree?.parents.get(id) ?? []).map(title);

  return (
    <div className="map-view">
      <MapHeader {...p} box={boxId !== null ? title(boxId) : null} />
      <div
        ref={box}
        className={`map-canvas${press.current?.mode === "pan" ? " panning" : ""}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        onDoubleClick={(e) => {
          const head = (e.target as HTMLElement).closest<HTMLElement>(".map-area > .map-head");
          const card = (e.target as HTMLElement).closest<HTMLElement>(".map-card");
          if (head) fitTo([base.R.get(Number(head.dataset.id))!], 1.6);
          else if (card) open(Number(card.dataset.id));
        }}
        role="application"
        aria-label="The map of this collection"
      >
        <div className="map-world" style={{ transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.k})` }}>
          {strip && (
            <div className={`map-strip${drag?.drop === "strip" ? " drop" : ""}`} style={{ left: strip.x, top: strip.y, width: strip.w, height: strip.h }}>
              <div className="map-head">
                Not in anything yet <span className="muted">drag them into an area, or ⇧-click and group</span>
              </div>
            </div>
          )}
          <svg className="map-lines" aria-hidden="true">
            <defs>
              {markers.map(({ rel, s }) => (
                <marker key={rel} id={`me-${rel}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
                  {s.end === "diamond" ? <path d="M1 5L5 1L9 5L5 9Z" fill={`var(${s.colour})`} /> : s.end === "arrow" ? <path d="M1 1L9 5L1 9Z" fill={`var(${s.colour})`} /> : s.end === "chevron" ? <path d="M2 1L8 5L2 9" fill="none" stroke={`var(${s.colour})`} strokeWidth="1.6" /> : <circle cx="5" cy="5" r="3" fill={`var(${s.colour})`} />}
                </marker>
              ))}
            </defs>
            {shownLines.map((l) => {
              const s = lineFor(l.rel, relList);
              const routed = tidied?.[`${l.from}-${l.to}-${l.rel}`];
              const r = routed ? { d: rounded(routed, 8), mx: routed[Math.floor(routed.length / 2)]![0], my: routed[Math.floor(routed.length / 2)]![1] } : route(ends(l.from), ends(l.to), lines.shape);
              const on = sel === l.from || sel === l.to;
              const c = `var(${s.colour})`;
              return (
                <g key={`${l.from}-${l.to}-${l.rel}`} className={`map-line${on ? " on" : ""}`}>
                  <title>{`${title(l.from)} ${l.label.toLowerCase()} ${title(l.to)}`}</title>
                  <path d={r.d} className="map-hit" />
                  <path d={r.d} fill="none" stroke={c} strokeWidth={on ? 2.25 : 1.5} strokeDasharray={s.dash} strokeLinecap="round" markerEnd={`url(#me-${l.rel})`} markerStart={s.start ? `url(#me-${l.rel})` : undefined} />
                  {on && (
                    <g className="map-label">
                      <rect x={r.mx - 40} y={r.my - 9} width="80" height="18" rx="9" fill="var(--bg)" stroke={c} />
                      <text x={r.mx} y={r.my + 4} fill={c} textAnchor="middle">
                        {l.label}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
            {linking && (() => {
              const r = ends(linking.from);
              return <path d={`M${r.x + r.w} ${r.y + r.h / 2}L${linking.x} ${linking.y}`} stroke="var(--accent)" strokeWidth="2" fill="none" strokeDasharray="4 3" />;
            })()}
          </svg>
          {order.map((id) => {
            const r = rectOf(id)!;
            const n = byId.get(id)!;
            const t = typeOf(id);
            const icon = emojiIcon(n.icon);
            const others = (tree?.parents.get(id) ?? []).filter((x) => x !== model.parent.get(id));
            const cls = `${drag?.drop === id || linking?.over === id ? " drop" : ""}${sel === id ? " sel" : ""}${multi.has(id) ? " multi" : ""}${moving.has(id) ? " lifted" : ""}${drag?.id === id ? " ghost" : ""}`;
            const handle = canEdit && <span className="map-handle" data-handle={id} title="Drag to another note to relate them" />;
            if (r.area) {
              return (
                <div key={`a${id}`} data-id={id} className={`map-area${cls}`} style={{ left: r.x, top: r.y, width: r.w, height: r.h, ["--c" as string]: colourOf(id) }}>
                  <div className="map-head" data-id={id}>
                    {icon ? <span>{icon}</span> : t ? <Icon name={t.icon} size={14} /> : null}
                    <span className="map-title">{n.title}</span>
                    <span className="muted">{kidsOf(model, id).length}</span>
                    {handle}
                  </div>
                </div>
              );
            }
            return (
              <div key={`c${id}`} data-id={id} className={`map-card${cls}`} style={{ left: r.x, top: r.y, ["--c" as string]: colourOf(id) }} tabIndex={0} role="button" aria-label={n.title} onKeyDown={(e) => (e.key === "Enter" ? open(id) : e.key === " " ? (e.preventDefault(), select(id)) : undefined)}>
                <div className="map-title">
                  {icon ? `${icon} ` : t ? <Icon name={t.icon} size={13} /> : null} {n.title}
                </div>
                <div className="map-type muted">{n.type ?? ""}</div>
                {handle}
                {others.length > 0 && (
                  <span className="map-badge" title={`Also in ${others.map(title).join(", ")}`}>
                    +{others.length}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        {drag?.tip && (
          <div className="map-tip" style={{ left: drag.cx + 14, top: drag.cy + 14 }}>
            {drag.tip}
          </div>
        )}
        {multi.size > 1 && (
          <div className="map-selbar">
            {multi.size} selected
            <button className="primary" onClick={() => void group()}>
              Group (⌘G)
            </button>
            <button onClick={() => setMulti(new Set())}>Clear</button>
          </div>
        )}
        {selected && (
          <div className="map-info" role="status">
            <b>{selected.title}</b>
            <span className="muted">{[selected.type, placesOf(selected.id).length ? `in ${placesOf(selected.id).join(", ")}` : "not in anything"].filter(Boolean).join(" · ")}</span>
            {isBox(model, selected.id) && boxId !== selected.id && <button onClick={() => navigate(`/v/${p.vaultId}/map?box=${selected.id}`)}>Open as map</button>}
            {canEdit && <button onClick={() => void tidyHere(selected.id)}>Tidy from here</button>}
            <button className="primary" onClick={() => open(selected.id)}>
              Open
            </button>
          </div>
        )}
        {!narrow && box.current && (
          <MiniMap
            L={base}
            view={view}
            size={{ w: box.current.clientWidth, h: box.current.clientHeight }}
            onGo={(x, y) => setView((v) => ({ ...v, tx: box.current!.clientWidth / 2 - x * v.k, ty: box.current!.clientHeight / 2 - y * v.k }))}
          />
        )}
        <div className="map-ctl">
          {canEdit && (
            <button aria-pressed={arrange} onClick={() => setArrange(!arrange)} title="Arrange: boxes lay out what they hold, and make room as you drag">
              <Icon name="rows" size={15} /> Arrange
            </button>
          )}
          {canEdit && (
            <button onClick={(e) => setMenu({ kind: "tidy", anchor: e.currentTarget })} title="Tidy: lay everything out by its relationships, as Floe does">
              ⇶ Tidy
            </button>
          )}
          <button onClick={(e) => setMenu({ kind: "lines", anchor: e.currentTarget })} title="Lines: their shape, and which kinds show">
            <Icon name="link" size={15} /> Lines
          </button>
          <button onClick={() => zoomBy(0.8)} aria-label="Zoom out">
            −
          </button>
          <button onClick={() => zoomBy(1.25)} aria-label="Zoom in">
            +
          </button>
          <button onClick={fitAll} title="Fit the whole map">
            <Icon name="width" size={15} /> Fit
          </button>
        </div>
      </div>
      {listing && (
        <Modal title={boxId !== null ? `Relationships in ${title(boxId)}` : "Relationships here"} onClose={() => setListing(false)}>
          <ul className="map-sentences">
            {model.ids
              .filter((id) => model.parent.get(id) != null)
              .sort((a, b) => title(a).localeCompare(title(b)))
              .map((id) => (
                <li key={`in${id}`}>
                  <b>{title(id)}</b> is in <b>{title(model.parent.get(id)!)}</b>
                </li>
              ))}
            {allLines
              .filter((l) => l.rel !== "link" || !lines.hidden.includes("link"))
              .map((l) => (
                <li key={`${l.from}-${l.to}-${l.rel}`}>
                  <b>{title(l.from)}</b> {l.rel === "part-of" ? "is also in" : l.label.toLowerCase()} <b>{title(l.to)}</b>
                </li>
              ))}
          </ul>
        </Modal>
      )}
      {menu?.kind === "tidy" && (
        <MenuPopover
          label="Tidy"
          anchor={menu.anchor}
          items={[
            { label: "⇶ Left to right", onSelect: () => void tidy("RIGHT") },
            { label: "⇊ Top to bottom", onSelect: () => void tidy("DOWN") },
          ]}
          onClose={() => setMenu(null)}
        />
      )}
      {menu?.kind === "lines" && (
        <MenuPopover
          label="Lines"
          anchor={menu.anchor}
          items={[
            ...SHAPES.map((s) => ({ label: `${lines.shape === s.id ? "✓ " : ""}${s.label}`, onSelect: () => setLines({ ...lines, shape: s.id }) })),
            ...lineKinds.map((k) => ({ label: `${lines.hidden.includes(k.rel) ? "" : "✓ "}${k.rel === "link" ? "Links in the text" : k.label}`, onSelect: () => setLines({ ...lines, hidden: lines.hidden.includes(k.rel) ? lines.hidden.filter((x) => x !== k.rel) : [...lines.hidden, k.rel] }) })),
            { label: "Relationships here…", icon: "list", onSelect: () => setListing(true) },
          ]}
          onClose={() => setMenu(null)}
        />
      )}
      {menu?.kind === "link" && menu.from !== undefined && menu.to !== undefined && (
        <MenuPopover
          label={`${title(menu.from)} …`}
          anchor={menu.anchor}
          items={[
            { label: "Part of", onSelect: () => void link(menu.from!, menu.to!, "part-of") },
            { label: "Depends on", onSelect: () => void link(menu.from!, menu.to!, "depends-on") },
            { label: "References", onSelect: () => void link(menu.from!, menu.to!, "references") },
            { label: "Relates to", onSelect: () => void link(menu.from!, menu.to!, "relates-to") },
          ]}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  );
}

function MapHeader(p: Props & { box?: string | null }) {
  return (
    <header className="note-header">
      <PanelToggle side="left" open={p.leftOpen} onToggle={p.onToggleLeft} />
      <h1 className="note-title">
        Map
        {p.box && (
          <button className="graph-scope" onClick={() => navigate(`/v/${p.vaultId}/map`)} title="Show the whole map" aria-label={`${p.box}: show the whole map instead`}>
            {p.box} <Icon name="x" size={12} />
          </button>
        )}
      </h1>
    </header>
  );
}

/** The small map in the corner (laptops): everything, and where the view is; click to go there. */
function MiniMap({ L, view, size, onGo }: { L: Layout; view: { tx: number; ty: number; k: number }; size: { w: number; h: number }; onGo: (x: number, y: number) => void }) {
  const rs = [...L.R.values(), ...(L.strip ? [L.strip] : [])];
  if (!rs.length) return null;
  const x1 = Math.min(...rs.map((r) => r.x)) - 20;
  const y1 = Math.min(...rs.map((r) => r.y)) - 20;
  const w = Math.max(...rs.map((r) => r.x + r.w)) + 20 - x1;
  const h = Math.max(...rs.map((r) => r.y + r.h)) + 20 - y1;
  const W = 168;
  const H = Math.max(60, Math.min(120, (W * h) / w));
  const k = Math.min(W / w, H / h);
  return (
    <svg
      className="map-mini"
      width={W}
      height={H}
      role="img"
      aria-label="Small map: click to move there"
      onPointerDown={(e) => {
        e.stopPropagation();
        const b = e.currentTarget.getBoundingClientRect();
        onGo(x1 + (e.clientX - b.left) / k, y1 + (e.clientY - b.top) / k);
      }}
    >
      {[...L.R.values()].map((r, i) => (
        <rect key={i} x={(r.x - x1) * k} y={(r.y - y1) * k} width={Math.max(1, r.w * k)} height={Math.max(1, r.h * k)} className={r.area ? "mini-area" : "mini-card"} />
      ))}
      <rect className="mini-view" x={(-view.tx / view.k - x1) * k} y={(-view.ty / view.k - y1) * k} width={(size.w / view.k) * k} height={(size.h / view.k) * k} />
    </svg>
  );
}

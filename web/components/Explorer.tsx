// The explorer (F42 step 1): the file panel's tree built from relationships instead of folders
// (src/explorer.ts builds it from the graph's labelled links and the collection's kinds). A note
// shows under everything it's placed under; dragging one onto another puts it under that note
// (writes its part-of), with ⌥ beside its other places, and dropping it on the empty space below
// takes it out (web/lib/placing.ts). Lenses below the tree hold what isn't a relationship: daily
// notes, the Inbox and loose notes. Which rows are open is remembered on this device.

import { useEffect, useMemo, useRef, useState } from "react";
import { buildExplorer, type Explorer as Tree, type ExplorerEdge } from "../../src/explorer";
import type { Kind } from "../../src/relationships";
import { api, type NoteSummary } from "../lib/api";
import { emojiIcon } from "../lib/look";
import { placeWithUndo } from "../lib/placing";
import { MAP_SELECT, MAP_SELECTED, onMapPage } from "../lib/mapBus";
import { navigate, noteUrl, usePath } from "../lib/router";
import { useTreeDrag } from "../lib/useTreeDrag";
import { Icon } from "../ui/Icon";
import { toastError } from "../ui/overlays";

interface Props {
  vaultId: number;
  notes: NoteSummary[];
  activeId: number | null;
  canWrite: boolean;
  onNavigate: () => void;
}

const openKey = (vaultId: number) => `cp:xopen:${vaultId}`;
function loadOpen(vaultId: number): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(openKey(vaultId)) ?? "[]"));
  } catch {
    return new Set();
  }
}

const LENSES = [
  { key: "daily", name: "Daily notes" },
  { key: "inbox", name: "Inbox" },
  { key: "templates", name: "Templates" },
  { key: "loose", name: "Loose notes" },
] as const;

export function Explorer(p: Props) {
  const [data, setData] = useState<{ edges: ExplorerEdge[]; kinds: Kind[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<Set<string>>(() => loadOpen(p.vaultId));
  const [tick, setTick] = useState(0);
  // While the map is open, rows pick notes on it, and its selection is what's highlighted here.
  const path = usePath();
  const onMap = onMapPage(path);
  const [mapSel, setMapSel] = useState<number | null>(null);
  useEffect(() => {
    const on = (e: Event) => setMapSel((e as CustomEvent<number | null>).detail);
    window.addEventListener(MAP_SELECTED, on);
    return () => window.removeEventListener(MAP_SELECTED, on);
  }, []);
  const activeId = onMap ? mapSel : p.activeId;
  // Fetch again when notes change (a property saved, here or by someone else), a moment later.
  const changed = useMemo(() => `${p.notes.length} ${p.notes.reduce((m, n) => (n.updated_at > m ? n.updated_at : m), "")}`, [p.notes]);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      Promise.all([api<{ edges: ExplorerEdge[] }>(`/vaults/${p.vaultId}/graph`), api<{ kinds: Kind[] }>(`/vaults/${p.vaultId}/relationships`)])
        .then(([g, k]) => live && (setData({ edges: g.edges, kinds: k.kinds }), setFailed(false)))
        .catch(() => live && setFailed(true));
    }, data ? 300 : 0);
    return () => ((live = false), clearTimeout(t));
  }, [p.vaultId, changed, tick]);
  useEffect(() => setOpen(loadOpen(p.vaultId)), [p.vaultId]);

  const byId = useMemo(() => new Map(p.notes.map((n) => [n.id, n])), [p.notes]);
  const tree: Tree | null = useMemo(() => (data ? buildExplorer(p.notes, data.edges, data.kinds) : null), [p.notes, data]);

  const save = (next: Set<string>) => {
    setOpen(next);
    localStorage.setItem(openKey(p.vaultId), JSON.stringify([...next]));
  };
  const toggle = (key: string) => {
    const next = new Set(open);
    next.has(key) ? next.delete(key) : next.add(key);
    save(next);
  };

  // Reveal the open note in its first place: open every row on the way down to it.
  const revealed = useRef<number | null>(null);
  useEffect(() => {
    if (!tree || activeId === null || revealed.current === activeId) return;
    revealed.current = activeId;
    const chain: number[] = [];
    for (let id = tree.primary.get(activeId); id !== undefined && !chain.includes(id); id = tree.primary.get(id)) chain.unshift(id);
    if (!chain.length) return;
    const next = new Set(open);
    chain.forEach((_, i) => next.add(chain.slice(0, i + 1).join(">")));
    if (next.size !== open.size) save(next);
  }, [tree, activeId]);

  const dnd = useTreeDrag({
    enabled: p.canWrite,
    accept: (item, target) => item.kind === "note" && target !== `n:${item.id}` && (target === "" || target.startsWith("n:")),
    onDrop: (item, target, { alt }) => {
      if (item.kind !== "note") return;
      const child = byId.get(item.id);
      const parent = target ? byId.get(Number(target.slice(2))) : null;
      if (!child || (target && !parent)) return;
      void placeWithUndo(p.vaultId, p.notes, child, parent ?? null, alt, () => setTick((t) => t + 1));
    },
  });

  if (failed && !data) return <div className="muted pad">Couldn't load the relationships. Switch back to Folders, or try again in a moment.</div>;
  if (!tree) return <div className="muted pad">Loading…</div>;

  const go = (id: number) => {
    if (onMap) return void window.dispatchEvent(new CustomEvent(MAP_SELECT, { detail: id }));
    navigate(noteUrl(p.vaultId, id));
    p.onNavigate();
  };

  // A new note that starts under this one (F42 step 2): no folder, its part-of already written.
  async function newUnder(parent: NoteSummary) {
    let path = "Untitled.md";
    for (let i = 1; p.notes.some((n) => n.path.toLowerCase() === path.toLowerCase()); i++) path = `Untitled ${i}.md`;
    const same = p.notes.filter((n) => n.title.toLowerCase() === parent.title.toLowerCase()).length > 1;
    const link = same ? parent.path.replace(/\.md$/i, "") : parent.title;
    try {
      const n = await api<{ id: number }>(`/vaults/${p.vaultId}/notes`, { body: { path, content: `---\npart-of: "[[${link}]]"\n---\n` } });
      go(n.id); // opening it reveals it, under its parent
    } catch (e) {
      toastError(e);
    }
  }

  function noteRow(id: number, depth: number, chain: number[], parent: number | null) {
    const n = byId.get(id);
    if (!n) return null;
    const key = [...chain, id].join(">");
    const loop = chain.includes(id);
    const groups = loop ? [] : (tree!.children.get(id) ?? []);
    const isOpen = groups.length > 0 && open.has(key);
    const elsewhere = (tree!.parents.get(id) ?? []).filter((x) => x !== parent).map((x) => byId.get(x)?.title).filter(Boolean);
    const dragged = dnd.drag?.item.kind === "note" && dnd.drag.item.id === id;
    return (
      <li key={key} data-drop={`n:${id}`}>
        <div className={`tree-row note x-row${id === activeId ? " active" : ""}${dnd.over === `n:${id}` ? " drop-over" : ""}${dragged ? " dragging" : ""}`} style={{ paddingLeft: 8 + depth * 14 }} {...dnd.bind({ kind: "note", id, path: n.path }, n.title)}>
          {groups.length ? (
            <button type="button" className="x-toggle" aria-expanded={isOpen} aria-label={`${isOpen ? "Close" : "Open"} ${n.title}`} onClick={() => toggle(key)}>
              <span className={`chev${isOpen ? " open" : ""}`} aria-hidden="true">
                <Icon name="chevron" size={14} />
              </span>
            </button>
          ) : (
            <span className="x-spacer" aria-hidden="true" />
          )}
          <a
            className="x-link"
            href={noteUrl(p.vaultId, id)}
            draggable={false}
            aria-current={id === activeId ? "page" : undefined}
            onClick={(e) => {
              e.preventDefault();
              go(id);
            }}
          >
            <span className="tree-label">
              {emojiIcon(n.icon) && <span className="note-icon">{emojiIcon(n.icon)}</span>}
              {n.title}
              {loop && (
                <span className="x-also" title="It's under itself further up: shown once">
                  {" "}↺
                </span>
              )}
              {elsewhere.length > 0 && <span className="x-also"> · also under {elsewhere.join(", ")}</span>}
            </span>
          </a>
          {p.canWrite && (
            <span className="row-actions">
              <button className="row-btn" title="New note under this" aria-label={`New note under ${n.title}`} onClick={(e) => (e.stopPropagation(), void newUnder(n))}>
                <Icon name="plus" size={15} />
              </button>
            </span>
          )}
        </div>
        {isOpen && (
          <ul>
            {groups.map((g) => (
              <li key={g.rel + g.name} className="x-group">
                {groups.length > 1 && (
                  <div className="x-group-name" style={{ paddingLeft: 8 + (depth + 1) * 14 + 18 }}>
                    {g.name}
                  </div>
                )}
                <ul>{g.ids.map((c) => noteRow(c, depth + 1, [...chain, id], id))}</ul>
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  }

  return (
    <>
      {tree.roots.length > 0 ? (
        <ul className="tree explorer" aria-label="Notes by relationship">
          {tree.roots.map((id) => noteRow(id, 0, [], null))}
        </ul>
      ) : (
        <div className="muted pad">Nothing is placed yet. Drag a note onto another to put it under that note, or use ⌘K → Place under….</div>
      )}
      <div className="section-head x-lenses-head">Lenses</div>
      <ul className="tree explorer">
        {LENSES.map((l) => {
          const ids = tree[l.key];
          const key = `lens:${l.key}`;
          const isOpen = open.has(key);
          return (
            <li key={l.key}>
              <div className="tree-row folder x-row">
                <button type="button" className="tree-toggle" aria-expanded={isOpen} onClick={() => toggle(key)}>
                  <span className={`chev${isOpen ? " open" : ""}`} aria-hidden="true">
                    <Icon name="chevron" size={14} />
                  </span>
                  <span className="tree-label">{l.name}</span>
                  <span className="count">{ids.length}</span>
                </button>
              </div>
              {isOpen && (
                <ul>
                  {ids.length ? ids.map((id) => noteRow(id, 1, [-1], null)) : <li className="muted pad">None</li>}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {dnd.ghost}
    </>
  );
}

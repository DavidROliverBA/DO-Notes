// A board (F11): notes, text, links and pictures as cards on a whiteboard, joined by arrows.
// Stored as JSON Canvas (src/canvas.ts) and edited live through the note's Yjs document, so two
// people can arrange the same board at once. Drawn with React Flow (@xyflow/react, MIT); every
// change is written to the Yjs maps and drawn from them, so there is one source of truth.

import "@xyflow/react/dist/base.css";
import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  type Connection,
  ConnectionMode,
  type Edge,
  type EdgeChange,
  Handle,
  MarkerType,
  MiniMap,
  type Node,
  type NodeChange,
  type NodeProps,
  NodeResizeControl,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  ViewportPortal,
} from "@xyflow/react";
import * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";
import { canvasFromDoc, canvasMaps, type CanvasItem, setField, topZ } from "../../src/canvas";
import { api, type Note, type NoteSummary } from "../lib/api";
import { isRelativeLink, noteFileUrl, renderMarkdown } from "../lib/render";
import { navigate, noteUrl } from "../lib/router";
import { useNarrow } from "../lib/useNarrow";
import { Icon } from "../ui/Icon";
import { Menu, MENU_SEPARATOR, type MenuItem } from "../ui/Menu";
import { chooseDialog, promptDialog, toast, toastError } from "../ui/overlays";
import { alignTo, arrange, fitGroup, type Guide, mindMap, tidy } from "../lib/boardLayout";
import { cardProps } from "../lib/boardDetails";
import { claimSession, type Closable, sessionFor } from "../lib/liveSession";
import { BoardLibrary, LIBRARY_DRAG } from "./BoardLibrary";
import { Editor } from "./Editor";
import { arrowSentence, cardName } from "../lib/boardWords";
import { openRelationshipBuilder, propKey } from "./RelationshipBuilder";
import { arrowsFor, type NoteLinks } from "../lib/boardRelations";
import { editRelations, linkFor } from "../lib/relations";
import { relationKind, typesState } from "../lib/types";

/** Transactions made here, so Undo takes back only this person's changes. */
export const BOARD_ORIGIN = "board";
const SIDES = ["top", "right", "bottom", "left"] as const;
type Side = (typeof SIDES)[number];
const PRESETS: { value: string; label: string }[] = [
  { value: "1", label: "Red" },
  { value: "2", label: "Orange" },
  { value: "3", label: "Yellow" },
  { value: "4", label: "Green" },
  { value: "5", label: "Cyan" },
  { value: "6", label: "Purple" },
];
const CORNERS = ["top-left", "top-right", "bottom-left", "bottom-right"] as const;
const NOTE_FILE = /\.(md|markdown)$/i;
const BOARD_FILE = /\.canvas$/i;
const IMAGE_FILE = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;
const PDF_FILE = /\.pdf$/i;
/** A text card can be drawn as a shape (F43 step 7): kept in the file as `shape`, which other
 *  editors ignore and show as a plain text card. */
export const SHAPES = [
  { id: "rectangle", label: "Rectangle" },
  { id: "rounded", label: "Rounded box" },
  { id: "ellipse", label: "Ellipse" },
  { id: "diamond", label: "Diamond" },
] as const;
const shapeOf = (item: CanvasItem) => (item.type === "text" && typeof item.shape === "string" && SHAPES.some((x) => x.id === item.shape) && item.shape !== "rectangle" ? item.shape : null);

interface Ctx {
  vaultId: number;
  notes: NoteSummary[];
  /** The board's own path, so `./` and `../` pictures on its cards resolve against its folder. */
  boardPath?: string;
  readOnly: boolean;
  editing: string | null;
  setEditing(id: string | null): void;
  ydoc: Y.Doc;
  /** Others' selections, by card id: their colour. */
  others: Map<string, string>;
  openPath(path: string): void;
  /** A note's live session, to edit it on its card (F43). */
  noteSession?: NoteSessionOf;
  tags: string[];
  /** The note open beside the board, if one is: its card is marked, and written on there. */
  besideId: number | null;
  /** Fold a card to its title, or open it again. */
  fold(id: string, folded: boolean): void;
  /** Note cards show their note's type, tags and properties (F43 step 4). */
  details: boolean;
  /** Name a group. */
  rename(id: string): void;
  /** Words picked on a PDF's card become a card of their own, joined to it (F43 step 7). */
  highlight(cardId: string, text: string, page: number | null): void;
}

/** What NoteView hands the board so a card can open its note for editing. */
export interface NoteSession extends Closable {
  ydoc: Y.Doc;
  ytext: Y.Text;
  provider: { awareness: Awareness; synced: boolean; on(e: "sync", f: (ok: boolean) => void): void; off(e: "sync", f: (ok: boolean) => void): void };
  local: { whenSynced: Promise<unknown> };
}
export type NoteSessionOf = (noteId: number) => { key: string; userId: number; make: () => NoteSession };

/** A folded card shows only its title (kept in the file as `folded`, which other editors ignore). */
const FOLDED_HEIGHT = 40;
const isFolded = (item: CanvasItem) => item.folded === true && item.type !== "group";
/** A card never grows past this by itself; drag a corner for more. */
const MAX_AUTO_HEIGHT = 900;
const BoardCtx = createContext<Ctx | null>(null);
const useBoardCtx = () => useContext(BoardCtx)!;

/** A colour as JSON Canvas writes it: a preset "1"–"6" (a class) or a hex value (a variable). */
function colourProps(color: unknown): { className: string; style: Record<string, string> } {
  if (typeof color !== "string" || !color) return { className: "", style: {} };
  if (/^[1-6]$/.test(color)) return { className: ` board-c${color}`, style: {} };
  return { className: " board-custom", style: { "--card-c": color } };
}

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);

/** The side of `a` that faces `b`, for arrows that don't say. */
function facing(a: CanvasItem, b: CanvasItem): Side {
  const ax = num(a.x, 0) + num(a.width, 0) / 2;
  const ay = num(a.y, 0) + num(a.height, 0) / 2;
  const bx = num(b.x, 0) + num(b.width, 0) / 2;
  const by = num(b.y, 0) + num(b.height, 0) / 2;
  const dx = bx - ax;
  const dy = by - ay;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "bottom" : "top";
}

// ── cards ──────────────────────────────────────────────────────────────────────────────────

function Handles() {
  return (
    <>
      <Handle type="source" position={Position.Top} id="top" />
      <Handle type="source" position={Position.Right} id="right" />
      <Handle type="source" position={Position.Bottom} id="bottom" />
      <Handle type="source" position={Position.Left} id="left" />
    </>
  );
}

function Shell({ id, item, selected, kind, children, label }: { id: string; item: CanvasItem; selected: boolean; kind: string; children: React.ReactNode; label: string }) {
  const { readOnly, others } = useBoardCtx();
  const c = colourProps(item.color);
  const other = others.get(id);
  return (
    // The dots that arrows are drawn from, and the resize corners, sit on the card's edge, half
    // outside it: so they go beside the card, not inside it, where its rounded frame would cut
    // them in half and leave little to take hold of.
    <div className="board-shell">
      <div
        className={`board-card board-${kind}${c.className}${selected ? " selected" : ""}${other ? " others" : ""}${isFolded(item) ? " folded" : ""}`}
        style={{ ...c.style, ...(other ? { "--other-c": other } : {}) } as React.CSSProperties}
        role="group"
        aria-label={label}
      >
        {children}
      </div>
      {/* Corners only: the middle of each side is where arrows are drawn from. */}
      {!readOnly && selected && !isFolded(item) && CORNERS.map((c) => <NodeResizeControl key={c} position={c} minWidth={80} minHeight={40} className="board-resize" />)}
      <Handles />
    </div>
  );
}

const firstLine = (text: string) => (text.split("\n").find((l) => l.trim()) ?? "").replace(/^#+\s*/, "").replace(/[*_`[\]]/g, "").trim().slice(0, 80);

/** The ▸ on a card's title bar: fold it to its title, or open it again. */
/** A PDF on the board (F43 step 7): its words, a page at a time, to read without leaving the
 *  board. Select some and **Highlight card** lifts them onto a card of their own, joined back to
 *  the PDF. It shows the text, not the pages as printed: the title opens the PDF itself. */
function PdfCard({ id, item, selected, file, src }: { id: string; item: CanvasItem; selected: boolean; file: string; src: string | null }) {
  const { readOnly, highlight } = useBoardCtx();
  const [doc, setDoc] = useState<{ pages: string[]; cut: boolean } | "failed" | null>(null);
  const [picked, setPicked] = useState<{ text: string; page: number | null } | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const name = file.split("/").pop()!;
  const folded = isFolded(item);
  useEffect(() => {
    if (!src) return;
    let live = true;
    fetch(`${src}&as=text`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(
        (d) => live && setDoc(d),
        () => live && setDoc("failed"),
      );
    return () => void (live = false);
  }, [src]);
  // What's selected in the card's text, and the page it starts on.
  const pick = () => {
    const sel = window.getSelection();
    const text = sel?.toString().replace(/\s+\n/g, "\n").trim() ?? "";
    const from = sel?.anchorNode ?? null;
    if (!text || !from || !body.current?.contains(from)) return setPicked(null);
    const page = (from instanceof Element ? from : from.parentElement)?.closest("[data-page]")?.getAttribute("data-page");
    setPicked({ text: text.slice(0, 4000), page: page ? Number(page) : null });
  };
  return (
    <Shell id={id} item={item} selected={selected} kind="pdf" label={`PDF: ${name}`}>
      <div className="board-card-head board-note-head">
        <FoldButton id={id} folded={folded} />
        <a className="board-note-open nodrag" href={src ?? undefined} target="_blank" rel="noopener" title="Open the PDF">
          <Icon name="file" size={14} /> {name}
        </a>
        {picked && !readOnly && !folded && (
          <button
            type="button"
            className="board-highlight-make nodrag"
            // Not to lose the selection before the click lands.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              highlight(id, picked.text, picked.page);
              setPicked(null);
              window.getSelection()?.removeAllRanges();
            }}
          >
            Highlight card
          </button>
        )}
      </div>
      {!folded && (
        <div className="board-body board-pdf-text nodrag nowheel nopan" ref={body} onMouseUp={pick} onKeyUp={pick} onTouchEnd={() => setTimeout(pick, 0)}>
          {doc === null ? (
            <p className="muted">Reading…</p>
          ) : doc === "failed" ? (
            <p className="muted">This PDF couldn't be read here. Its title opens it.</p>
          ) : doc.pages.length === 0 ? (
            <p className="muted">This PDF has no text to show (a scan, perhaps). Its title opens it.</p>
          ) : (
            <>
              {doc.pages.map((t, i) => (
                <section key={i} data-page={i + 1}>
                  <h4>Page {i + 1}</h4>
                  <p>{t}</p>
                </section>
              ))}
              {doc.cut && <p className="muted">The rest is left out: it's a long one. Its title opens the whole PDF.</p>}
            </>
          )}
        </div>
      )}
    </Shell>
  );
}

function FoldButton({ id, folded }: { id: string; folded: boolean }) {
  const { fold, readOnly } = useBoardCtx();
  if (readOnly) return null;
  return (
    <button type="button" className={`board-fold nodrag${folded ? "" : " open"}`} aria-label={folded ? "Unfold the card" : "Fold the card to its title"} title={folded ? "Unfold" : "Fold to its title"} aria-expanded={!folded} onClick={(e) => (e.stopPropagation(), fold(id, !folded))}>
      <Icon name="chevron" size={14} />
    </button>
  );
}

/** A note, edited on its card (F43): the same editor and live session as the note's own page,
 *  so links, live preview and other people's typing all work here too. */
function CardEditor({ note, sessionOf }: { note: NoteSummary; sessionOf: NoteSessionOf }) {
  const { vaultId, notes, tags, openPath, setEditing } = useBoardCtx();
  const s = useMemo(() => {
    const { key, userId, make } = sessionOf(note.id);
    return { key, userId, ...sessionFor(key, make) };
  }, [note.id]);
  useEffect(() => claimSession(s.key), [s.key]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    const on = (ok: boolean) => ok && live && setReady(true);
    s.provider.on("sync", on);
    if (s.provider.synced) on(true);
    // The copy on this device will do when there is one (as the note's own page does).
    void s.local.whenSynced.then(() => on(s.ydoc.store.clients.size > 0));
    return () => {
      live = false;
      s.provider.off("sync", on);
    };
  }, [s]);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ready) host.current?.querySelector<HTMLElement>(".cm-content")?.focus();
  }, [ready]);
  return (
    <div
      ref={host}
      className="board-note-edit nodrag nowheel nopan"
      data-ready={ready || undefined}
      onKeyDown={(e) => {
        // Escape the editor didn't use (to close a menu, say) ends editing on the card.
        if (e.key === "Escape" && !e.defaultPrevented) (e.stopPropagation(), setEditing(null));
      }}
    >
      <Editor
        ytext={s.ytext}
        awareness={s.provider.awareness}
        readOnly={!ready}
        livePreview
        vaultId={vaultId}
        notes={() => notes}
        notesVersion={notes}
        tags={() => tags}
        onOpenLink={(target) => openPath(target)}
        noteId={note.id}
        userId={s.userId}
        notePath={note.path}
      />
    </div>
  );
}

const TextCard = memo(function TextCard({ id, data, selected }: NodeProps<Node<{ item: CanvasItem }>>) {
  const { vaultId, notes, boardPath, readOnly, editing, setEditing, ydoc } = useBoardCtx();
  const text = typeof data.item.text === "string" ? data.item.text : "";
  const html = useMemo(() => renderMarkdown(text, vaultId, notes, boardPath), [text, notes, boardPath]);
  const isEditing = editing === id && !readOnly;
  const shape = shapeOf(data.item);
  const kind = shape ? `text board-shape board-shape-${shape}` : "text";
  if (isFolded(data.item) && !isEditing)
    return (
      <Shell id={id} item={data.item} selected={selected} kind="text" label={`Text card, folded: ${text.slice(0, 60)}`}>
        <div className="board-card-head board-fold-title">
          <FoldButton id={id} folded />
          <span className="board-fold-text">{firstLine(text) || "Empty card"}</span>
        </div>
      </Shell>
    );
  return (
    <Shell id={id} item={data.item} selected={selected} kind={kind} label={`${shape ? `${SHAPES.find((x) => x.id === shape)!.label}` : "Text card"}: ${text.slice(0, 60)}`}>
      {isEditing ? (
        <textarea
          className="board-text-edit nodrag nowheel"
          autoFocus
          defaultValue={text}
          aria-label="Card text"
          onChange={(e) => {
            const m = canvasMaps(ydoc).nodes.get(id);
            if (m) ydoc.transact(() => setField(m, "text", e.currentTarget.value), BOARD_ORIGIN);
          }}
          onBlur={() => setEditing(null)}
          onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setEditing(null))}
        />
      ) : (
        <div className="board-body markdown" onDoubleClick={() => !readOnly && setEditing(id)} dangerouslySetInnerHTML={{ __html: html || '<p class="muted">Double-click to write</p>' }} />
      )}
    </Shell>
  );
});

// A note's text and properties, fetched once per version and shared by every card showing it.
interface NoteBody {
  content: string;
  frontmatter: Record<string, unknown>;
}
const noteBody = new Map<string, Promise<NoteBody>>();
function useNoteBody(vaultId: number, note: NoteSummary | undefined): NoteBody | null {
  const [body, setBody] = useState<NoteBody | null>(null);
  const key = note ? `${vaultId}:${note.id}:${note.updated_at}` : "";
  useEffect(() => {
    if (!note) return;
    let live = true;
    if (!noteBody.has(key)) noteBody.set(key, api<Note>(`/vaults/${vaultId}/notes/${note.id}`).then((n) => ({ content: n.content, frontmatter: n.frontmatter ?? {} })));
    noteBody.get(key)!.then((b) => live && setBody(b), () => live && setBody({ content: "", frontmatter: {} }));
    return () => {
      live = false;
    };
  }, [key]);
  return body;
}
const useNoteText = (vaultId: number, note: NoteSummary | undefined) => useNoteBody(vaultId, note)?.content ?? null;

/** Under a note card's text: the note's type, its tags and its first few properties. */
function CardDetails({ note, frontmatter }: { note: NoteSummary; frontmatter: Record<string, unknown> | undefined }) {
  const props = useMemo(() => cardProps(frontmatter), [frontmatter]);
  if (!note.type && !note.tags.length && !props.length) return null;
  return (
    <div className="board-details" aria-label="Type, tags and properties">
      {note.type && <span className="board-chip type">{note.type}</span>}
      {note.tags.map((t) => (
        <span key={t} className="board-chip">
          #{t}
        </span>
      ))}
      {props.map((p) => (
        <span key={p.name} className="board-prop">
          <span className="muted">{p.name}</span> {p.value}
        </span>
      ))}
    </div>
  );
}

/** The section under a heading, for a card showing `Note.md#Heading`. */
function section(md: string, subpath: unknown): string {
  if (typeof subpath !== "string" || !subpath.startsWith("#")) return md;
  const want = subpath.slice(1).trim().toLowerCase();
  const lines = md.split("\n");
  const at = lines.findIndex((l) => /^#{1,6}\s/.test(l) && l.replace(/^#+\s*/, "").trim().toLowerCase() === want);
  if (at < 0) return md;
  const level = /^#+/.exec(lines[at]!)![0].length;
  const end = lines.findIndex((l, i) => i > at && /^#{1,6}\s/.test(l) && /^#+/.exec(l)![0].length <= level);
  return lines.slice(at, end < 0 ? undefined : end).join("\n");
}

const FileCard = memo(function FileCard({ id, data, selected }: NodeProps<Node<{ item: CanvasItem }>>) {
  const { vaultId, notes, boardPath, openPath, readOnly, editing, setEditing, noteSession, besideId, details } = useBoardCtx();
  const file = typeof data.item.file === "string" ? data.item.file : "";
  // A card's file is a path from the top of the collection (JSON Canvas); one written `./` or
  // `../` is from the board's folder, and waits for the board's path.
  const fileSrc = noteFileUrl(vaultId, file, isRelativeLink(file) ? boardPath : undefined);
  const note = useMemo(() => notes.find((n) => n.path.toLowerCase() === file.toLowerCase()), [notes, file]);
  const body = useNoteBody(vaultId, NOTE_FILE.test(file) ? note : undefined);
  const text = body?.content ?? null;
  // The card shows the note's text; its properties go underneath, in a line (CardDetails), not
  // as the table the note's own page draws.
  const html = useMemo(() => (text === null ? "" : renderMarkdown(section(text.replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/, ""), data.item.subpath), vaultId, notes, note?.path)), [text, notes, data.item.subpath, note?.path]);
  const name = file.split("/").pop()!.replace(/\.(md|markdown|canvas)$/i, "");

  if (BOARD_FILE.test(file))
    return (
      <Shell id={id} item={data.item} selected={selected} kind="board" label={`Board: ${name}`}>
        <button className="board-card-head nodrag" onClick={() => openPath(file)} title="Open this board">
          <Icon name="graph" size={14} /> {name}
        </button>
        <BoardPreview vaultId={vaultId} note={note} />
      </Shell>
    );
  if (PDF_FILE.test(file)) return <PdfCard id={id} item={data.item} selected={selected} file={file} src={fileSrc} />;
  if (IMAGE_FILE.test(file))
    return (
      <Shell id={id} item={data.item} selected={selected} kind="image" label={`Picture: ${name}`}>
        {fileSrc ? <img className="board-image" src={fileSrc} alt={name} draggable={false} /> : <span className="muted">{name}</span>}
      </Shell>
    );
  if (!NOTE_FILE.test(file))
    return (
      <Shell id={id} item={data.item} selected={selected} kind="file" label={`File: ${name}`}>
        <a className="board-card-head nodrag" href={fileSrc ?? undefined} target="_blank" rel="noopener">
          <Icon name="file" size={14} /> {file.split("/").pop()}
        </a>
      </Shell>
    );
  const folded = isFolded(data.item);
  // The whole note is edited on its card; a card showing one section opens the note instead.
  // (A note open beside the board is written on there: one live session per note.)
  const isBeside = !!note && note.id === besideId;
  const canEdit = !readOnly && !!note && !!noteSession && typeof data.item.subpath !== "string" && !isBeside;
  const isEditing = canEdit && editing === id && !folded;
  return (
    <Shell id={id} item={data.item} selected={selected} kind={isBeside ? "note beside" : "note"} label={`Note: ${name}${isBeside ? ", open beside the board" : ""}`}>
      <div className="board-card-head board-note-head">
        <FoldButton id={id} folded={folded} />
        <button className="board-note-open nodrag" onClick={() => openPath(file)} title="Open this note">
          <Icon name="file" size={14} /> {note ? note.title : name}
          {typeof data.item.subpath === "string" && <span className="muted"> {data.item.subpath}</span>}
        </button>
      </div>
      {folded ? null : isEditing ? (
        <CardEditor note={note!} sessionOf={noteSession!} />
      ) : note ? (
        <div className="board-body markdown nowheel" onDoubleClick={() => canEdit && setEditing(id)} dangerouslySetInnerHTML={{ __html: html || (canEdit ? '<p class="muted">Double-click to write</p>' : "") }} />
      ) : (
        <p className="board-body muted">This note isn't in the collection (yet): {file}</p>
      )}
      {details && note && !folded && <CardDetails note={note} frontmatter={body?.frontmatter} />}
    </Shell>
  );
});

/** A board on a board (F11 step 4): its name and a sketch of its cards. */
function BoardPreview({ vaultId, note }: { vaultId: number; note: NoteSummary | undefined }) {
  const text = useNoteText(vaultId, note);
  const boxes = useMemo(() => {
    try {
      const nodes = (JSON.parse(text ?? "{}").nodes ?? []) as CanvasItem[];
      if (!nodes.length) return null;
      const xs = nodes.map((n) => num(n.x, 0));
      const ys = nodes.map((n) => num(n.y, 0));
      const x0 = Math.min(...xs);
      const y0 = Math.min(...ys);
      const w = Math.max(...nodes.map((n) => num(n.x, 0) + num(n.width, 0))) - x0 || 1;
      const h = Math.max(...nodes.map((n) => num(n.y, 0) + num(n.height, 0))) - y0 || 1;
      return { nodes, x0, y0, w, h };
    } catch {
      return null;
    }
  }, [text]);
  if (!note) return <p className="board-body muted">This board isn't in the collection (yet).</p>;
  if (!boxes) return <p className="board-body muted">{text === null ? "…" : "An empty board"}</p>;
  return (
    <svg className="board-preview" viewBox={`${boxes.x0} ${boxes.y0} ${boxes.w} ${boxes.h}`} preserveAspectRatio="xMidYMid meet" aria-label={`${boxes.nodes.length} cards`}>
      {boxes.nodes.map((n) => (
        <rect key={n.id} x={num(n.x, 0)} y={num(n.y, 0)} width={num(n.width, 0)} height={num(n.height, 0)} className={n.type === "group" ? "group" : ""} />
      ))}
    </svg>
  );
}

const LinkCard = memo(function LinkCard({ id, data, selected }: NodeProps<Node<{ item: CanvasItem }>>) {
  const url = typeof data.item.url === "string" ? data.item.url : "";
  let host = url;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {}
  const safe = /^https?:\/\//i.test(url);
  return (
    <Shell id={id} item={data.item} selected={selected} kind="link" label={`Link: ${host}`}>
      <div className="board-body">
        <Icon name="globe" size={16} />{" "}
        {safe ? (
          <a className="nodrag" href={url} target="_blank" rel="noopener noreferrer">
            {host}
          </a>
        ) : (
          host
        )}
        <p className="muted small">{url}</p>
      </div>
    </Shell>
  );
});

const GroupCard = memo(function GroupCard({ id, data, selected }: NodeProps<Node<{ item: CanvasItem }>>) {
  const { readOnly, rename } = useBoardCtx();
  const label = typeof data.item.label === "string" ? data.item.label : "";
  return (
    <Shell id={id} item={data.item} selected={selected} kind="group" label={`Group: ${label || "untitled"}`}>
      {(label || (selected && !readOnly)) && (
        <div className={`board-group-label${label ? "" : " unnamed"}`} onDoubleClick={(e) => !readOnly && (e.stopPropagation(), rename(id))} title={readOnly ? undefined : "Double-click to name the group"}>
          {label || "Name the group"}
        </div>
      )}
    </Shell>
  );
});

const NODE_TYPES = { text: TextCard, file: FileCard, link: LinkCard, group: GroupCard };

// ── the board ──────────────────────────────────────────────────────────────────────────────

interface Props {
  ydoc: Y.Doc;
  awareness: Awareness;
  vaultId: number;
  notes: NoteSummary[];
  readOnly: boolean;
  ready: boolean;
  /** The board's own folder, where new notes made on it go. */
  folder: string;
  /** The board's own path (its .canvas file), so relative pictures on it resolve. */
  path?: string;
  onOpenLink(target: string): void;
  /** Publish what the board can do, for the palette and the ⋯ menu. */
  onActions(a: BoardActions | null): void;
  /** A note's live session, so it can be edited on its card (F43). */
  noteSession?: NoteSessionOf;
  tags?: string[];
  /** The note open beside the board (F43 step 3), if one is. */
  besideId?: number | null;
}

export interface BoardActions {
  /** Put every note related to the selected note's card on the board, with arrows; null unless
   *  one note card is selected. */
  related: (() => void) | null;
  addText(): void;
  /** A new text card drawn as a shape, ready to write on. */
  addShape(shape: string): void;
  /** Give the selected text cards a shape; null when none is selected. */
  shape: ((shape: string) => void) | null;
  addNote(): void;
  newNote(): void;
  addLink(): void;
  addGroup(): void;
  fit(): void;
  tidy(): void;
  mindMap(): void;
  /** Fold the selected cards to their titles, or open them again (F43). */
  fold(): void;
  /** Write on the selected card, when it's a text card or a whole note. */
  write: (() => void) | null;
  /** Make the selected cards as tall as what's in them. */
  fitText(): void;
  /** Turn the selected text card into a note of its own, shown on the same card. */
  toNote: (() => void) | null;
  /** Cards snap to a grid as they move. */
  snap: boolean;
  toggleSnap(): void;
  /** Note cards show their type, tags and properties. */
  details: boolean;
  toggleDetails(): void;
  /** The selected group, when one is: lay its cards out, fit its frame to them, name it. */
  group: { arrange(): void; fit(): void; rename(): void } | null;
  /** How the selected arrows are drawn, picked from a list. */
  arrowStyle(): void;
  remove(): void;
  front(): void;
  back(): void;
  labelArrow(): void;
  /** Turn the selected arrow round (F31). */
  reverse(): void;
  /** Join the selected card to another, picked from a list: an arrow without dragging (F31). */
  connect(): void;
  /** Every arrow as a sentence; choosing one selects it (the board's text alternative). */
  arrows(): void;
  /** An arrow between two notes is selected, so it can become a relation (F16). */
  relation: (() => void) | null;
  hasSelection: boolean;
  /** One arrow is selected. */
  hasArrow: boolean;
}

export function Board(props: Props) {
  return (
    <ReactFlowProvider>
      <BoardInner {...props} />
    </ReactFlowProvider>
  );
}

/** The board's maps as a plain board, redrawn (at most once a frame) when anyone changes them. */
function useCanvas(ydoc: Y.Doc) {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const { nodes, edges, extra } = canvasMaps(ydoc);
    let frame = 0;
    const bump = () => {
      if (!frame) frame = requestAnimationFrame(() => ((frame = 0), setVersion((v) => v + 1)));
    };
    nodes.observeDeep(bump);
    edges.observeDeep(bump);
    extra.observe(bump);
    bump();
    return () => {
      cancelAnimationFrame(frame);
      nodes.unobserveDeep(bump);
      edges.unobserveDeep(bump);
      extra.unobserve(bump);
    };
  }, [ydoc]);
  return useMemo(() => canvasFromDoc(ydoc), [ydoc, version]);
}

const SNAP_KEY = "cp-board-snap";
const DETAILS_KEY = "cp-board-details";

/** How an arrow is drawn (F43 step 4). `line` and `path` are ours; other editors keep them and
 *  draw a plain arrow. The ends are JSON Canvas's own `fromEnd` and `toEnd`. */
const ARROW_LOOKS: { label: string; part: "line" | "path" | "ends"; fields: Record<string, string | undefined> }[] = [
  { label: "Solid line", part: "line", fields: { line: undefined } },
  { label: "Dashed line", part: "line", fields: { line: "dashed" } },
  { label: "Dotted line", part: "line", fields: { line: "dotted" } },
  { label: "Curved", part: "path", fields: { path: undefined } },
  { label: "Straight", part: "path", fields: { path: "straight" } },
  { label: "Right-angled", part: "path", fields: { path: "step" } },
  { label: "One way", part: "ends", fields: { fromEnd: undefined, toEnd: undefined } },
  { label: "Both ways", part: "ends", fields: { fromEnd: "arrow", toEnd: undefined } },
  { label: "No arrowheads", part: "ends", fields: { fromEnd: undefined, toEnd: "none" } },
];
const EDGE_TYPE: Record<string, string> = { straight: "straight", step: "smoothstep" };
const GRID = 24;
const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 16);

function BoardInner(props: Props) {
  const { ydoc, readOnly } = props;
  const canvas = useCanvas(ydoc);
  const flow = useReactFlow();
  const narrow = useNarrow();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selectedEdges, setSelectedEdges] = useState<Set<string>>(new Set());
  const [editing, setEditingRaw] = useState<string | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [snap, setSnap] = useState(() => {
    try {
      return localStorage.getItem(SNAP_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [details, setDetails] = useState(() => {
    try {
      return localStorage.getItem(DETAILS_KEY) !== "0";
    } catch {
      return true;
    }
  });
  const [others, setOthers] = useState<Map<string, string>>(new Map());
  const maps = useMemo(() => canvasMaps(ydoc), [ydoc]);
  const undo = useMemo(() => new Y.UndoManager([maps.nodes, maps.edges], { trackedOrigins: new Set([BOARD_ORIGIN]), captureTimeout: 400 }), [maps]);
  useEffect(() => () => undo.destroy(), [undo]);
  const change = useCallback((fn: () => void) => ydoc.transact(fn, BOARD_ORIGIN), [ydoc]);

  /** How tall a card would be to show all that's in it, read from the page. */
  const contentHeight = (id: string): number | null => {
    const card = host.current?.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(id)}"] .board-card`);
    const body = card?.querySelector<HTMLElement>(".board-text-edit, .cm-scroller, .board-body");
    if (!card || !body) return null;
    const around = (card.querySelector<HTMLElement>(".board-card-head")?.offsetHeight ?? 0) + (card.querySelector<HTMLElement>(".board-details")?.offsetHeight ?? 0);
    return Math.ceil(around + body.scrollHeight + 6);
  };
  /** Make cards as tall as their text: `grow` only ever makes one taller (after writing on it). */
  const fitCards = (ids: Iterable<string>, grow: boolean) => {
    const sizes: [Y.Map<unknown>, number][] = [];
    for (const id of ids) {
      const m = maps.nodes.get(id);
      const h = contentHeight(id);
      if (!m || h === null || m.get("type") === "group" || m.get("folded") === true) continue;
      const now = num(m.get("height"), 60);
      const want = Math.max(40, grow ? Math.min(h, Math.max(now, MAX_AUTO_HEIGHT)) : h);
      if (grow ? want > now : want !== now) sizes.push([m, want]);
    }
    if (sizes.length) change(() => sizes.forEach(([m, h]) => m.set("height", h)));
  };
  // Leaving a card you've written on makes it tall enough for what you wrote.
  const editingNow = useRef<string | null>(null);
  const setEditing = useCallback(
    (id: string | null) => {
      const was = editingNow.current;
      if (was && was !== id && !readOnly) fitCards([was], true);
      editingNow.current = id;
      setEditingRaw(id);
    },
    [maps, readOnly],
  );
  const fold = useCallback(
    (id: string, folded: boolean) => {
      const m = maps.nodes.get(id);
      if (m) change(() => setField(m, "folded", folded ? true : undefined));
      if (folded && editingNow.current === id) setEditing(null);
    },
    [maps, change, setEditing],
  );

  // Others' selections, shown as a coloured outline (as the editor shows their cursors).
  useEffect(() => {
    const aw = props.awareness;
    aw.setLocalStateField("board", { selected: [...selected] });
  }, [selected, props.awareness]);
  useEffect(() => {
    const aw = props.awareness;
    const read = () => {
      const m = new Map<string, string>();
      aw.getStates().forEach((s, clientId) => {
        if (clientId === ydoc.clientID) return;
        for (const id of (s.board?.selected as string[] | undefined) ?? []) m.set(id, s.user?.color ?? "");
      });
      setOthers(m);
    };
    aw.on("change", read);
    read();
    return () => aw.off("change", read);
  }, [props.awareness, ydoc]);

  const byId = useMemo(() => new Map(canvas.nodes.map((n) => [n.id, n])), [canvas]);
  const nodes: Node<{ item: CanvasItem }>[] = useMemo(
    () =>
      canvas.nodes.map((item, i) => ({
        id: item.id,
        type: (item.type as string) in NODE_TYPES ? (item.type as string) : "text",
        position: { x: num(item.x, 0), y: num(item.y, 0) },
        width: num(item.width, 250),
        height: isFolded(item) ? FOLDED_HEIGHT : num(item.height, 60),
        data: { item },
        selected: selected.has(item.id),
        // Groups sit behind cards, whatever their place in the file.
        zIndex: item.type === "group" ? i - 100_000 : i,
        draggable: !readOnly,
        selectable: true,
        connectable: !readOnly,
      })),
    [canvas, selected, readOnly],
  );
  const edges: Edge[] = useMemo(
    () =>
      canvas.edges
        .filter((e) => byId.has(e.fromNode as string) && byId.has(e.toNode as string))
        .map((e) => {
          const from = byId.get(e.fromNode as string)!;
          const to = byId.get(e.toNode as string)!;
          const c = colourProps(e.color);
          // The arrowhead takes the line's colour (a selected arrow's, the accent).
          const head = selectedEdges.has(e.id) ? "var(--accent)" : typeof e.color !== "string" || !e.color ? "var(--muted)" : /^[1-6]$/.test(e.color) ? `var(--tc-${PRESETS[Number(e.color) - 1]!.label.toLowerCase()})` : e.color;
          const arrow = { type: MarkerType.ArrowClosed, width: 18, height: 18, color: head };
          const line = e.line === "dashed" || e.line === "dotted" ? ` ${e.line}` : "";
          return {
            id: e.id,
            source: from.id,
            target: to.id,
            sourceHandle: SIDES.includes(e.fromSide as Side) ? (e.fromSide as string) : facing(from, to),
            targetHandle: SIDES.includes(e.toSide as Side) ? (e.toSide as string) : facing(to, from),
            label: typeof e.label === "string" ? e.label : undefined,
            markerEnd: e.toEnd === "none" ? undefined : arrow,
            markerStart: e.fromEnd === "arrow" ? arrow : undefined,
            type: EDGE_TYPE[e.path as string],
            className: `board-edge${c.className}${line}`,
            style: c.style as React.CSSProperties,
            selected: selectedEdges.has(e.id),
            interactionWidth: 24,
          };
        }),
    [canvas, byId, selectedEdges],
  );

  // A group carries the cards inside it when it moves, as in other canvas editors.
  const carried = useRef<{ group: string; ids: string[] } | null>(null);
  const onNodesChange = useCallback(
    (changes: NodeChange<Node<{ item: CanvasItem }>>[]) => {
      let sel: Set<string> | null = null;
      const writes: (() => void)[] = [];
      // Smart guides (F43): one card being dragged lines up with the others' edges and middles.
      const moving = changes.filter((c) => c.type === "position" && c.dragging);
      const lone = moving.length === 1 && !snap && !readOnly ? moving[0]! : null;
      if (!moving.length && guides.length && changes.some((c) => c.type === "position")) setGuides([]);
      for (const ch of changes) {
        if (ch.type === "select") {
          sel ??= new Set(selected);
          if (ch.selected) sel.add(ch.id);
          else sel.delete(ch.id);
        } else if (readOnly) continue;
        else if (ch.type === "position" && ch.position) {
          const m = maps.nodes.get(ch.id);
          if (!m) continue;
          let x = Math.round(ch.position.x);
          let y = Math.round(ch.position.y);
          if (ch === lone && m.get("type") !== "group") {
            const me = byId.get(ch.id);
            const frame = (n: CanvasItem) => ({ x: num(n.x, 0), y: num(n.y, 0), w: num(n.width, 250), h: isFolded(n) ? FOLDED_HEIGHT : num(n.height, 60) });
            if (me) {
              const a = alignTo({ ...frame(me), x, y }, canvas.nodes.filter((n) => n.id !== ch.id && n.type !== "group").map(frame), 6 / flow.getZoom());
              x = Math.round(a.x);
              y = Math.round(a.y);
              setGuides(a.guides);
            }
          }
          const dx = x - num(m.get("x"), 0);
          const dy = y - num(m.get("y"), 0);
          if (m.get("type") === "group") {
            if (!carried.current || carried.current.group !== ch.id) carried.current = { group: ch.id, ids: inside(canvas.nodes, byId.get(ch.id)!) };
            for (const id of carried.current.ids) {
              const c = maps.nodes.get(id);
              if (c && !changes.some((o) => o.type === "position" && o.id === id)) writes.push(() => (c.set("x", num(c.get("x"), 0) + dx), c.set("y", num(c.get("y"), 0) + dy)));
            }
          }
          writes.push(() => (m.set("x", x), m.set("y", y)));
          if (!ch.dragging && carried.current?.group === ch.id) carried.current = null;
        } else if (ch.type === "dimensions" && ch.dimensions && ch.resizing) {
          const m = maps.nodes.get(ch.id);
          if (m) writes.push(() => (m.set("width", Math.round(ch.dimensions!.width)), m.set("height", Math.round(ch.dimensions!.height))));
        } else if (ch.type === "remove") {
          writes.push(() => removeNode(ch.id));
        }
      }
      if (writes.length) change(() => writes.forEach((w) => w()));
      if (sel) setSelected(sel);
    },
    [selected, readOnly, maps, canvas, byId, change, snap, guides.length],
  );

  const removeNode = (id: string) => {
    maps.nodes.delete(id);
    maps.edges.forEach((e, eid) => {
      if (e.get("fromNode") === id || e.get("toNode") === id) maps.edges.delete(eid);
    });
  };

  const onEdgesChange = useCallback(
    (changes: EdgeChange[]) => {
      let sel: Set<string> | null = null;
      const gone: string[] = [];
      for (const ch of changes) {
        if (ch.type === "select") {
          sel ??= new Set(selectedEdges);
          if (ch.selected) sel.add(ch.id);
          else sel.delete(ch.id);
        } else if (ch.type === "remove" && !readOnly) gone.push(ch.id);
      }
      if (gone.length) change(() => gone.forEach((id) => maps.edges.delete(id)));
      if (sel) setSelectedEdges(sel);
    },
    [selectedEdges, readOnly, maps, change],
  );

  const onConnect = useCallback(
    (c: Connection) => {
      if (readOnly || !c.source || !c.target || c.source === c.target) return;
      const id = newId();
      change(() => {
        const m = new Y.Map<unknown>();
        maps.edges.set(id, m);
        m.set("z", topZ(maps.edges));
        m.set("fromNode", c.source);
        if (c.sourceHandle) m.set("fromSide", c.sourceHandle);
        m.set("toNode", c.target);
        if (c.targetHandle) m.set("toSide", c.targetHandle);
      });
      void askKind.current(id);
    },
    [readOnly, maps, change],
  );

  /** Where a new card goes: the middle of what's on screen, nudged so cards don't stack. */
  const nudge = useRef(0);
  const centre = () => {
    const el = document.querySelector(".board .react-flow");
    const r = el?.getBoundingClientRect();
    const p = flow.screenToFlowPosition({ x: (r?.left ?? 0) + (r?.width ?? 600) / 2, y: (r?.top ?? 0) + (r?.height ?? 400) / 2 });
    const n = (nudge.current = (nudge.current + 1) % 6);
    return { x: Math.round(p.x - 130 + n * 24), y: Math.round(p.y - 80 + n * 24) };
  };

  /** Where the pointer last was over the board (in the board's own coordinates), for Paste. */
  const pointer = useRef<{ x: number; y: number } | null>(null);
  /** A card whose top-left corner is a little up and left of a point on the screen. */
  const under = (clientX: number, clientY: number) => {
    const p = flow.screenToFlowPosition({ x: clientX, y: clientY });
    return { x: Math.round(p.x - 20), y: Math.round(p.y - 20) };
  };

  const addNode = (fields: Record<string, unknown>, size = { width: 260, height: 160 }, place?: { x: number; y: number }) => {
    const id = newId();
    const at = place ?? centre();
    change(() => {
      const m = new Y.Map<unknown>();
      maps.nodes.set(id, m);
      m.set("z", fields.type === "group" ? -1 : topZ(maps.nodes));
      for (const [k, v] of Object.entries({ ...fields, ...at, ...size })) setField(m, k, v);
    });
    setSelected(new Set([id]));
    return id;
  };

  const oneArrow = selectedEdges.size === 1 ? [...selectedEdges][0]! : null;
  const actions: BoardActions = {
    hasSelection: selected.size > 0,
    hasArrow: !!oneArrow,
    remove: () => remove(),
    front: () => order(true),
    back: () => order(false),
    labelArrow: () => oneArrow && void labelEdge(oneArrow),
    reverse: () => oneArrow && reverseEdge(oneArrow),
    connect: () => void connectTo(),
    arrows: () => void listArrows(),
    relation: oneArrow && arrowNotes(oneArrow) ? () => makeRelation(oneArrow) : null,
    addText: () => {
      const id = addNode({ type: "text", text: "" }, { width: 260, height: 120 });
      setEditing(id);
    },
    addShape: (shape: string) => {
      const id = addNode({ type: "text", text: "", ...(shape === "rectangle" ? {} : { shape }) }, shape === "diamond" ? { width: 220, height: 160 } : { width: 220, height: 120 });
      setEditing(id);
    },
    // The selected text cards take a shape (Rectangle is a plain card again).
    shape: [...selected].some((id) => maps.nodes.get(id)?.get("type") === "text")
      ? (shape: string) =>
          change(() => {
            for (const id of selected) {
              const m = maps.nodes.get(id);
              if (m?.get("type") === "text") setField(m, "shape", shape === "rectangle" ? undefined : shape);
            }
          })
      : null,
    addNote: async () => {
      const picked = await chooseDialog({
        title: "Add a note to the board",
        options: props.notes.map((n) => ({ value: n.path, label: n.title, hint: n.path.includes("/") ? n.path.slice(0, n.path.lastIndexOf("/")) : undefined, icon: BOARD_FILE.test(n.path) ? "graph" : "file" })),
        placeholder: "Find a note or board",
      });
      if (picked) void relate(addNode({ type: "file", file: picked }, BOARD_FILE.test(picked) ? { width: 320, height: 240 } : { width: 400, height: 400 }));
    },
    newNote: async () => {
      const title = await promptDialog({ title: "New note on the board", label: "Title", placeholder: "An idea", action: "Create" });
      if (!title) return;
      try {
        const made = await api<Note>(`/vaults/${props.vaultId}/notes`, { body: { path: props.folder ? `${props.folder}/${title}` : title, content: "" } });
        addNode({ type: "file", file: made.path }, { width: 400, height: 300 });
        toast(`Made “${made.title}”`, { action: { label: "Open", run: () => navigate(noteUrl(props.vaultId, made.id)) } });
      } catch (e) {
        toastError(e);
      }
    },
    addLink: async () => {
      const url = await promptDialog({ title: "Add a link", label: "Web address", placeholder: "https://…", action: "Add" });
      if (!url) return;
      const full = /^[a-z]+:\/\//i.test(url) ? url : `https://${url}`;
      addNode({ type: "link", url: full }, { width: 320, height: 120 });
    },
    addGroup: async () => {
      const label = await promptDialog({ title: "Group", label: "Name", placeholder: "Ideas", action: "Group" });
      if (label === null) return;
      const chosen = canvas.nodes.filter((n) => selected.has(n.id));
      if (!chosen.length) return void addNode({ type: "group", label }, { width: 600, height: 400 });
      const pad = 40;
      const x = Math.min(...chosen.map((n) => num(n.x, 0))) - pad;
      const y = Math.min(...chosen.map((n) => num(n.y, 0))) - pad - 20;
      const w = Math.max(...chosen.map((n) => num(n.x, 0) + num(n.width, 0))) + pad - x;
      const h = Math.max(...chosen.map((n) => num(n.y, 0) + num(n.height, 0))) + pad - y;
      const id = newId();
      change(() => {
        const m = new Y.Map<unknown>();
        maps.nodes.set(id, m);
        m.set("z", -1);
        for (const [k, v] of Object.entries({ type: "group", label, x, y, width: w, height: h })) setField(m, k, v);
      });
    },
    fold: () => {
      const cards = [...selected].map((id) => maps.nodes.get(id)).filter((m): m is Y.Map<unknown> => !!m && m.get("type") !== "group");
      if (!cards.length) return toast("Select the cards to fold");
      const all = cards.every((m) => m.get("folded") === true);
      change(() => cards.forEach((m) => setField(m, "folded", all ? undefined : true)));
      if (!all) setEditing(null);
    },
    write: oneWritable() ? () => write(oneWritable()!) : null,
    fitText: () => (selected.size ? fitCards(selected, false) : toast("Select the cards to fit")),
    toNote: oneText() ? () => void textToNote(oneText()!) : null,
    snap,
    toggleSnap: () => {
      const on = !snap;
      setSnap(on);
      try {
        localStorage.setItem(SNAP_KEY, on ? "1" : "0");
      } catch {}
      toast(on ? "Cards snap to the grid" : "Cards move freely, lining up with each other");
    },
    details,
    toggleDetails: () => {
      const on = !details;
      setDetails(on);
      try {
        localStorage.setItem(DETAILS_KEY, on ? "1" : "0");
      } catch {}
      toast(on ? "Note cards show their type, tags and properties" : "Note cards show only their text");
    },
    group: oneGroup() ? { arrange: () => change(() => arrange(maps.nodes, oneGroup()!)), fit: () => change(() => fitGroup(maps.nodes, oneGroup()!)), rename: () => void renameGroup(oneGroup()!) } : null,
    arrowStyle: () => void pickArrowLook(),
    fit: () => void flow.fitView({ padding: 0.15, duration: 300 }),
    // Tidy up: a selected group's cards are laid out inside it; otherwise cards are moved apart.
    tidy: () =>
      change(() => {
        const groups = [...selected].filter((id) => maps.nodes.get(id)?.get("type") === "group");
        for (const g of groups) arrange(maps.nodes, g);
        if (!groups.length || groups.length < selected.size) tidy(maps.nodes, selected.size ? selected : null);
      }),
    related: (() => {
      const one = selected.size === 1 ? [...selected][0]! : null;
      return one && noteOfCard(one) && !readOnly ? () => void addRelated(one) : null;
    })(),
    mindMap: () => {
      const root = [...selected][0];
      if (!root) return toast("Select the card the map grows from");
      change(() => mindMap(maps.nodes, maps.edges, root));
    },
  };
  useEffect(() => {
    props.onActions(actions);
  });
  useEffect(() => () => props.onActions(null), []);

  /** The one selected card, when it can be written on: a text card, or a note shown whole. */
  function oneWritable(): string | null {
    if (readOnly || selected.size !== 1) return null;
    const id = [...selected][0]!;
    const m = maps.nodes.get(id);
    if (m?.get("type") === "text") return id;
    const file = String(m?.get("file") ?? "");
    const beside = props.besideId != null && props.notes.find((n) => n.id === props.besideId)?.path.toLowerCase() === file.toLowerCase();
    return m?.get("type") === "file" && NOTE_FILE.test(file) && typeof m.get("subpath") !== "string" && props.noteSession && !beside ? id : null;
  }
  // A note opened beside the board is written on there, so its card stops being written on.
  useEffect(() => {
    const id = editingNow.current;
    if (!id || props.besideId == null) return;
    const file = String(maps.nodes.get(id)?.get("file") ?? "").toLowerCase();
    if (props.notes.find((n) => n.id === props.besideId)?.path.toLowerCase() === file) setEditing(null);
  }, [props.besideId]);
  // The pane takes room from the board, so the card whose note it shows may now be under it:
  // slide the board (at the same zoom) to bring that card back into view.
  useEffect(() => {
    if (props.besideId == null) return;
    const path = props.notes.find((n) => n.id === props.besideId)?.path.toLowerCase();
    const item = path && canvas.nodes.find((n) => n.type === "file" && String(n.file ?? "").toLowerCase() === path);
    if (!item) return;
    const t = setTimeout(() => {
      const card = host.current?.querySelector(`.react-flow__node[data-id="${CSS.escape(item.id)}"]`)?.getBoundingClientRect();
      const board = host.current?.getBoundingClientRect();
      if (!card || !board) return;
      const inView = card.left >= board.left && card.right <= board.right && card.top >= board.top && card.bottom <= board.bottom;
      if (!inView) void flow.setCenter(num(item.x, 0) + num(item.width, 250) / 2, num(item.y, 0) + num(item.height, 60) / 2, { zoom: flow.getZoom(), duration: 200 });
    }, 80);
    return () => clearTimeout(t);
  }, [props.besideId]);
  /** The one selected thing, when it's a group. */
  function oneGroup(): string | null {
    if (readOnly || selected.size !== 1) return null;
    const id = [...selected][0]!;
    return maps.nodes.get(id)?.get("type") === "group" ? id : null;
  }
  async function renameGroup(id: string) {
    const m = maps.nodes.get(id);
    if (!m || readOnly) return;
    const label = await promptDialog({ title: "Name the group", label: "Name", value: typeof m.get("label") === "string" ? (m.get("label") as string) : "", placeholder: "Ideas", action: "Save" });
    if (label !== null) change(() => setField(m, "label", label || undefined));
    host.current?.focus();
  }
  /** Draw the selected arrows another way. */
  function lookArrows(fields: Record<string, string | undefined>) {
    change(() => {
      for (const id of selectedEdges) {
        const m = maps.edges.get(id);
        if (m) for (const [k, v] of Object.entries(fields)) setField(m, k, v);
      }
    });
  }
  /** Whether every selected arrow is already drawn this way (for the tick in the menu). */
  const looksLike = (fields: Record<string, string | undefined>) =>
    selectedEdges.size > 0 && [...selectedEdges].every((id) => Object.entries(fields).every(([k, v]) => (maps.edges.get(id)?.get(k) ?? undefined) === v));
  async function pickArrowLook() {
    if (readOnly || !selectedEdges.size) return toast("Select the arrow first");
    const picked = await chooseDialog({ title: selectedEdges.size === 1 ? "Draw the arrow as…" : `Draw ${selectedEdges.size} arrows as…`, options: ARROW_LOOKS.map((l) => ({ value: l.label, label: l.label, icon: looksLike(l.fields) ? "check-plain" : "arrow-right" })), placeholder: "Dashed, straight, both ways…" });
    const look = ARROW_LOOKS.find((l) => l.label === picked);
    if (look) lookArrows(look.fields);
    host.current?.focus();
  }
  /** Write on a card (double-click does the same; this is the way by touch and keyboard). */
  function write(id: string) {
    fold(id, false);
    setEditing(id);
  }
  /** The one selected card, when it's a text card. */
  function oneText(): string | null {
    if (readOnly || selected.size !== 1) return null;
    const id = [...selected][0]!;
    return maps.nodes.get(id)?.get("type") === "text" ? id : null;
  }
  /** A text card becomes a note of its own (its first line the title), still on the same card. */
  async function textToNote(id: string) {
    const m = maps.nodes.get(id);
    if (!m) return;
    const text = String(m.get("text") ?? "");
    const title = await promptDialog({ title: "Make this card a note", label: "Title", value: firstLine(text).replace(/[\\/:*?"<>|#^]/g, " ").trim(), placeholder: "An idea", action: "Make the note" });
    if (!title) return;
    try {
      const made = await api<Note>(`/vaults/${props.vaultId}/notes`, { body: { path: props.folder ? `${props.folder}/${title}` : title, content: text } });
      change(() => {
        setField(m, "type", "file");
        setField(m, "file", made.path);
        setField(m, "text", undefined);
      });
      toast(`Made “${made.title}”`, { undo: () => undo.undo() });
    } catch (e) {
      toastError(e);
    }
  }
  /** What's pasted becomes a card where the pointer is: a picture, a link, or text. */
  async function pasteCards(data: DataTransfer) {
    const at = pointer.current ?? undefined;
    const pictures = [...data.files].filter((f) => f.type.startsWith("image/") || f.type === "application/pdf");
    if (pictures.length) {
      let i = 0;
      for (const file of pictures) {
        const form = new FormData();
        const ext = file.type.split("/")[1]?.replace("jpeg", "jpg") ?? "png";
        form.append("file", file, file.name && !/^image\.\w+$/i.test(file.name) ? file.name : `Pasted image.${ext}`);
        try {
          const { path } = await api<{ path: string }>(`/vaults/${props.vaultId}/files`, { form });
          addNode({ type: "file", file: path }, PDF_FILE.test(path) ? { width: 420, height: 520 } : { width: 320, height: 240 }, at && { x: at.x + i * 24, y: at.y + i * 24 });
          i++;
        } catch (e) {
          toastError(e);
        }
      }
      return;
    }
    const text = data.getData("text/plain").trim();
    if (!text) return;
    if (/^https?:\/\/\S+$/i.test(text)) return void addNode({ type: "link", url: text }, { width: 320, height: 120 }, at);
    const lines = text.split("\n").length;
    const id = addNode({ type: "text", text }, { width: 320, height: Math.min(400, 48 + lines * 24) }, at);
    requestAnimationFrame(() => requestAnimationFrame(() => fitCards([id], true)));
  }

  function colour(c: string | null) {
    change(() => {
      for (const id of selected) {
        const m = maps.nodes.get(id);
        if (m) setField(m, "color", c ?? undefined);
      }
      for (const id of selectedEdges) {
        const m = maps.edges.get(id);
        if (m) setField(m, "color", c ?? undefined);
      }
    });
  }
  function order(front: boolean) {
    change(() => {
      let z = front ? topZ(maps.nodes) : Math.min(0, ...[...maps.nodes.values()].map((m) => num(m.get("z"), 0))) - selected.size;
      for (const id of selected) maps.nodes.get(id)?.set("z", z++);
    });
  }
  function remove() {
    const n = selected.size + selectedEdges.size;
    change(() => {
      for (const id of selected) removeNode(id);
      for (const id of selectedEdges) maps.edges.delete(id);
    });
    setSelected(new Set());
    setSelectedEdges(new Set());
    if (n) toast(`Removed ${n === 1 ? "it" : `${n} things`} from the board`, { undo: () => undo.undo() });
  }
  /** The note a card shows, when it's a note card (read from the live board, not the last draw). */
  function noteOfCard(cardId: unknown): NoteSummary | undefined {
    const m = maps.nodes.get(String(cardId));
    const f = m?.get("type") === "file" ? String(m.get("file") ?? "") : "";
    return NOTE_FILE.test(f) ? props.notes.find((n) => n.path.toLowerCase() === f.toLowerCase()) : undefined;
  }

  /** Add related notes: every note the selected card's note links to, is linked from, or has a
   *  relationship with, that isn't on the board yet, in columns to its right, then the arrows
   *  between them all. (This is what the graph view was for.) */
  async function addRelated(cardId: string) {
    const me = noteOfCard(cardId);
    const at = maps.nodes.get(cardId);
    if (!me || !at || readOnly) return;
    let links: NoteLinks;
    try {
      links = await api<NoteLinks>(`/vaults/${props.vaultId}/notes/${me.id}/links`);
    } catch (e) {
      return toastError(e);
    }
    const here = new Set<number>();
    maps.nodes.forEach((_, id) => {
      const n = noteOfCard(id);
      if (n) here.add(n.id);
    });
    const ids = [...new Set([...links.relations.map((r) => r.id), ...links.outgoing.map((o) => o.id), ...links.backlinks.map((b) => b.id)])].filter((id): id is number => id !== null && !here.has(id));
    const found = ids
      .map((id) => props.notes.find((n) => n.id === id))
      .filter((n): n is NoteSummary => !!n && NOTE_FILE.test(n.path))
      .sort((a, b) => a.title.localeCompare(b.title));
    if (!found.length) return void toast(`Every note related to “${me.title}” is on the board already`);
    const MOST = 40;
    const add = found.slice(0, MOST);
    // Columns of four to the right of the card, each card stepping down past whatever is there.
    const W = 320;
    const H = 200;
    const GAP = 40;
    const x0 = num(at.get("x"), 0) + num(at.get("width"), 250) + 160;
    const y0 = num(at.get("y"), 0);
    const taken: { x: number; y: number; w: number; h: number }[] = [];
    maps.nodes.forEach((m) => m.get("type") !== "group" && taken.push({ x: num(m.get("x"), 0), y: num(m.get("y"), 0), w: num(m.get("width"), 250), h: num(m.get("height"), 60) }));
    const hits = (b: { x: number; y: number; w: number; h: number }) => taken.find((t) => b.x < t.x + t.w + GAP / 2 && t.x < b.x + b.w + GAP / 2 && b.y < t.y + t.h + GAP / 2 && t.y < b.y + b.h + GAP / 2);
    const made: string[] = [];
    change(() => {
      add.forEach((n, i) => {
        const b = { x: x0 + Math.floor(i / 4) * (W + GAP), y: y0 + (i % 4) * (H + GAP), w: W, h: H };
        for (let guard = 0, hit = hits(b); hit && guard < 400; guard++, hit = hits(b)) b.y = hit.y + hit.h + GAP;
        taken.push(b);
        const id = newId();
        const m = new Y.Map<unknown>();
        maps.nodes.set(id, m);
        m.set("z", topZ(maps.nodes));
        for (const [k, v] of Object.entries({ type: "file", file: n.path, x: b.x, y: b.y, width: W, height: H })) setField(m, k, v);
        made.push(id);
      });
    });
    setSelected(new Set(made));
    toast(`Added ${made.length === 1 ? `“${add[0]!.title}”` : `${made.length} notes`} related to “${me.title}”${found.length > MOST ? `; ${found.length - MOST} more are left (choose it again for them)` : ""}`, { undo: () => undo.undo() });
    // The arrows: from this note to each of them, then between the new ones themselves.
    await relate(cardId);
    for (const id of made) await relate(id);
  }

  // An arrow drawn between two notes is asked what it means (F44): a kind of relationship, which
  // is written into the note it starts from as a property (so it holds off the board, and goes
  // out as an AI-XF typed link) and labels the arrow; or nothing, and it stays a plain arrow.
  const askKind = useRef<(edgeId: string) => Promise<void>>(async () => {});
  askKind.current = async (edgeId: string) => {
    const e = maps.edges.get(edgeId);
    const from = noteOfCard(e?.get("fromNode"));
    const to = noteOfCard(e?.get("toNode"));
    if (!e || !from || !to || from.id === to.id || readOnly) return;
    const kinds = typesState().kinds;
    const picked = await chooseDialog({
      title: `How does “${from.title}” relate to “${to.title}”?`,
      message: "A kind is written into the note as a property, so the relationship holds off the board too. Escape leaves a plain arrow.",
      options: [...kinds.map((k) => ({ value: k.rel, label: k.label, hint: k.hint, icon: "arrow-right" })), { value: "", label: "Just an arrow", hint: "Nothing is written into the notes", icon: "x" }],
      placeholder: "Part of, depends on, supports…",
    });
    host.current?.focus();
    const kind = kinds.find((k) => k.rel === picked);
    if (!kind || !maps.edges.has(edgeId)) return;
    try {
      const undoProp = await editRelations(props.vaultId, [{ note: from.id, key: propKey(kind), add: linkFor(to, props.notes) }]);
      change(() => setField(e, "label", kind.label));
      toast(`${from.title} → ${kind.label} → ${to.title}`, {
        undo: async () => {
          if (undoProp) await undoProp();
          if (maps.edges.has(edgeId)) change(() => setField(e, "label", undefined));
        },
      });
    } catch (err) {
      toastError(err);
    }
  };

  // A note put on the board brings its arrows (F44): the relationships and links it has with the
  // notes already here, each way, a relationship's kind as the arrow's label.
  async function relate(cardId: string) {
    const me = noteOfCard(cardId);
    if (!me || readOnly) return;
    let links: NoteLinks;
    try {
      links = await api<NoteLinks>(`/vaults/${props.vaultId}/notes/${me.id}/links`);
    } catch {
      return; // offline, or the note has just gone: the card is there, without arrows
    }
    // Each note's card: the new one for this note, the first found for the others.
    const cardOf = new Map<number, string>([[me.id, cardId]]);
    maps.nodes.forEach((_, id) => {
      const n = noteOfCard(id);
      if (n && !cardOf.has(n.id)) cardOf.set(n.id, id);
    });
    const joined = new Set<string>();
    maps.edges.forEach((e) => joined.add(`${e.get("fromNode")}>${e.get("toNode")}`));
    const fresh = arrowsFor(me.id, links, new Set(cardOf.keys()), (p) => relationKind(p)?.label ?? p)
      .map((a) => ({ from: cardOf.get(a.from)!, to: cardOf.get(a.to)!, label: a.label }))
      // Not where an arrow is already; a plain link not where one runs the other way either.
      .filter((a) => !joined.has(`${a.from}>${a.to}`) && (a.label !== null || !joined.has(`${a.to}>${a.from}`)));
    // Two notes that link to each other plainly get one arrow with a head at each end.
    const drawn = fresh.filter((a) => a.label !== null || !fresh.some((b) => b.label === null && b.from === a.to && b.to === a.from && a.from > a.to));
    if (!drawn.length || !maps.nodes.has(cardId)) return;
    change(() => {
      for (const a of drawn) {
        const m = new Y.Map<unknown>();
        maps.edges.set(newId(), m);
        m.set("z", topZ(maps.edges));
        m.set("fromNode", a.from);
        m.set("toNode", a.to);
        if (a.label) m.set("label", a.label);
        else if (fresh.some((b) => b.label === null && b.from === a.to && b.to === a.from)) m.set("fromEnd", "arrow");
      }
    });
    toast(`Drew ${drawn.length === 1 ? "an arrow" : `${drawn.length} arrows`} from “${me.title}”'s links and relationships`, { undo: () => undo.undo() });
  }

  /** The notes at each end of an arrow, when both ends are note cards. */
  function arrowNotes(edgeId: string) {
    const e = canvas.edges.find((x) => x.id === edgeId);
    const note = (nid: unknown) => {
      const f = byId.get(nid as string)?.file;
      return typeof f === "string" && NOTE_FILE.test(f) ? props.notes.find((n) => n.path.toLowerCase() === f.toLowerCase()) : undefined;
    };
    const from = e && note(e.fromNode);
    const to = e && note(e.toNode);
    return from && to && from.id !== to.id ? { from, to, label: typeof e!.label === "string" ? e!.label : "" } : null;
  }

  // An arrow made into a relationship (F16, F31): the builder opens with the arrow's two notes and
  // its label as the kind, and writes a property of the note it starts from, so the connection
  // holds outside the board too. The arrow stays.
  function makeRelation(edgeId: string) {
    const ends = arrowNotes(edgeId);
    if (!ends) return;
    openRelationshipBuilder({ vaultId: props.vaultId, notes: props.notes, from: ends.from.id, to: ends.to.id, kind: ends.label.trim() || undefined });
  }

  // Reverse (F31): the arrow's ends and sides change places and its heads stay where they are,
  // so it points the other way. One change, so one Undo.
  function reverseEdge(id: string) {
    const m = maps.edges.get(id);
    if (!m || readOnly) return;
    const e = canvas.edges.find((x) => x.id === id);
    change(() => {
      const [fn, tn, fs, ts] = [m.get("fromNode"), m.get("toNode"), m.get("fromSide"), m.get("toSide")];
      m.set("fromNode", tn);
      m.set("toNode", fn);
      setField(m, "fromSide", ts ?? undefined);
      setField(m, "toSide", fs ?? undefined);
    });
    if (e) toast(`Turned round: ${arrowSentence({ ...e, fromNode: e.toNode, toNode: e.fromNode }, byId, props.notes)}`, { undo: () => undo.undo() });
  }

  // Connect to… (F31, WCAG 2.5.7): the other card from a list, so an arrow never needs a drag.
  async function connectTo() {
    if (readOnly || selected.size !== 1) return toast("Select the card the arrow starts from");
    const fromId = [...selected][0]!;
    const from = byId.get(fromId);
    const options = canvas.nodes
      .filter((n) => n.id !== fromId)
      .map((n) => ({ value: n.id, label: cardName(n, props.notes), icon: (n.type === "file" ? "file" : n.type === "link" ? "globe" : n.type === "group" ? "rows" : "text") }));
    if (!options.length) return toast("There's no other card to join it to");
    const to = await chooseDialog({ title: `Arrow from “${cardName(from, props.notes)}” to…`, options, placeholder: "Find a card" });
    if (!to) return;
    const id = newId();
    change(() => {
      const m = new Y.Map<unknown>();
      maps.edges.set(id, m);
      m.set("z", topZ(maps.edges));
      m.set("fromNode", fromId);
      m.set("toNode", to);
    });
    setSelected(new Set());
    setSelectedEdges(new Set([id]));
    if (noteOfCard(fromId) && noteOfCard(to)) return void askKind.current(id);
    toast(`Joined ${cardName(from, props.notes)} → ${cardName(byId.get(to), props.notes)}`, { undo: () => undo.undo() });
    host.current?.focus();
  }

  // Arrows on this board (F31): every arrow as a sentence; choosing one selects it and brings it
  // into view, so a screen reader can follow the board and act on an arrow.
  async function listArrows() {
    const drawn = canvas.edges.filter((e) => byId.has(e.fromNode as string) && byId.has(e.toNode as string));
    if (!drawn.length) return toast("There are no arrows on this board yet");
    const id = await chooseDialog({
      title: `Arrows on this board (${drawn.length})`,
      options: drawn.map((e) => ({ value: e.id, label: arrowSentence(e, byId, props.notes), icon: "arrow-right" })),
      placeholder: "Find an arrow",
    });
    if (!id) return;
    const e = drawn.find((x) => x.id === id)!;
    setSelected(new Set());
    setSelectedEdges(new Set([id]));
    void flow.fitView({ nodes: [{ id: e.fromNode as string }, { id: e.toNode as string }], padding: 0.3, duration: 300, maxZoom: 1 });
    host.current?.focus();
  }

  async function labelEdge(id: string) {
    const m = maps.edges.get(id);
    if (!m || readOnly) return;
    const label = await promptDialog({ title: "Label the arrow", label: "Label", value: typeof m.get("label") === "string" ? (m.get("label") as string) : "", action: "Save" });
    if (label !== null) change(() => setField(m, "label", label || undefined));
  }

  // ⌘Z / ⇧⌘Z for the board's own history; Delete removes what's selected.
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("textarea, input, .cm-editor, [contenteditable]")) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) undo.redo();
        else undo.undo();
      } else if (!readOnly && (e.key === "Delete" || e.key === "Backspace") && (selected.size || selectedEdges.size)) {
        e.preventDefault();
        remove();
      } else if (!readOnly && e.key === "Enter" && selected.size === 1) {
        const id = [...selected][0]!;
        // Enter writes on the card: a text card, or a note shown whole.
        if (oneWritable() === id) (e.preventDefault(), write(id));
      }
    };
    // Paste, with the board (not a box on it) holding the keyboard.
    const onPaste = (e: ClipboardEvent) => {
      if (readOnly || !e.clipboardData || (e.target as HTMLElement).closest?.("textarea, input, .cm-editor, [contenteditable]")) return;
      e.preventDefault();
      void pasteCards(e.clipboardData);
    };
    const onPointer = (e: PointerEvent) => {
      pointer.current = (e.target as HTMLElement).closest(".react-flow") ? under(e.clientX, e.clientY) : null;
    };
    // A note dragged from the file panel and let go over the board (web/lib/useTreeDrag.tsx).
    const onDrop = (e: Event) => {
      const d = (e as CustomEvent<{ path: string; x: number; y: number }>).detail;
      if (readOnly || !d?.path) return;
      putFile(d.path, under(d.x, d.y));
    };
    el.addEventListener("keydown", onKey);
    el.addEventListener("paste", onPaste);
    el.addEventListener("pointermove", onPointer);
    el.addEventListener("cp-board-drop", onDrop);
    return () => {
      el.removeEventListener("keydown", onKey);
      el.removeEventListener("paste", onPaste);
      el.removeEventListener("pointermove", onPointer);
      el.removeEventListener("cp-board-drop", onDrop);
    };
  });

  const ctx: Ctx = useMemo(
    () => ({
      vaultId: props.vaultId,
      notes: props.notes,
      boardPath: props.path,
      readOnly,
      editing,
      setEditing,
      ydoc,
      others,
      openPath: (path: string) => props.onOpenLink(path.replace(/\.md$/i, "")),
      noteSession: props.noteSession,
      tags: props.tags ?? [],
      besideId: props.besideId ?? null,
      fold,
      details,
      rename: (id: string) => void renameGroup(id),
      highlight: (cardId: string, text: string, page: number | null) => highlightCard.current(cardId, text, page),
    }),
    [props.vaultId, props.notes, props.path, readOnly, editing, ydoc, others, props.tags, fold, setEditing, props.besideId, details],
  );

  // Fit once the board has arrived.
  const fitted = useRef(false);
  useEffect(() => {
    if (fitted.current || !props.ready) return;
    fitted.current = true;
    requestAnimationFrame(() => flow.fitView({ padding: 0.15, maxZoom: 1 }));
  }, [props.ready, canvas]);

  // A highlight card (F43 step 7): the words picked on a PDF's card, quoted on a yellow card to
  // its right, under any already there, with an arrow back to the PDF. One Undo takes it away.
  const highlightCard = useRef((_cardId: string, _text: string, _page: number | null) => {});
  highlightCard.current = (cardId, text, page) => {
    const src = canvas.nodes.find((n) => n.id === cardId);
    if (readOnly || !src || typeof src.file !== "string") return;
    const name = src.file.split("/").pop()!;
    const quote = text
      .split("\n")
      .map((l) => `> ${l}`)
      .join("\n");
    const width = 320;
    const height = Math.min(360, 110 + Math.ceil(text.length / 36) * 24);
    const x = num(src.x, 0) + num(src.width, 250) + 80;
    let y = num(src.y, 0);
    const inWay = canvas.nodes.filter((n) => n.id !== cardId && n.type !== "group" && num(n.x, 0) < x + width && num(n.x, 0) + num(n.width, 250) > x);
    for (let guard = 0; guard < 200; guard++) {
      const hit = inWay.find((n) => num(n.y, 0) < y + height + 20 && num(n.y, 0) + num(n.height, 60) + 20 > y);
      if (!hit) break;
      y = num(hit.y, 0) + num(hit.height, 60) + 20;
    }
    const card = newId();
    const arrow = newId();
    change(() => {
      const m = new Y.Map<unknown>();
      maps.nodes.set(card, m);
      m.set("z", topZ(maps.nodes));
      for (const [k, v] of Object.entries({ type: "text", text: `${quote}\n\n[${name}${page ? `, page ${page}` : ""}](<${src.file}>)`, x, y, width, height, color: "3" })) setField(m, k, v);
      const e = new Y.Map<unknown>();
      maps.edges.set(arrow, e);
      e.set("z", topZ(maps.edges));
      e.set("fromNode", card);
      e.set("fromSide", "left");
      e.set("toNode", cardId);
      e.set("toSide", "right");
      e.set("label", "from");
    });
    setSelected(new Set([card]));
    toast("Made a highlight card", { undo: () => undo.undo() });
  };

  // The card library (F43 step 7): open or not is remembered on this device.
  const [library, setLibrary] = useState(() => localStorage.getItem("cp:boardLibrary") === "1");
  const toggleLibrary = () => setLibrary((on) => (localStorage.setItem("cp:boardLibrary", on ? "0" : "1"), !on));
  const filesOn = useMemo(() => new Set(canvas.nodes.filter((n) => n.type === "file" && typeof n.file === "string").map((n) => (n.file as string).toLowerCase())), [canvas]);
  /** Put a note or board on the board (from the file panel or the library), with its arrows. */
  function putFile(path: string, place?: { x: number; y: number }) {
    void relate(addNode({ type: "file", file: path }, BOARD_FILE.test(path) ? { width: 320, height: 240 } : { width: 400, height: 300 }, place));
  }
  /** + → PDF…: choose PDFs from this device; each is stored with the collection's files and put on the board. */
  function addPdf() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/pdf,.pdf";
    input.multiple = true;
    input.onchange = async () => {
      let i = 0;
      for (const file of [...(input.files ?? [])]) {
        const form = new FormData();
        form.append("file", file, file.name);
        try {
          const { path } = await api<{ path: string }>(`/vaults/${props.vaultId}/files`, { form });
          const at = centre();
          addNode({ type: "file", file: path }, { width: 420, height: 520 }, { x: at.x + i * 24, y: at.y + i * 24 });
          i++;
        } catch (e) {
          toastError(e);
        }
      }
    };
    input.click();
  }
  const findFile = (path: string) => {
    const item = canvas.nodes.find((n) => n.type === "file" && typeof n.file === "string" && n.file.toLowerCase() === path.toLowerCase());
    if (!item) return;
    setSelected(new Set([item.id]));
    void flow.setCenter(num(item.x, 0) + num(item.width, 250) / 2, num(item.y, 0) + num(item.height, 60) / 2, { zoom: flow.getZoom(), duration: 200 });
  };

  const empty = props.ready && !canvas.nodes.length;
  const some = selected.size + selectedEdges.size > 0;
  return (
    <BoardCtx.Provider value={ctx}>
      {/* Focusable, so ⌘Z and Delete reach it after a click on empty board or a dialog closing. */}
      <div
        className="board"
        ref={host}
        data-cards={canvas.nodes.length}
        tabIndex={-1}
        onDoubleClick={(e) => {
          // Double-click empty board: a card there, ready to type on.
          if (readOnly || !(e.target as HTMLElement).classList.contains("react-flow__pane")) return;
          const id = addNode({ type: "text", text: "" }, { width: 260, height: 120 }, under(e.clientX, e.clientY));
          setEditing(id);
        }}
        onDragOver={(e) => {
          // A row dragged from the card library.
          if (readOnly || !e.dataTransfer.types.includes(LIBRARY_DRAG)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }}
        onDrop={(e) => {
          const path = e.dataTransfer.getData(LIBRARY_DRAG);
          if (readOnly || !path) return;
          e.preventDefault();
          if (!filesOn.has(path.toLowerCase())) putFile(path, under(e.clientX, e.clientY));
        }}
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onEdgeDoubleClick={(_, e) => void labelEdge(e.id)}
          onPaneClick={() => setEditing(null)}
          onNodeClick={(_, n) => editing && n.id !== editing && setEditing(null)}
          zoomOnDoubleClick={false}
          snapToGrid={snap}
          snapGrid={[GRID, GRID]}
          connectionMode={ConnectionMode.Loose}
          nodesDraggable={!readOnly}
          nodesConnectable={!readOnly}
          elementsSelectable
          deleteKeyCode={null}
          selectionOnDrag={!narrow}
          panOnDrag={narrow ? true : [1, 2]}
          panOnScroll={!narrow}
          zoomOnPinch
          minZoom={0.05}
          maxZoom={4}
          onlyRenderVisibleElements
          proOptions={{ hideAttribution: true }}
          aria-label="Board"
        >
          <Background gap={GRID} size={snap ? 1.6 : 1} />
          {guides.length > 0 && (
            <ViewportPortal>
              {guides.map((g, i) =>
                g.x !== undefined ? (
                  <div key={i} className="board-guide" style={{ left: g.x, top: g.from, height: g.to - g.from, width: 0 }} />
                ) : (
                  <div key={i} className="board-guide" style={{ left: g.from, top: g.y, width: g.to - g.from, height: 0 }} />
                ),
              )}
            </ViewportPortal>
          )}
          {!narrow && <MiniMap pannable zoomable className="board-minimap" />}
          <Panel position="top-left" className="board-toolbar" aria-label="Board">
            {!readOnly && (
              <>
                <Menu
                  label="Add a card"
                  icon="plus"
                  className="icon-btn"
                  items={[
                    { label: "Text", icon: "text", onSelect: actions.addText },
                    { label: "Shape", icon: "shapes", submenu: SHAPES.map((x) => ({ label: x.label, onSelect: () => actions.addShape(x.id) })) },
                    { label: "Note or board…", icon: "file", onSelect: () => void actions.addNote() },
                    { label: "New note…", icon: "plus", onSelect: () => void actions.newNote() },
                    { label: "Link…", icon: "globe", onSelect: () => void actions.addLink() },
                    { label: "PDF…", icon: "upload", onSelect: addPdf },
                    { label: selected.size ? "Group the selection…" : "Group…", icon: "rows", onSelect: () => void actions.addGroup() },
                  ]}
                />
                {some && (
                  <>
                    <Menu
                      label="Colour"
                      icon="sparkle"
                      className="icon-btn"
                      items={[...PRESETS.map((p) => ({ label: p.label, icon: "check-plain", onSelect: () => colour(p.value) })), { label: "No colour", icon: "x", onSelect: () => colour(null) }]}
                    />
                    {selected.size > 0 && (
                      <Menu
                        label="Arrange"
                        icon="sort"
                        className="icon-btn"
                        items={[
                          { label: "Bring to front", icon: "arrow-up", onSelect: () => order(true) },
                          { label: "Send to back", icon: "arrow-down", onSelect: () => order(false) },
                          { label: "Fold or unfold", icon: "chevron", onSelect: actions.fold },
                          { label: "Fit to its text", icon: "width", onSelect: actions.fitText },
                          { label: "Make it a note…", icon: "file", hidden: !actions.toNote, onSelect: () => actions.toNote?.() },
                          { label: "Shape", icon: "shapes", hidden: !actions.shape, submenu: SHAPES.map((x) => ({ label: x.label, onSelect: () => actions.shape?.(x.id) })) },
                          { label: "Add related notes", icon: "link", hidden: !actions.related, onSelect: () => actions.related?.() },
                          { label: "Tidy up", icon: "columns", onSelect: actions.tidy },
                          { label: "Arrange the group", icon: "rows", hidden: !actions.group, onSelect: () => actions.group?.arrange() },
                          { label: "Fit the group to its cards", icon: "width", hidden: !actions.group, onSelect: () => actions.group?.fit() },
                          { label: "Name the group…", icon: "tag", hidden: !actions.group, onSelect: () => actions.group?.rename() },
                          { label: "Mind map from here", icon: "branch", hidden: selected.size !== 1, onSelect: actions.mindMap },
                        ]}
                      />
                    )}
                    {selectedEdges.size > 0 && (
                      <Menu
                        label="Arrow style"
                        icon="branch"
                        className="icon-btn"
                        items={() =>
                          ARROW_LOOKS.flatMap((l, i): MenuItem[] => [
                            ...(i > 0 && ARROW_LOOKS[i - 1]!.part !== l.part ? [MENU_SEPARATOR] : []),
                            { label: l.label, icon: looksLike(l.fields) ? "check-plain" : undefined, onSelect: () => lookArrows(l.fields) },
                          ])
                        }
                      />
                    )}
                    {selectedEdges.size === 1 && (
                      <button className="icon-btn" onClick={() => void labelEdge([...selectedEdges][0]!)} aria-label="Label the arrow" title="Label the arrow">
                        <Icon name="tag" />
                      </button>
                    )}
                    {selectedEdges.size === 1 && (
                      <button className="icon-btn" onClick={() => reverseEdge([...selectedEdges][0]!)} aria-label="Reverse the arrow" title="Reverse the arrow">
                        <Icon name="swap" />
                      </button>
                    )}
                    {oneWritable() && editing !== oneWritable() && (
                      <button className="icon-btn" onClick={() => write(oneWritable()!)} aria-label="Write on the card" title="Write on the card (Enter, or double-click it)">
                        <Icon name="edit" />
                      </button>
                    )}
                    {selected.size === 1 && (
                      <button className="icon-btn" onClick={() => void connectTo()} aria-label="Connect to another card" title="Connect to…">
                        <Icon name="arrow-right" />
                      </button>
                    )}
                    {selectedEdges.size === 1 && arrowNotes([...selectedEdges][0]!) && (
                      <button className="icon-btn" onClick={() => makeRelation([...selectedEdges][0]!)} aria-label="Make this a relationship" title="Make this a relationship…">
                        <Icon name="link" />
                      </button>
                    )}
                    {actions.related && (
                      <button className="icon-btn" onClick={() => actions.related?.()} aria-label="Add related notes" title="Add related notes: everything this note links to or is linked from, with arrows">
                        <Icon name="graph" />
                      </button>
                    )}
                    <button className="icon-btn" onClick={remove} aria-label="Remove from the board" title="Remove from the board (Delete)">
                      <Icon name="trash" />
                    </button>
                  </>
                )}
                <button className="icon-btn" onClick={() => undo.undo()} aria-label="Undo" title="Undo (⌘Z)">
                  <Icon name="undo" />
                </button>
                <button className="icon-btn" onClick={() => undo.redo()} aria-label="Redo" title="Redo (⇧⌘Z)">
                  <Icon name="redo" />
                </button>
              </>
            )}
            {!readOnly && (
              <button className={`icon-btn${snap ? " on" : ""}`} onClick={actions.toggleSnap} aria-label="Snap to the grid" aria-pressed={snap} title={snap ? "Snap to the grid: on" : "Snap to the grid: off"}>
                <Icon name="table" />
              </button>
            )}
            <button className={`icon-btn${details ? " on" : ""}`} onClick={actions.toggleDetails} aria-label="Tags and properties on cards" aria-pressed={details} title={details ? "Tags and properties on cards: showing" : "Tags and properties on cards: hidden"}>
              <Icon name="template" />
            </button>
            <button className={`icon-btn${library ? " on" : ""}`} onClick={toggleLibrary} aria-label="Card library" aria-pressed={library} title="Card library: every note, to put on the board">
              <Icon name="book" />
            </button>
            <button className="icon-btn" onClick={() => void listArrows()} aria-label="Arrows on this board" title="Arrows on this board">
              <Icon name="list" />
            </button>
            <button className="icon-btn" onClick={actions.fit} aria-label="Fit the board" title="Fit the board">
              <Icon name="width" />
            </button>
          </Panel>
        </ReactFlow>
        {library && <BoardLibrary notes={props.notes} self={props.path ?? ""} onBoard={filesOn} readOnly={readOnly} onAdd={(path) => putFile(path)} onFind={findFile} onClose={toggleLibrary} />}
        {empty && (
          <div className="board-empty">
            <p>{readOnly ? "This board is empty." : "An empty board. Double-click anywhere to write a card, drag a note in from the file panel, or paste. Draw arrows between cards from a card's edge."}</p>
          </div>
        )}
      </div>
    </BoardCtx.Provider>
  );
}

/** The cards wholly inside a group's frame. */
function inside(all: CanvasItem[], g: CanvasItem): string[] {
  const gx = num(g.x, 0);
  const gy = num(g.y, 0);
  const gw = num(g.width, 0);
  const gh = num(g.height, 0);
  return all
    .filter((n) => n.id !== g.id && num(n.x, 0) >= gx && num(n.y, 0) >= gy && num(n.x, 0) + num(n.width, 0) <= gx + gw && num(n.y, 0) + num(n.height, 0) <= gy + gh)
    .map((n) => n.id);
}

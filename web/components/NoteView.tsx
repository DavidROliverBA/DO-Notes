// One open note: the header (type chip, title to rename, peers, connection, view mode, ⋯ menu),
// the editor and/or the rendered preview, the phone's formatting bar, the `@name` AI box and the
// history dialog. The text lives in a Yjs doc synced over /ws (y-websocket) and kept on this
// device in IndexedDB (F4), so it opens and takes edits offline; only metadata comes over REST.
// What the note can do is published to web/lib/commands.ts with provide("note", …).

import { shareByLink } from "../lib/shareLink";
import { MediumDialog } from "./MediumDialog";
import { sendOn, sendToLongview } from "../lib/longview";
import { summariseArticle } from "../lib/summaries";
import { checkSources, fillFields, markVerified, refreshTrust, setTrust, suggestRelationships, trustWords, unmarkVerified, useTrust } from "../lib/knowledge";
import { checkLandscape, floeConnected, floeWeb, openInFloe, refreshFloeDiagrams, updateLandscape } from "../lib/floe";
import { coverSrc, emojiIcon } from "../lib/look";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IndexeddbPersistence } from "y-indexeddb";
import { isCanvasPath } from "../../src/canvas";
import { parseFrontmatter } from "../../src/markdown";
import { Board } from "./Board";
import { WebsocketProvider } from "y-websocket";
import { claimSession, sessionFor } from "../lib/liveSession";
import { offlineName, rememberOpened } from "../lib/offline";
import * as Y from "yjs";
import { headings, normalisePath, readingMinutes, titleFromPath } from "../../src/markdown";
import { api, type Note, type NoteSummary, type Trust, type User } from "../lib/api";
import { userColor } from "../lib/links";
import { renderMarkdown, toggleTask } from "../lib/render";
import { refreshDataview } from "../lib/dataview";
import { hydrate } from "../lib/embeds";
import { minimalChange, withRecording } from "../lib/frontmatter";
import { isBookmarked, toggleBookmark, useBookmarks } from "../lib/bookmarks";
import { Editor, type EditorHandle } from "./Editor";
import { TypeEditor } from "./TypeEditor";
import { isTypePath } from "../../src/types";
import { History } from "./History";
import { Icon } from "../ui/Icon";
import { PanelToggle } from "../ui/PanelToggle";
import { setFullWidth, useFullWidth } from "../lib/editorWidth";
import { setFocusMode, useFocusMode } from "../lib/focusMode";
import { noteTyping, resetChrome, setChromeHidden } from "../lib/phoneChrome";
import { useNarrow } from "../lib/useNarrow";
import { navigate, noteUrl } from "../lib/router";
import { moveToPicker, otherVaults, sendToVault } from "../lib/moving";
import { placeUnderPicker } from "../lib/placing";
import { pickTemplate } from "../lib/templateActions";
import { addDays, dailyDate, fillTemplate, formatDate } from "../lib/templates";
import { COMMANDS, currentCtx, type NoteActions, noteMenuItems, provide } from "../lib/commands";
import { Menu } from "../ui/Menu";
import { createTypedNote, setProperties, typeNamed, typesState, typeUrl, useTypes } from "../lib/types";
import { chooseDialog, promptDialog, toast, toastError } from "../ui/overlays";
import { addComment, anchorsFor, rangeOf, useComments } from "../lib/comments";
import { openLightbox } from "../ui/lightbox";
import { attachHoverPreviews } from "../lib/hoverPreview";
import { canListen, follow, listen, listening, stop as stopListening } from "../lib/listen";
import { ListenBar, ListenButton, markInPreview } from "./ListenBar";
import { RecordDialog } from "./RecordDialog";

/** edit = Live Preview (renders in place); source = plain markdown; read = rendered
 *  only; split = source beside the rendered view (not on a phone). */
export type Mode = "edit" | "source" | "read" | "split";

/** Which note on screen the palette and shortcuts act on (two are shown with one beside a board). */
let noteOwner: object | null = null;

interface Props {
  /** Open beside a board (F43) or the map (F42): Close and Open in full take the place of the
   *  panel toggles. `place` names what it is beside, for the buttons' hints (a board if left out). */
  beside?: { place?: "board" | "map"; onClose: () => void; onFull: () => void };
  /** This is a board, and this note is open beside it. */
  besideId?: number | null;
  vaultId: number;
  noteId: number;
  user: User;
  /** The server database's identity, for naming this note's offline copy (F4). */
  instance: string;
  /** In the cloud library, reached through this Mac (F23): its ids are the cloud's. */
  cloud?: boolean;
  notes: NoteSummary[];
  /** May this person change notes in this collection? Known before the note's own details are. */
  canWrite: boolean;
  tags: string[];
  /** Every folder, for Move to…. */
  folders: string[];
  onMoved: () => void;
  onOpenLink: (target: string, sourcePath: string) => void;
  onTag: (tag: string) => void;
  onDeleted: () => void;
  onOutline: (h: { level: number; text: string; line: number }[], jump: (line: number) => void) => void;
  leftOpen: boolean;
  rightOpen: boolean;
  onToggleRight: () => void;
  onToggleLeft: () => void;
  /** Open (or make) the daily note for a day. */
  onDaily: (d: Date) => void;
}

interface Peer {
  clientId: number;
  name: string;
  color: string;
}

export function NoteView(props: Props) {
  const { vaultId, noteId, user } = props;
  const [note, setNote] = useState<Note | null>(null);
  // Send to Longview (F30 step 4) is offered on Weblink notes once it's on in Settings.
  const [longviewOn, setLongviewOn] = useState(sendOn);
  useEffect(() => {
    const on = () => setLongviewOn(sendOn());
    addEventListener("cp:longview-send", on);
    return () => removeEventListener("cp:longview-send", on);
  }, []);
  // A landscape brought in from Floe (F41): its notes can be updated, and opening its overview
  // asks Floe (once a session) whether it has changed.
  const [floeOn, setFloeOn] = useState(floeConnected);
  useEffect(() => {
    const on = () => setFloeOn(floeConnected());
    addEventListener("cp:floe", on);
    return () => removeEventListener("cp:floe", on);
  }, []);
  const floeLandscape = typeof note?.frontmatter?.["floe-landscape"] === "string" ? (note.frontmatter["floe-landscape"] as string) : null;
  const floeOverview = !!floeLandscape && note?.frontmatter?.["floe-id"] === undefined;
  const [error, setError] = useState<string | null>(null);
  const [synced, setSynced] = useState(false);
  const [status, setStatus] = useState<"connecting" | "connected" | "disconnected">("connecting");
  const [text, setText] = useState("");
  const [stats, setStats] = useState({ words: 0, selected: 0 });
  const [peers, setPeers] = useState<Peer[]>([]);
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem("cp:mode") as Mode) || "edit");
  const [renaming, setRenaming] = useState(false);
  const titleButton = useRef<HTMLButtonElement>(null);
  const titleFocus = useRef(false);
  useEffect(() => {
    if (renaming || !titleFocus.current) return;
    titleFocus.current = false;
    titleButton.current?.focus();
  }, [renaming]);
  const [history, setHistory] = useState(false);
  const [medium, setMedium] = useState(false);
  const [recording, setRecording] = useState(false);
  // F39: whether you follow this note (told when someone else changes it).
  const [following, setFollowingState] = useState(false);
  useEffect(() => {
    let live = true;
    setFollowingState(false);
    api<{ following: boolean }>(`/vaults/${vaultId}/notes/${noteId}/follow`).then((r) => live && setFollowingState(r.following), () => {});
    return () => {
      live = false;
    };
  }, [vaultId, noteId]);
  const editor = useRef<EditorHandle>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  // The note's details say for certain; until they arrive, the collection's role does.
  const readOnly = note ? note.role === "viewer" : !props.canWrite;
  useEffect(() => {
    if (floeOverview && floeOn && !readOnly && floeLandscape) void checkLandscape(vaultId, floeLandscape);
  }, [floeOverview, floeOn, readOnly, floeLandscape, vaultId]);
  // A board (F11): the same live document, holding cards instead of text.
  const board = isCanvasPath(props.notes.find((n) => n.id === noteId)?.path ?? note?.path ?? "");
  useBookmarks(); // the ⋯ menu says Bookmark or Remove bookmark
  const narrow = useNarrow();
  const focusMode = useFocusMode();
  const trust = useTrust(noteId);
  // A verified note that's then edited shows "Changed since verified": ask again once typing rests.
  const verifiedSaid = /^---\r?\n[\s\S]*?^verified\s*:/m.test(text);
  useEffect(() => {
    if (!verifiedSaid && !trust?.by) return;
    const t = setTimeout(() => void refreshTrust(vaultId, noteId), 4000);
    return () => clearTimeout(t);
  }, [text, verifiedSaid, vaultId, noteId]);
  const fullWidth = useFullWidth();
  const effectiveMode: Mode = narrow && mode === "split" ? "edit" : readOnly && mode !== "read" ? "read" : mode;

  // On a phone: scrolling down tucks the header away, scrolling up or reaching the top brings it
  // back (web/lib/phoneChrome.ts). Never while something in the header has focus, and focus
  // arriving there (the keyboard, VoiceOver) shows it at once.
  const viewRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  // A note column too narrow for every header button (a small window with both panels open):
  // the phone's one view toggle and no width button, so the title keeps its room. Both are in ⌘K.
  const [tight, setTight] = useState(false);
  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const fit = new ResizeObserver(() => setTight(header.offsetWidth < 560));
    fit.observe(header);
    return () => fit.disconnect();
  }, [error]);
  useEffect(() => {
    const view = viewRef.current;
    const header = headerRef.current;
    if (!narrow || !view || !header) return;
    const fit = new ResizeObserver(() => view.style.setProperty("--note-header-h", `${header.offsetHeight}px`));
    fit.observe(header);
    const last = new WeakMap<EventTarget, number>();
    let hidden = false;
    let settleUntil = 0;
    // Only the person's own scrolling tucks the header away (a swipe, the wheel, the keys, typing),
    // never the app's: a note reopening at its last place, or its lines settling, keeps the
    // header (and its Files button) in view.
    let personAt = -Infinity;
    const person = () => void (personAt = performance.now());
    const GESTURES = ["touchstart", "touchmove", "wheel", "keydown", "pointerdown", "beforeinput"] as const;
    const onScroll = (e: Event) => {
      const el = e.target;
      // the note's own scroller, not a wide table or an embed inside it
      if (!(el instanceof HTMLElement) || !el.matches(".cm-scroller, .preview")) return;
      const top = el.scrollTop;
      const prev = last.get(el) ?? top;
      last.set(el, top);
      // The header moving resizes the scroller, which scrolls it: let that settle, or the end of
      // a note would flicker.
      if (performance.now() < settleUntil) return;
      // Nor while a menu or dialog is open: the header moving scrolls the note, which closes menus.
      if (document.querySelector(".menu, .modal-backdrop, .sheet-backdrop")) return;
      // Only where the text runs under the header (styles/phone.css): with a cover, a type's
      // settings or a board below it, tucking it away would leave a gap.
      if (!header.nextElementSibling?.matches(".note-body:not(.board-body-wrap)")) return;
      const byPerson = performance.now() - personAt < 1500;
      const next = top < 40 ? false : top - prev > 6 && byPerson && !header.contains(document.activeElement) ? true : prev - top > 6 ? false : hidden;
      if (next === hidden) return;
      hidden = next;
      settleUntil = performance.now() + 400;
      setChromeHidden(next);
    };
    const show = () => ((hidden = false), setChromeHidden(false));
    view.addEventListener("scroll", onScroll, true);
    for (const g of GESTURES) view.addEventListener(g, person, { capture: true, passive: true });
    view.addEventListener("beforeinput", noteTyping, true);
    header.addEventListener("focusin", show);
    return () => {
      fit.disconnect();
      view.removeEventListener("scroll", onScroll, true);
      for (const g of GESTURES) view.removeEventListener(g, person, true);
      view.removeEventListener("beforeinput", noteTyping, true);
      header.removeEventListener("focusin", show);
      resetChrome();
    };
  }, [narrow, noteId]);

  // Opened from the keyboard (the quick switcher, a command), focus has nowhere to be: put it in
  // the text, so typing just works. Not on the phone, where focus raises the keyboard, and never
  // taken from somewhere the person chose.
  useEffect(() => {
    if (!synced || !note || narrow || readOnly || effectiveMode === "read") return;
    const t = requestAnimationFrame(() => {
      const at = document.activeElement;
      if (!at || at === document.body) editor.current?.focusBody();
    });
    return () => cancelAnimationFrame(t);
  }, [synced, !!note, noteId, text !== ""]);

  // Note metadata (path, role) over REST; the text itself arrives over the live socket.
  useEffect(() => {
    setNote(null);
    setError(null);
    api<Note>(`/vaults/${vaultId}/notes/${noteId}`)
      .then((n) => (setTrust(noteId, n.trust), setNote(n)))
      .catch((e) => setError(e.message));
  }, [vaultId, noteId]);

  // Keep path/title in step with renames made elsewhere.
  const summary = props.notes.find((n) => n.id === noteId);
  // Its look (F28): an emoji icon by the title, a cover picture, a wider page.
  const icon = emojiIcon(summary?.icon);
  // The note's own path, so `./` and `../` pictures resolve: as loaded, or from the list.
  const notePath = note?.path ?? summary?.path;
  const cover = coverSrc(vaultId, summary?.cover, notePath);
  useEffect(() => {
    if (summary && note && summary.path !== note.path) setNote({ ...note, path: summary.path, title: summary.title });
  }, [summary?.path]);

  /** A note's live session: its document, socket and copy on this device. The open note uses
   *  one, and so does a note edited on its card on a board (F43). */
  const sessionOf = (id: number) => ({
    key: `${offlineName(props.instance, user.id, id, props.cloud ? vaultId : undefined)}#${vaultId}`,
    userId: user.id,
    make: () => {
      const ydoc = new Y.Doc();
      // Offline (F4): the note's CRDT state is kept on this device too, so it opens and takes edits
      // with no signal, and merges them when the socket reconnects. Same document, so no duplicates.
      const name = offlineName(props.instance, user.id, id, props.cloud ? vaultId : undefined);
      const local = new IndexeddbPersistence(name, ydoc);
      rememberOpened(name);
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      // `v` lets the Mac relay a cloud collection's note to the cloud (F23); other servers ignore it.
      const provider = new WebsocketProvider(`${proto}//${location.host}/ws`, String(id), ydoc, { connect: true, maxBackoffTime: 5000, params: { v: String(vaultId) } });
      const { color, light } = userColor(user.id);
      provider.awareness.setLocalStateField("user", { name: user.name, color, colorLight: light, id: user.id });
      const close = () => {
        provider.destroy();
        void local.destroy();
        ydoc.destroy();
      };
      return { ydoc, ytext: ydoc.getText("content"), provider, local, close };
    },
  });
  const sessionKey = sessionOf(noteId).key;
  const { ydoc, ytext, provider, local } = useMemo(() => sessionFor(sessionKey, sessionOf(noteId).make), [sessionKey]);

  // Comments (L3): open threads marked where their words are now; Comment… starts one on the
  // selected words (or the line), anchored to them by Yjs positions.
  const comments = useComments(vaultId, noteId);
  const [commentRanges, setCommentRanges] = useState<{ id: number; from: number; to: number }[]>([]);
  useEffect(() => {
    const place = () =>
      setCommentRanges(
        comments
          .filter((c) => !c.parentId && !c.resolved)
          .map((c) => ({ id: c.id, r: rangeOf(ydoc, c) }))
          .filter((x): x is { id: number; r: { from: number; to: number } } => !!x.r)
          .map((x) => ({ id: x.id, ...x.r })),
      );
    place();
    // Once the note's text has arrived, and as anyone edits it, find the anchors again (a moment
    // after the edits settle).
    let t: ReturnType<typeof setTimeout> | undefined;
    const later = () => (clearTimeout(t), (t = setTimeout(place, 250)));
    provider.on("sync", place);
    ytext.observe(later);
    return () => {
      clearTimeout(t);
      provider.off("sync", place);
      ytext.unobserve(later);
    };
  }, [comments, ydoc]);
  const commentOnSelection = async () => {
    const sel = editor.current?.selectedOrLine();
    if (!sel || !sel.text.trim()) return toast("Select the words to comment on");
    const quote = sel.text.trim().slice(0, 300);
    const words = await promptDialog({ title: "Comment", label: `On “${quote.length > 80 ? quote.slice(0, 80) + "…" : quote}”`, placeholder: "Your comment (@Name tells someone)", action: "Comment" });
    if (!words) return;
    try {
      await addComment(vaultId, noteId, { body: words, quote, ...anchorsFor(ytext, sel.from, sel.to) });
      toast("Commented: it's in the side panel");
    } catch (e) {
      toastError(e);
    }
  };


  // Ready to edit from the copy on this device once it has loaded, before (or without) the server.
  const [localReady, setLocalReady] = useState(false);
  useEffect(() => {
    setLocalReady(false);
    let live = true;
    void local.whenSynced.then(() => {
      if (!live) return;
      const hasCopy = ydoc.store.clients.size > 0;
      setLocalReady(hasCopy);
      if (!hasCopy && !navigator.onLine) setError("You're offline, and this note hasn't been opened on this device yet, so there's no copy of it here.");
    });
    return () => {
      live = false;
    };
  }, [local]);

  // Back where you were in this note on this device, once its text is here.
  const placed = useRef<number | null>(null);
  useEffect(() => {
    if (placed.current === noteId || !(synced || localReady) || !text) return;
    placed.current = noteId;
    editor.current?.restorePlace();
  }, [synced, localReady, noteId, text !== ""]);

  useEffect(() => {
    setSynced(false);
    setText(ytext.toString());
    const onSync = (s: boolean) => s && setSynced(true);
    const onStatus = ({ status }: { status: "connecting" | "connected" | "disconnected" }) => setStatus(status);
    const onClose = (e: CloseEvent | null) => {
      // 44xx = the server refused us (note deleted, access removed): stop retrying.
      if (e && e.code >= 4400 && e.code < 4500) {
        provider.shouldConnect = false;
        if (e.code === 4404 || e.reason === "note deleted") setError("This note was moved to Trash.");
        else {
          // Role changed: refetch and reconnect with the new permissions.
          api<Note>(`/vaults/${vaultId}/notes/${noteId}`)
            .then((n) => {
              setNote(n);
              provider.connect();
            })
            .catch((err) => setError(err.message));
        }
      }
    };
    // The text as React knows it feeds the outline, the menus and the reading view, none of
    // which need every letter: while the person types in the note it follows when they pause,
    // so a keystroke in a long note isn't also a render of this whole view. Anything else (a
    // tick in the reading view, someone else's edit, the text first arriving) shows at once.
    let later: ReturnType<typeof setTimeout> | undefined;
    const observe = () => {
      clearTimeout(later);
      const typing = !!document.activeElement?.closest(".cm-content");
      if (typing) later = setTimeout(() => setText(ytext.toString()), 200);
      else setText(ytext.toString());
    };
    const onAwareness = () => {
      const list: Peer[] = [];
      provider.awareness.getStates().forEach((s, clientId) => {
        if (clientId !== ydoc.clientID && s.user) list.push({ clientId, name: s.user.name, color: s.user.color });
      });
      setPeers(list);
    };
    provider.on("sync", onSync);
    provider.on("status", onStatus);
    provider.on("connection-close", onClose as any);
    provider.awareness.on("change", onAwareness);
    ytext.observe(observe);
    // This session is the one on screen now: leaving the note closes it (and any made for a
    // render React threw away).
    const release = claimSession(sessionKey);
    return () => {
      clearTimeout(later);
      ytext.unobserve(observe);
      provider.awareness.off("change", onAwareness);
      provider.off("sync", onSync);
      provider.off("status", onStatus);
      provider.off("connection-close", onClose as any);
      release();
    };
  }, [provider]);

  // Outline for the side panel.
  const outline = useMemo(() => headings(text), [text]);
  // Told to the app only when the headings change, not at every keystroke: the app shell
  // re-renders on each call.
  const outlineKey = JSON.stringify(outline);
  useEffect(() => {
    props.onOutline(outline, (line) => {
      if (effectiveMode === "read") {
        const idx = outline.findIndex((h) => h.line === line);
        previewRef.current?.querySelectorAll("h1,h2,h3,h4,h5,h6")[idx]?.scrollIntoView({ behavior: "smooth", block: "start" });
      } else editor.current?.jumpToLine(line);
    });
  }, [outlineKey, effectiveMode]);

  const html = useMemo(() => {
    if (effectiveMode === "edit" || effectiveMode === "source") return "";
    try {
      return renderMarkdown(text, vaultId, props.notes, notePath);
    } catch (err) {
      // Never let one odd note take the app down: show its source instead.
      console.error("render failed:", err);
      const esc = text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
      return `<p class="muted">This note couldn't be rendered; showing its source.</p><pre>${esc}</pre>`;
    }
  }, [text, effectiveMode, props.notes, notePath]);

  // Reading view: a first heading that only repeats the title in the header is hidden (kept in
  // the page, so the outline's jumps still count headings in order).
  useEffect(() => {
    const first = previewRef.current?.firstElementChild;
    const title = notePath ? titleFromPath(notePath) : null;
    if (first?.tagName === "H1" && title && first.textContent?.trim() === title) first.classList.add("title-repeat");
  }, [html, notePath]);

  // Dataview results follow the vault: asked again when its notes change.
  useEffect(() => refreshDataview(), [props.notes]);

  // Embedded notes and link cards in reading view (F2): filled in after each render.
  useEffect(() => {
    if (previewRef.current) hydrate(previewRef.current, { vaultId, notes: props.notes, ancestors: [noteId], onOpen: (t) => props.onOpenLink(t, note?.path ?? "") });
  }, [html]);

  // Hover previews of the links in reading view (web/lib/hoverPreview.ts).
  const notesNow = useRef(props.notes);
  notesNow.current = props.notes;
  const showsPreview = effectiveMode === "split" || effectiveMode === "read";
  useEffect(() => {
    if (!showsPreview || !previewRef.current) return;
    return attachHoverPreviews(previewRef.current, () => ({ vaultId, notes: notesNow.current }));
  }, [showsPreview, vaultId, noteId]);

  function onPreviewClick(e: React.MouseEvent) {
    const el = e.target as HTMLElement;
    // A picture (not one that's a link) shows on its own.
    if (el instanceof HTMLImageElement && !el.closest("a, .link-card, .web-card, .dataviewjs-block")) {
      openLightbox(el.currentSrc || el.src, el.alt);
      return;
    }
    // A code block's Copy: its text, as written.
    const copy = el.closest(".code-copy");
    if (copy) {
      const code = copy.closest(".code-block")?.querySelector("code")?.textContent ?? "";
      void navigator.clipboard.writeText(code).then(() => toast("Code copied"), toastError);
      return;
    }
    // [TOC] (F28): the n-th heading of the note's own text, not of a note embedded in it.
    const toc = el.closest("a.toc-link") as HTMLAnchorElement | null;
    if (toc) {
      e.preventDefault();
      const own = [...(previewRef.current?.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6") ?? [])].filter((h) => !h.closest(".note-embed, .link-card"));
      own[Number(toc.dataset.heading)]?.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }
    const link = el.closest("a.internal-link") as HTMLAnchorElement | null;
    if (link) {
      e.preventDefault();
      props.onOpenLink(link.dataset.target!, note?.path ?? "");
      return;
    }
    const tag = el.closest("a.tag") as HTMLAnchorElement | null;
    if (tag) {
      e.preventDefault();
      props.onTag(tag.dataset.tag!);
      return;
    }
    if (el instanceof HTMLInputElement && el.classList.contains("task")) {
      if (readOnly) {
        e.preventDefault();
        return;
      }
      const next = toggleTask(ytext.toString(), Number(el.dataset.task));
      if (next !== null) ydoc.transact(() => applyMinimal(ytext, next));
    }
  }

  async function rename(newTitle: string) {
    setRenaming(false);
    if (!note || !newTitle.trim() || newTitle.trim() === note.title) return;
    const folder = note.path.includes("/") ? note.path.slice(0, note.path.lastIndexOf("/") + 1) : "";
    try {
      const updated = await api<Note>(`/vaults/${vaultId}/notes/${noteId}`, { method: "PATCH", body: { path: normalisePath(folder + newTitle.trim()) } });
      setNote({ ...note, path: updated.path, title: updated.title });
    } catch (e) {
      toastError(e);
    }
  }

  // Trash keeps the note and its history for 30 days, so no "Are you sure?": do it, offer Undo.
  async function remove() {
    if (!note) return;
    try {
      const { trashId } = await api<{ trashId: number }>(`/vaults/${vaultId}/notes/${noteId}`, { method: "DELETE" });
      props.onDeleted();
      toast(`Moved “${note.title}” to Trash`, {
        undo: async () => {
          const restored = await api<Note>(`/vaults/${vaultId}/trash/${trashId}/restore`, { method: "POST" });
          navigate(noteUrl(vaultId, restored.id));
        },
      });
    } catch (e) {
      toastError(e);
    }
  }

  function setModeSaved(m: Mode) {
    setMode(m);
    localStorage.setItem("cp:mode", m);
  }

  // A line in a daily note becomes a Person, a Task or a Project, with a link left behind
  // (from Capacities). The text is the new note's title; an existing note of that name is
  // linked instead of made twice.
  async function makeTyped() {
    const at = editor.current?.selectedOrLine();
    if (!at) return toast("Select some text, or put the cursor on a line, to make it a note");
    const title = at.text.replace(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, "$1").replace(/[*_`~=]/g, "").replace(/[\\/:]/g, "-").replace(/\s+/g, " ").trim().slice(0, 120);
    if (!title) return;
    const types = typesState().types;
    const choice = await chooseDialog({ title: `Make “${title}” a…`, options: types.map((t) => ({ value: t.name, label: t.name, icon: t.icon })), placeholder: "Which type?" });
    if (choice === null) return;
    const type = types.find((t) => t.name === choice)!;
    const existing = props.notes.find((n) => n.title.toLowerCase() === title.toLowerCase());
    try {
      const made = existing ? null : await createTypedNote(vaultId, type, title);
      editor.current?.replaceRange(at.from, at.to, `[[${existing?.title ?? title}]]`);
      const id = made?.id ?? existing!.id;
      toast(made ? `Made ${type.name} “${title}”` : `Linked to the note “${existing!.title}” that was already there`, { action: { label: "Open", run: () => navigate(noteUrl(vaultId, id)) } });
    } catch (e) {
      toastError(e);
    }
  }

  // Its AI-XF id (F9), read from the live text so a new one shows at once.
  const aixfId = useMemo(() => {
    if (board || !text.startsWith("---")) return null;
    const id = parseFrontmatter(text).data.id;
    return typeof id === "string" ? id : null;
  }, [text, board]);

  // What this note can do, for the ⋯ menu, the ⌘K palette and the editor's / menu. Published
  // after each render, and withdrawn on unmount only if it's still this note's.
  /** Listen (F47): read this note aloud from the cursor, or stop. */
  const listenKey = `${vaultId}:${noteId}`;
  function toggleListen() {
    if (listening().key === listenKey) return stopListening();
    listen(listenKey, ytext.toString(), editor.current?.cursor() ?? 0, note?.title);
  }
  const actions: NoteActions = {
    readOnly,
    mode: effectiveMode,
    narrow,
    makeTyped: () => void makeTyped(),
    get editor() {
      return editor.current;
    },
    downloadHref: `/api/vaults/${vaultId}/notes/${noteId}/export`,
    setMode: setModeSaved,
    history: () => setHistory(true),
    shareLink: () => note && void shareByLink(vaultId, noteId, note.title, !readOnly),
    // Shared by editors only, as Share by link makes a page; boards aren't articles.
    publishToMedium: note && !readOnly && !board ? () => setMedium(true) : undefined,
    listen: !board && canListen() ? toggleListen : undefined,
    // Editors only: the recording is saved into the collection and embedded in the note.
    recordKokoro: note && !readOnly && !board ? () => setRecording(true) : undefined,
    summarise: note && !readOnly && note.type?.toLowerCase() === "weblink" && /(^|\n)## Article[ \t]*\n/.test(text) ? () => summariseArticle(note.title) : undefined,
    knowledge:
      note && !readOnly && !board && !isTypePath(note.path)
        ? {
            fill: () => fillFields(note.title),
            suggest: () => suggestRelationships(note.title),
            check: () => checkSources(note.title),
            verify: () => void markVerified(vaultId, noteId),
            // Offered while the note has a mark, current or not (OKF v0.3: a changed note is unverified, its marks kept).
            unverify: trust?.by ? () => void unmarkVerified(vaultId, noteId) : null,
          }
        : undefined,
    sendToLongview: note && note.type?.toLowerCase() === "weblink" && longviewOn ? () => void sendToLongview(vaultId, noteId, note.title) : undefined,
    floe: floeLandscape ? { update: () => void updateLandscape(vaultId, floeLandscape), open: floeOn && floeWeb() ? () => openInFloe(floeLandscape) : null } : undefined,
    floeDiagrams: floeOn && text.includes("%% floe:") && !floeLandscape ? () => void refreshFloeDiagrams(vaultId, noteId) : undefined,
    following,
    setFollowing: (on) =>
      void api<{ following: boolean }>(`/vaults/${vaultId}/notes/${noteId}/follow`, { method: "PUT", body: { on } }).then(
        (r) => (setFollowingState(r.following), toast(r.following ? "Following: you'll be told when someone else changes it" : "Not following any more")),
        toastError,
      ),
    copyLink: () => void navigator.clipboard?.writeText(`[[${note?.title}]]`).then(() => toast("Wikilink copied"), toastError),
    aixfId: aixfId,
    rename: () => setRenaming(true),
    placeUnder: () => summary && void placeUnderPicker(vaultId, props.notes, summary),
    // The board of this note and everything related to it (in the graph view's place).
    relatedBoard: board
      ? undefined
      : () =>
          void api<{ id: number; made: boolean; related: number; left: number }>(`/vaults/${vaultId}/notes/${noteId}/related-board`, { method: "POST", body: {} }).then((b) => {
            if (b.made) {
              props.onMoved();
              toast(`A board of “${note?.title}” and ${b.related === 1 ? "the note" : `the ${b.related} notes`} related to it${b.left ? ` (${b.left} more are left: select its card and choose Add related notes)` : ""}`);
            }
            navigate(noteUrl(vaultId, b.id));
          }, toastError),
    // F43 step 6: the board of what's part of this note, made the first time it's asked for.
    openAsBoard: () =>
      void api<{ id: number; made: boolean }>(`/vaults/${vaultId}/notes/${noteId}/board`, { method: "POST", body: {} }).then((b) => {
        if (b.made) props.onMoved();
        navigate(noteUrl(vaultId, b.id));
      }, toastError),
    moveTo: () => note && void moveToPicker(vaultId, { kind: "note", id: noteId, path: note.path }, props.folders, props.onMoved),
    sendTo: (move) => note && void sendToVault(vaultId, { kind: "note", id: noteId, path: note.path }, move, props.onMoved),
    canSend: otherVaults(vaultId).length > 0,
    trash: () => void remove(),
    pickPicture: () => picker.current?.click(),
    comment: readOnly ? undefined : () => void commentOnSelection(),
    insertTemplate: () => void insertTemplate(),
    bookmark: () => note && void toggleBookmark(vaultId, noteId, note.title),
    bookmarked: isBookmarked(noteId),
    vaultId,
    look: { icon, cover: summary?.cover ?? null, width: summary?.width ?? null },
  };
  // With a note open beside a board there are two notes on screen: ⌘K, the / menu and the
  // shortcuts act on the one last clicked in or typed in (the board to start with).
  // Listen (F47): while this note is read aloud, its sentence is marked (in the editor, and in
  // the reading view when it shows) and the cursor is left where reading stops. Leaving the note
  // stops the reading.
  useEffect(() => {
    follow({
      key: listenKey,
      show(sentence) {
        editor.current?.markSpoken(sentence && sentence.to > 0 ? sentence : null);
        markInPreview(previewRef.current, sentence?.text ?? null);
      },
      leaveAt: (pos) => editor.current?.placeCursor(pos),
    });
    return () => {
      follow(null);
      if (listening().key === listenKey) stopListening();
    };
  }, [listenKey]);
  const me = useRef({}).current;
  const actionsNow = useRef(actions);
  actionsNow.current = actions;
  useEffect(() => {
    if (noteOwner === null || noteOwner === me) {
      noteOwner = me;
      provide("note", actions);
    }
    return () => {
      if (currentCtx().note === actions) provide("note", null);
    };
  });
  useEffect(() => {
    const el = viewRef.current;
    const take = () => {
      if (noteOwner === me) return;
      noteOwner = me;
      provide("note", actionsNow.current);
    };
    el?.addEventListener("focusin", take);
    el?.addEventListener("pointerdown", take, true);
    return () => {
      el?.removeEventListener("focusin", take);
      el?.removeEventListener("pointerdown", take, true);
      if (noteOwner === me) noteOwner = null;
    };
  }, []);

  if (error)
    return (
      <div className="empty-state">
        <p>{error}</p>
      </div>
    );

  const folder = note?.path.includes("/") ? note.path.slice(0, note.path.lastIndexOf("/")) : "";
  const day = note ? dailyDate(note.path) : null;

  async function insertTemplate() {
    try {
      const picked = await pickTemplate(vaultId, props.notes);
      if (picked) editor.current?.insertTemplate(fillTemplate(picked.text, { title: note?.title ?? "", date: new Date() }));
    } catch (e) {
      toastError(e);
    }
  }

  return (
    <div className={`note-view mode-${effectiveMode}${summary?.width ? ` width-${summary.width}` : ""}`} ref={viewRef}>
      <header className="note-header" ref={headerRef}>
        {props.beside ? (
          <button className="icon-btn" onClick={props.beside.onClose} aria-label="Close this note" title={`Close this note and keep the ${props.beside.place ?? "board"}`}>
            <Icon name="x" />
          </button>
        ) : (
          <PanelToggle side="left" open={props.leftOpen} onToggle={props.onToggleLeft} />
        )}
        <div className="note-title-wrap">
          <div className="breadcrumb">
            {(summary?.path ?? note?.path) && !board && !isTypePath(summary?.path ?? note!.path) && <TypeChip vaultId={vaultId} noteId={noteId} type={summary ? (summary.type ?? null) : (note?.type ?? null)} readOnly={readOnly} />}
            {trust?.by && !board && <TrustChip trust={trust} />}
            {folder && <span>{folder.split("/").join(" / ")}</span>}
          </div>
          {renaming && !readOnly ? (
            <input
              className="title-input"
              autoFocus
              defaultValue={note?.title}
              onBlur={(e) => rename(e.currentTarget.value)}
              aria-label="Note title"
              onKeyDown={(e) => {
                // Finished from the keyboard: focus goes back to the title, not to the page.
                if (e.key === "Enter" || e.key === "Escape") titleFocus.current = true;
                // preventDefault: no keypress follows to "click" the title button focus returns to.
                if (e.key === "Enter") (e.preventDefault(), e.currentTarget.blur());
                if (e.key === "Escape") setRenaming(false);
              }}
            />
          ) : readOnly ? (
            <h1 className="note-title" title={note?.path}>
              {icon && <span className="note-icon">{icon}</span>}
              {note?.title ?? "…"}
            </h1>
          ) : (
            // A button inside the heading: the title is still the page's heading, and Tab, Enter or
            // a click renames it.
            <h1 className="note-title">
              {icon && <span className="note-icon">{icon}</span>}
              <button ref={titleButton} type="button" className="title-button" onClick={() => setRenaming(true)} title="Rename" aria-label={`Rename “${note?.title ?? ""}”`}>
                {note?.title ?? "…"}
              </button>
            </h1>
          )}
        </div>
        <div className="note-actions">
          {focusMode && (
            <button className="quiet focus-exit" onClick={() => setFocusMode(false)} title="Leave focus mode (Esc)">
              Leave focus
            </button>
          )}
          {day && (
            <div className="day-nav">
              <button className="icon-btn" onClick={() => props.onDaily(addDays(day, -1))} aria-label={`Previous day, ${formatDate(addDays(day, -1), "dddd D MMMM")}`} title="Previous day">
                <Icon name="chevron-left" />
              </button>
              <button className="icon-btn" onClick={() => props.onDaily(addDays(day, 1))} aria-label={`Next day, ${formatDate(addDays(day, 1), "dddd D MMMM")}`} title="Next day">
                <Icon name="chevron" />
              </button>
            </div>
          )}
          <div className="peers">
            {peers.slice(0, 4).map((p) => (
              <span key={p.clientId} className="avatar" style={{ background: p.color }} title={`${p.name} is here`}>
                {p.name.slice(0, 1).toUpperCase()}
              </span>
            ))}
            {peers.length > 4 && <span className="avatar more">+{peers.length - 4}</span>}
          </div>
          {(() => {
            // The dot's colour alone says nothing to a screen reader: its words are its name too.
            const says = status === "connected" ? "Live — changes save automatically" : status === "connecting" ? "Connecting…" : "Offline — edits will sync when you reconnect";
            // Not live: a word too, since a colour alone isn't enough (connecting shows its word only
            // if it lasts, so opening a note doesn't flash it).
            const word = status === "disconnected" ? "Offline" : status === "connecting" ? "Connecting" : null;
            return (
              <span className="conn-wrap" title={says}>
                <span className={`conn conn-${status}`} role="img" aria-label={says} />
                {word && (
                  <span className={`conn-word conn-word-${status}`} aria-hidden="true">
                    {word}
                  </span>
                )}
              </span>
            );
          })()}
          {readOnly && <span className="badge">Read only</span>}
          {!readOnly && !board && (
            narrow || tight ? (
              // On a phone, one toggle keeps room for the title; Source mode is in the ⋯ menu.
              <button
                className="icon-btn"
                onClick={() => setModeSaved(effectiveMode === "read" ? "edit" : "read")}
                aria-label={effectiveMode === "read" ? "Edit" : "Reading view"}
                title={effectiveMode === "read" ? "Edit" : "Reading view"}
              >
                <Icon name={effectiveMode === "read" ? "edit" : "book"} />
              </button>
            ) : (
              <div className="segmented view-modes" role="radiogroup" aria-label="View">
                <button role="radio" aria-checked={effectiveMode === "edit"} className={effectiveMode === "edit" ? "on" : ""} onClick={() => setModeSaved("edit")} title="Live preview">
                  Edit
                </button>
                <button role="radio" aria-checked={effectiveMode === "source"} className={effectiveMode === "source" ? "on" : ""} onClick={() => setModeSaved("source")} title="Source mode">
                  Source
                </button>
                <button role="radio" aria-checked={effectiveMode === "split"} className={effectiveMode === "split" ? "on" : ""} onClick={() => setModeSaved("split")} title="Edit and preview">
                  Split
                </button>
                <button role="radio" aria-checked={effectiveMode === "read"} className={effectiveMode === "read" ? "on" : ""} onClick={() => setModeSaved("read")} title="Reading view">
                  Read
                </button>
              </div>
            )
          )}
          {/* On a phone or in a tight column the title needs the room: Listen is first in ⋯ there. */}
          {!narrow && !tight && !board && canListen() && <ListenButton noteKey={listenKey} onToggle={toggleListen} />}
          {!narrow && !tight && !board && (
            <button
              className={`icon-btn${fullWidth ? " on" : ""}`}
              onClick={() => setFullWidth(!fullWidth)}
              aria-pressed={fullWidth}
              aria-label="Full-width editor"
              title={fullWidth ? "Normal editor width" : "Full-width editor"}
            >
              <Icon name="width" />
            </button>
          )}
          <Menu label="More" items={noteMenuItems} />
          {props.beside ? (
            <button className="icon-btn" onClick={props.beside.onFull} aria-label="Open in full" title={`Open this note in full, in the ${props.beside.place ?? "board"}'s place`}>
              <Icon name="expand" />
            </button>
          ) : (
            <PanelToggle side="right" open={props.rightOpen} onToggle={props.onToggleRight} />
          )}
        </div>
      </header>

      {focusMode && narrow && (
        <button className="focus-exit-float" onClick={() => setFocusMode(false)}>
          Leave focus
        </button>
      )}
      {note && isTypePath(note.path) && <TypeEditor vaultId={vaultId} name={note.title} readOnly={readOnly} />}
      {/* data-synced: the live socket has synced (tests wait on it instead of sleeping). */}
      {cover && (
        <div className="note-cover">
          <img src={cover} alt="" referrerPolicy="no-referrer" />
        </div>
      )}
      {board ? (
        <div className="note-body board-body-wrap" data-synced={synced || undefined}>
          {!synced && !localReady && <div className="loading-bar" />}
          <Board
            ydoc={ydoc}
            awareness={provider.awareness}
            vaultId={vaultId}
            notes={props.notes}
            readOnly={readOnly || !(synced || localReady)}
            ready={synced || localReady}
            folder={folder}
            path={notePath}
            onOpenLink={(target) => props.onOpenLink(target, note?.path ?? "")}
            onActions={(a) => provide("board", a)}
            noteSession={sessionOf}
            besideId={props.besideId ?? null}
            tags={props.tags}
          />
        </div>
      ) : (
      <div className="note-body" data-synced={(synced && !!note) || undefined}>
        {!synced && !localReady && <div className="loading-bar" />}
        <div className="pane edit-pane" hidden={effectiveMode === "read"}>
          <Editor
            ref={editor}
            ytext={ytext}
            commentRanges={commentRanges}
            awareness={provider.awareness}
            // A viewer never types (words the server would never take): the collection's role
            // says so at once, so on a slow connection an editor's first tap raises the keyboard
            // as soon as the text is here, without waiting for the note's details.
            readOnly={readOnly || !(note || summary) || !(synced || localReady)}
            livePreview={effectiveMode === "edit"}
            vaultId={vaultId}
            notes={() => props.notes}
            notesVersion={props.notes}
            tags={() => props.tags}
            onOpenLink={(target) => props.onOpenLink(target, note?.path ?? "")}
            typeNote={!!note && isTypePath(note.path)}
            noteId={noteId}
            userId={user.id}
            notePath={note?.path}
            typewriter={focusMode}
            onStats={setStats}
            placeKey={`${vaultId}:${noteId}`}
          />
        </div>
        {!narrow && stats.words > 0 && (
          <div className="note-stats" aria-live="off">
            {stats.selected ? `${stats.selected.toLocaleString()} of ${stats.words.toLocaleString()} words` : `${stats.words.toLocaleString()} ${stats.words === 1 ? "word" : "words"} · ${readingMinutes(stats.words)} min read`}
          </div>
        )}
        {(effectiveMode === "split" || effectiveMode === "read") && <div className="pane preview markdown" ref={previewRef} onClick={onPreviewClick} dangerouslySetInnerHTML={{ __html: html }} />}
      </div>
      )}

      {!board && <ListenBar noteKey={listenKey} />}
      {!readOnly && !board && effectiveMode !== "read" && (
        <div className="format-bar only-touch">
          {/* Most used first; the edge fades while there's more to scroll to. */}
          <div className="format-scroll" ref={fadeWhileMore} onScroll={(e) => fadeWhileMore(e.currentTarget)}>
          <button onClick={() => editor.current?.undo()} aria-label="Undo">
            <Icon name="undo" />
          </button>
          <button onClick={() => editor.current?.redo()} aria-label="Redo">
            <Icon name="redo" />
          </button>
          <button onClick={() => editor.current?.insertLinePrefix("## ")} aria-label="Heading">
            H
          </button>
          <button onClick={() => editor.current?.toggleMark("**")} aria-label="Bold">
            <b>B</b>
          </button>
          <button onClick={() => editor.current?.toggleMark("*")} aria-label="Italic">
            <i>I</i>
          </button>
          <button onClick={() => editor.current?.insertLinePrefix("- [ ] ")} aria-label="Task">
            <Icon name="check" />
          </button>
          <button onClick={() => editor.current?.insertLinePrefix("- ")} aria-label="List">
            <Icon name="list" />
          </button>
          {/* No Tab key on a phone: these are it, for nesting a list. */}
          <button onClick={() => editor.current?.indent()} aria-label="Indent">
            <Icon name="indent" />
          </button>
          <button onClick={() => editor.current?.indent(true)} aria-label="Outdent">
            <Icon name="outdent" />
          </button>
          {/* The picker opens with them, as it does when they're typed. */}
          <button onClick={() => editor.current?.insert("[[", true)} aria-label="Link">[[ ]]</button>
          <button onClick={() => editor.current?.insert("#", true)} aria-label="Tag">#</button>
          <button
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => COMMANDS.find((c) => c.id === "format.colour")!.run(currentCtx())}
            aria-label="Colour"
          >
            <span className="format-colour" aria-hidden="true">A</span>
          </button>
          <button onClick={() => picker.current?.click()} aria-label="Insert picture">
            <Icon name="image" />
          </button>
          </div>
          {/* Always in reach at the end, while the keyboard is up: the way to put it away. */}
          <button className="format-done" onClick={() => editor.current?.hideKeyboard()} aria-label="Hide keyboard">
            <Icon name="keyboard-down" />
          </button>
        </div>
      )}

      {/* iOS offers Photo Library, Take Photo or Choose File for an image/* input. */}
      <input
        ref={picker}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.currentTarget.files ?? [])];
          e.currentTarget.value = "";
          editor.current?.insertFiles(files);
        }}
      />

      {recording && note && (
        <RecordDialog
          note={{
            vaultId,
            title: note.title,
            markdown: () => ytext.toString(),
            cursor: () => editor.current?.cursor() ?? 0,
            selection: () => editor.current?.selection() ?? { from: 0, to: 0 },
            attach(link) {
              const text = ytext.toString();
              const next = withRecording(text, link);
              const c = minimalChange(text, next);
              if (!c) return;
              // As a change to the text, so the cursor stays put: in the properties it would show
              // them as YAML, with no player.
              const apply = () => {
                ytext.delete(c.from, c.to - c.from);
                ytext.insert(c.from, c.insert);
              };
              if (ytext.doc) ytext.doc.transact(apply);
              else apply();
            },
          }}
          onClose={() => setRecording(false)}
        />
      )}
      {medium && note && <MediumDialog vaultId={vaultId} noteId={noteId} title={note.title} onClose={() => setMedium(false)} />}
      {history && note && <History vaultId={vaultId} note={note} readOnly={readOnly} onClose={() => setHistory(false)} />}
    </div>
  );
}

/** The phone's format bar scrolls sideways: `more` while there are buttons past its right edge. */
function fadeWhileMore(el: HTMLDivElement | null) {
  if (el) el.classList.toggle("more", el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
}

// Replace ytext with next by editing only the span between their common prefix and suffix, so a
// ticked checkbox merges with whatever anyone else is typing.
function applyMinimal(ytext: Y.Text, next: string) {
  const cur = ytext.toString();
  let s = 0;
  while (s < cur.length && cur[s] === next[s]) s++;
  let e1 = cur.length;
  let e2 = next.length;
  while (e1 > s && e2 > s && cur[e1 - 1] === next[e2 - 1]) {
    e1--;
    e2--;
  }
  if (e1 > s) ytext.delete(s, e1 - s);
  if (e2 > s) ytext.insert(s, next.slice(s, e2));
}

/** How far the note can be trusted (F44): reviewed by a person, checked by an assistant, or
 *  changed since. Shown only once the note has been verified. */
function TrustChip({ trust }: { trust: Trust }) {
  const w = trustWords(trust);
  const stale = trust.changed || trust.tier === "unverified";
  return (
    <span className="trust-chip" data-tier={stale ? "changed" : trust.tier} title={w.hint}>
      <Icon name={stale ? "clock" : "check-plain"} size={13} /> {w.label}
    </span>
  );
}

/** What this note is (F16): its type's icon and name above the title. Tap it to open the type's
 *  page or change the type; an untyped note shows "Add a type" on hover. Changing type keeps every
 *  property, so nothing is lost. */
function TypeChip({ vaultId, noteId, type, readOnly }: { vaultId: number; noteId: number; type: string | null; readOnly: boolean }) {
  const { types } = useTypes();
  const def = typeNamed(type);
  if (!type && (readOnly || !types.length)) return null;
  const change = (to: string | null) => setProperties(vaultId, noteId, { type: to }).then(() => toast(to ? `Now a ${to}` : "No longer typed"), toastError);
  return (
    <Menu
      label={type ? `Type: ${type}` : "Add a type"}
      className={`type-chip colour-${def?.colour ?? "grey"}${type ? "" : " empty"}`}
      trigger={
        <>
          <Icon name={def?.icon ?? "shapes"} size={14} /> {type ?? "Add a type"}
        </>
      }
      items={() => [
        ...(type ? [{ label: `All ${type} notes`, icon: "list", onSelect: () => navigate(typeUrl(vaultId, type)) }] : []),
        ...(readOnly
          ? []
          : [
              ...types.filter((t) => t.name !== type).map((t) => ({ label: type ? `Make it a ${t.name}` : t.name, icon: t.icon, onSelect: () => void change(t.name) })),
              ...(type ? [{ label: "Remove the type", icon: "x", onSelect: () => void change(null) }] : []),
            ]),
      ]}
    />
  );
}


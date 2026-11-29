// Every action in one list (docs/PRINCIPLES.md §1–2). The ⌘K palette shows all that apply, the
// note's ⋯ menu those marked `noteMenu` (grouped as NOTE_MENU says), and the editor's `/` menu
// those marked `slash`, so an action is named, iconed and behaves the same wherever it's found.
//
// Screens publish what they can do with provide(): App the app-wide actions, the sidebar its
// own, an open note its actions and editor. It's module state, so CodeMirror (outside React)
// can read it too.

import type { BoardActions } from "../components/Board";
import type { EditorHandle } from "../components/Editor";
import type { Mode } from "../components/NoteView";
import { formatDate, isoDay } from "./templates";
import { chooseDialog, promptDialog, toast, toastError } from "../ui/overlays";
import { MENU_SEPARATOR, type MenuItem } from "../ui/Menu";
import { STATUS_COLOURS, statusMarkdown } from "../../src/blocks";
import { PALETTE } from "./colours";
import { openHelp } from "./help";
import { exportAixf } from "./aixf";
import { openSettings } from "./settings";
import { fullWidthOn, setFullWidth } from "./editorWidth";
import { MARKS } from "./format";
import { focusModeOn, setFocusMode } from "./focusMode";
import { typesState } from "./types";
import { newJournalEntry } from "./journal";
import { getTheme, setTheme } from "./theme";
import { setWritingAids, writingAidsOn } from "./writingAids";
import { pickCover, pickIcon } from "./look";
import { bringInLandscape, floeConnected, insertFloeDiagram } from "./floe";

/** Colour the selection (F10): pick a text colour, a highlight, or none. */
async function pickColour(e: EditorHandle) {
  const choice = await chooseDialog({
    title: "Colour",
    options: [
      ...PALETTE.map((p) => ({ value: `highlight:${p.name}`, label: `${p.label} highlight`, swatch: `hl-${p.name}` })),
      ...PALETTE.map((p) => ({ value: `text:${p.name}`, label: `${p.label} text`, swatch: `tc-${p.name}` })),
      { value: "none", label: "Remove colour", icon: "x" },
    ],
    placeholder: "Red, yellow highlight, none…",
  });
  if (!choice) return;
  if (choice === "none") return e.colour("text", null);
  const [kind, name] = choice.split(":") as ["text" | "highlight", any];
  e.colour(kind, name);
}

/** Status (F28): its words, then its colour. */
async function pickStatus(e: EditorHandle) {
  const label = await promptDialog({ title: "Status", label: "Says", placeholder: "In progress", action: "Next" });
  if (!label?.trim()) return;
  const colour = await chooseDialog({
    title: `“${label.trim()}”: colour`,
    options: STATUS_COLOURS.map((c) => ({ value: c, label: c[0]!.toUpperCase() + c.slice(1), swatch: `status-swatch status-${c}` })),
    placeholder: "Green, amber, red…",
  });
  if (colour) e.insert(statusMarkdown(label.trim(), colour as (typeof STATUS_COLOURS)[number]));
}

/** Date (F28): the browser's date picker, written as YYYY-MM-DD. Also `//` as you type. */
export async function pickDate(e: EditorHandle) {
  const day = await promptDialog({ title: "Date", value: isoDay(new Date()), action: "Insert", input: "date" });
  if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) e.insert(day);
}

export interface AppActions {
  canWrite: boolean;
  findNote(): void;
  search(): void;
  /** Every task in the vault. */
  tasks(): void;
  journal(): void;
  /** Check this collection (F44, src/collectionCheck.ts). */
  check?: () => void;
  /** The Book page (F45), in a collection set up as a book. */
  book?: () => void;
  /** Draw one of the book's boards, or bring it up to date, and open it (F45 step 4). */
  bookBoard?: (which: "cast" | "threads") => void;
  /** Ask the assistant for one of the book's jobs, on the open chapter if there is one (F45 step 5). */
  bookAsk?: (job: "draft" | "critique" | "check") => void;
  /** Review of saved articles (src/review.ts). */
  review?: () => void;
  home(): void;
  today(): void;
  newNote(): void;
  newFromTemplate(): void;
  /** F16: a note of a type (asks which, then the title), and a new type. */
  newTyped(type?: string): void;
  newType(): void;
  /** A new, empty board (F11). */
  newBoard(): void;
  /** Save a web page as a Weblink note. */
  saveLink(): void;
  isAdmin: boolean;
  trash(): void;
  toggleLeft(): void;
  toggleRight(): void;
  /** Open a note by path or title; its title, or null if there's no such note. */
  openNote(target: string): string | null;
  /** The guided tour (web/lib/tour.ts): the whole thing, or what's new since this device looked. */
  tour(kind: "full" | "new"): void;
  /** The AI side panel (⌘J). */
  askAi(): void;
  /** F24: import a Day One or Journey export into this collection's journal. */
  importDayOne(): void;
  /** Bring in cards from Recall (src/recallImport.ts). */
  importRecall?: () => void;
  /** F24: the assistant, given the last seven days of the journal. */
  reflect(): void;
  exportHref: string;
  /** The open collection's id. */
  vaultId: number;
  /** F22: this server can keep collections in folders on the Mac. */
  folders: boolean;
  /** New vault from GitHub (F14). */
  newGitVault(): void;
  /** On a GitHub vault: its branch. */
  git: GitActions | null;
}
export interface GitActions {
  pushed: boolean;
  hasPr: boolean;
  changes: number;
  unpushed: number;
  review(): void;
  pullRequest(): void;
  update(): void;
  cancel(): void;
  /** Changes go on their own (F19), and whether that's paused. */
  auto: boolean;
  paused: boolean;
  sendNow(): void;
  setPaused(paused: boolean): void;
}
export interface SidebarActions {
  newFolder(): void;
}
export interface NoteActions {
  readOnly: boolean;
  /** Summarise a Weblink note's saved article (editors, when there's an article). */
  summarise?(): void;
  /** F44: the assistant fills in the knowledge fields, suggests relationships and checks the
   *  note against its sources; a person marks it as verified (editors; not boards). */
  knowledge?: { fill(): void; suggest(): void; check(): void; verify(): void; unverify: (() => void) | null };
  /** F30 step 4: send this Weblink note's address to Longview (only when it's on). */
  sendToLongview?(): void;
  /** F41: a note of a landscape brought in from Floe: update it, open it in Floe. */
  floe?: { update(): void; open: (() => void) | null };
  /** F41: the note has Floe diagram blocks; refresh them from Floe. */
  floeDiagrams?(): void;
  /** F38: share this note by link, or manage its link. */
  shareLink?(): void;
  /** Publish to Medium: share the note in a form Medium imports (editors only, as sharing). */
  publishToMedium?(): void;
  /** Listen (F47): read the note aloud from the cursor, or stop (where speech is there; not boards). */
  listen?(): void;
  /** Record with Kokoro (F47): the note read by Kokoro on this Mac, saved with it (editors). */
  recordKokoro?(): void;
  /** L3: comment on the selected words (absent for viewers and the standalone file). */
  comment?(): void;
  /** F39: whether you follow this note, and following or not. */
  following?: boolean;
  setFollowing?(on: boolean): void;
  mode: Mode;
  narrow: boolean;
  editor: EditorHandle | null;
  downloadHref: string;
  setMode(m: Mode): void;
  history(): void;
  copyLink(): void;
  /** Its AI-XF id (F9), if it has one. */
  aixfId: string | null;
  rename(): void;
  moveTo(): void;
  /** Put it under another note (F42: writes its part-of). */
  placeUnder?: () => void;
  /** Open the board of what's part of this note, made when first asked for (F43 step 6). */
  openAsBoard?: () => void;
  /** Open the board of this note and everything related to it, made when first asked for. */
  relatedBoard?: () => void;
  /** Copy or move it to another of your vaults; `canSend` when there's one you can add to. */
  sendTo(move: boolean): void;
  canSend: boolean;
  trash(): void;
  pickPicture(): void;
  insertTemplate(): void;
  /** Star it in the sidebar (F7), or unstar it. */
  bookmark(): void;
  bookmarked: boolean;
  /** The `@name` chat box at the cursor: with this assistant, else the last one used. */
  /** Turn the selection (or the line) into a note of a type, leaving a link in its place. */
  makeTyped(): void;
  vaultId: number;
  /** Its look (F28): the emoji icon, the cover property as written, and the page width. */
  look: { icon: string | null; cover: string | null; width: "wide" | "full" | null };
}
export interface Ctx {
  app: AppActions | null;
  sidebar: SidebarActions | null;
  note: NoteActions | null;
  /** An open board (F11). */
  board: BoardActions | null;
}

const ctx: Ctx = { app: null, sidebar: null, note: null, board: null };
// The standalone file (standalone/) has no server, so it offers only the commands that work
// without one: offerOnly() names them, and every list below leaves the rest out.
let only: Set<string> | null = null;
export const offerOnly = (ids: string[]) => void (only = new Set(ids));
const offered = (c: Command) => !only || only.has(c.id);
/** A screen publishes what it can do now (null when it can't); commands read it at run time. */
export function provide<K extends keyof Ctx>(key: K, value: Ctx[K]): void {
  ctx[key] = value;
}
export const currentCtx = (): Ctx => ctx;

export type Group = "Insert" | "Note" | "Create" | "Go" | "View" | "Collection" | "Settings" | "Help";

export interface Command {
  id: string;
  title: string;
  group: Group;
  icon?: string;
  /** More words to find it by. */
  keywords?: string;
  /** Shown beside it, e.g. ⌘O. */
  shortcut?: string;
  /** In the editor's `/` menu. */
  slash?: boolean;
  /** In the note's ⋯ menu, where NOTE_MENU puts it. */
  noteMenu?: boolean;
  danger?: boolean;
  /** A link (downloads) rather than an action. */
  href?: (c: Ctx) => string;
  when(c: Ctx): boolean;
  run(c: Ctx): void;
}

// Conditions.
const writable = (c: Ctx) => !!c.note && !c.note.readOnly;
const editing = (c: Ctx) => writable(c) && c.note!.mode !== "read" && !!c.note!.editor;
const live = (c: Ctx) => editing(c) && c.note!.mode === "edit";
const ed = (c: Ctx) => c.note!.editor!;
const canCreate = (c: Ctx) => !!c.app?.canWrite;

/** Editor inserts, for the `/` menu and the palette. */
const insert = (id: string, title: string, icon: string, keywords: string, run: (e: EditorHandle) => void): Command => ({
  id: `insert.${id}`,
  title,
  group: "Insert",
  icon,
  keywords,
  slash: true,
  when: editing,
  run: (c) => run(ed(c)),
});

export const COMMANDS: Command[] = [
  // ── Insert (the `/` menu) ──────────────────────────────────────────────────────────────
  insert("h1", "Heading 1", "heading", "title h1 #", (e) => e.setBlock("# ")),
  insert("h2", "Heading 2", "heading", "subtitle h2 ##", (e) => e.setBlock("## ")),
  insert("h3", "Heading 3", "heading", "h3 ###", (e) => e.setBlock("### ")),
  insert("bullets", "Bulleted list", "list", "ul unordered points -", (e) => e.setBlock("- ")),
  insert("numbers", "Numbered list", "list-ordered", "ol ordered 1.", (e) => e.setBlock("1. ")),
  insert("todo", "To-do", "check", "task checkbox [ ]", (e) => e.setBlock("- [ ] ")),
  insert("quote", "Quote", "quote", "blockquote >", (e) => e.setBlock("> ")),
  insert("callout", "Callout", "callout", "admonition note tip warning info box", (e) => e.snippet("> [!${note}] ${Title}\n> ${}")),
  insert("table", "Table", "table", "grid columns rows", (e) => e.snippet("| ${Column} | ${Column} |\n| --- | --- |\n| ${} |  |\n")),
  insert("code", "Code block", "code", "snippet pre fence ```", (e) => e.snippet("```${language}\n${}\n```")),
  insert("divider", "Divider", "divider", "rule hr line ---", (e) => e.snippet("---\n${}")),
  insert("link", "Link to a note", "link", "wikilink [[ internal", (e) => e.insert("[[", true)),
  insert("tag", "Tag", "tag", "label #", (e) => e.insert("#", true)),
  insert("status", "Status", "flag", "lozenge label badge pill state progress done", (e) => void pickStatus(e)),
  insert("date", "Date", "calendar", "day today when picker //", (e) => void pickDate(e)),
  insert("toc", "Table of contents", "list", "toc contents headings outline [toc]", (e) => e.snippet("[TOC]\n${}")),
  { ...insert("floe", "Floe diagram…", "graph", "floe architecture c4 mermaid diagram landscape system context", (e) => void insertFloeDiagram(e)), when: (c) => editing(c) && floeConnected() },
  // Inline formatting (web/lib/format.ts): each toggles, so the same key takes it off again.
  ...MARKS.map(
    (m): Command => ({
      id: `format.${m.label.toLowerCase().replace(/\s+/g, "-")}`,
      title: m.label,
      group: "Insert",
      icon: m.mark === "`" ? "code" : "text",
      keywords: `format style ${m.mark} ${m.label === "Strikethrough" ? "strike cross out" : m.label === "Highlight" ? "mark ==" : ""}`,
      shortcut: m.key?.replace("Mod-Shift-", "⌘⇧").replace("Mod-", "⌘").toUpperCase(),
      when: editing,
      run: (c) => ed(c).toggleMark(m.mark),
    }),
  ),
  { id: "format.link", title: "Link…", group: "Insert", icon: "link", keywords: "hyperlink url web address wikilink selected words", when: editing, run: (c) => void ed(c).linkSelection() },
  {
    id: "format.colour",
    title: "Colour…",
    group: "Insert",
    icon: "sparkle",
    keywords: "color colour highlight highlighter text red yellow green blue mark",
    shortcut: "⌘⇧H",
    when: editing,
    run: (c) => void pickColour(ed(c)),
  },
  insert("today", "Today's date", "calendar", "now day iso", (e) => e.insert(formatDate(new Date(), "YYYY-MM-DD"))),
  insert("time", "Current time", "clock", "now hour", (e) => e.insert(formatDate(new Date(), "HH:mm"))),
  {
    id: "insert.picture",
    title: "Insert picture",
    group: "Insert",
    icon: "image",
    keywords: "photo image camera upload attachment",
    slash: true,
    noteMenu: true,
    when: editing,
    run: (c) => c.note!.pickPicture(),
  },
  {
    id: "insert.template",
    title: "Insert template…",
    group: "Insert",
    icon: "template",
    keywords: "boilerplate snippet",
    slash: true,
    noteMenu: true,
    when: editing,
    run: (c) => c.note!.insertTemplate(),
  },
  {
    id: "insert.property",
    title: "Add property",
    group: "Insert",
    icon: "list",
    keywords: "frontmatter yaml metadata field",
    slash: true,
    noteMenu: true,
    when: live,
    run: (c) => ed(c).addProperty(),
  },
  {
    id: "insert.relationship",
    title: "Add relationship",
    group: "Insert",
    icon: "link",
    keywords: "relation parent child part of depends supersedes ai-xf",
    slash: true,
    noteMenu: true,
    when: live,
    run: (c) => ed(c).addRelationship(),
  },


  // ── This note (the ⋯ menu) ─────────────────────────────────────────────────────────────
  { id: "note.source", title: "Source mode", group: "View", icon: "code", keywords: "markdown raw", noteMenu: true, when: (c) => writable(c) && c.note!.mode !== "source", run: (c) => c.note!.setMode("source") },
  { id: "note.live", title: "Live preview", group: "View", icon: "edit", keywords: "edit wysiwyg", noteMenu: true, when: (c) => writable(c) && c.note!.mode !== "edit", run: (c) => c.note!.setMode("edit") },
  { id: "note.split", title: "Edit and preview side by side", group: "View", icon: "split", keywords: "split", when: (c) => writable(c) && !c.note!.narrow && c.note!.mode !== "split", run: (c) => c.note!.setMode("split") },
  { id: "note.read", title: "Reading view", group: "View", icon: "book", keywords: "preview read only", when: (c) => !!c.note && c.note.mode !== "read", run: (c) => c.note!.setMode("read") },
  { id: "note.typed", title: "Turn into a typed note…", group: "Note", icon: "sparkle", keywords: "convert make person task project object type extract link new note from selection line", when: (c) => writable(c) && typesState().types.length > 0, run: (c) => c.note!.makeTyped() },
  { id: "note.floe-update", title: "Update from Floe", group: "Note", icon: "arrow-down", keywords: "floe landscape architecture refresh sync pull", noteMenu: true, when: (c) => !!c.note?.floe && writable(c), run: (c) => c.note!.floe!.update() },
  { id: "note.floe-open", title: "Open in Floe", group: "Note", icon: "globe", keywords: "floe landscape architecture model", noteMenu: true, when: (c) => !!c.note?.floe?.open, run: (c) => c.note!.floe!.open!() },
  { id: "note.floe-diagrams", title: "Update Floe diagrams", group: "Note", icon: "graph", keywords: "floe mermaid c4 refresh diagram", noteMenu: true, when: (c) => !!c.note?.floeDiagrams && writable(c), run: (c) => c.note!.floeDiagrams!() },
  { id: "note.summarise", title: "Summarise article", group: "Note", icon: "sparkle", keywords: "summary summarise summarize ai key points tags article weblink read later recall", noteMenu: true, when: (c) => !!c.note?.summarise, run: (c) => c.note!.summarise!() },
  { id: "note.fill-fields", title: "Fill in knowledge fields…", group: "Note", icon: "sparkle", keywords: "assistant ai okf ai-xf description status sources stale provenance metadata summary", noteMenu: true, when: (c) => !!c.note?.knowledge, run: (c) => c.note!.knowledge!.fill() },
  { id: "note.suggest-links", title: "Suggest relationships…", group: "Note", icon: "link", keywords: "assistant ai typed links kinds depends supports contradicts supersedes part of ai-xf relate", noteMenu: true, when: (c) => !!c.note?.knowledge, run: (c) => c.note!.knowledge!.suggest() },
  { id: "note.check-sources", title: "Check against sources…", group: "Note", icon: "search", keywords: "assistant ai verify verified fact check sources trust", noteMenu: true, when: (c) => !!c.note?.knowledge, run: (c) => c.note!.knowledge!.check() },
  { id: "note.verify", title: "Mark as verified", group: "Note", icon: "check-plain", keywords: "verified reviewed trust checked okf ai-xf approve sign off", noteMenu: true, when: (c) => !!c.note?.knowledge, run: (c) => c.note!.knowledge!.verify() },
  { id: "note.unverify", title: "Take the last verification back", group: "Note", icon: "x", keywords: "unverify verified trust undo", noteMenu: true, when: (c) => !!c.note?.knowledge?.unverify, run: (c) => c.note!.knowledge!.unverify!() },
  { id: "note.longview", title: "Send to Longview…", group: "Note", icon: "send", keywords: "longview save url article knowledge base weblink", noteMenu: true, when: (c) => !!c.note?.sendToLongview, run: (c) => c.note!.sendToLongview!() },
  { id: "note.share", title: "Share by link…", group: "Note", icon: "globe", keywords: "public read only page send someone url private link", noteMenu: true, when: (c) => !!c.note?.shareLink, run: (c) => c.note!.shareLink!() },
  { id: "note.medium", title: "Publish to Medium…", group: "Note", icon: "upload", keywords: "medium blog article story import post publish share", noteMenu: true, when: (c) => !!c.note?.publishToMedium, run: (c) => c.note!.publishToMedium!() },
  { id: "note.comment", title: "Comment…", group: "Note", icon: "edit", keywords: "comment note remark discuss reply annotate feedback", noteMenu: true, when: (c) => !!c.note?.comment, run: (c) => c.note!.comment!() },
  { id: "note.follow", title: "Follow this note", group: "Note", icon: "eye", keywords: "watch notify subscribe changes tell me", noteMenu: true, when: (c) => !!c.note?.setFollowing && !c.note.following, run: (c) => c.note!.setFollowing!(true) },
  { id: "note.unfollow", title: "Stop following", group: "Note", icon: "eye", keywords: "unwatch unsubscribe notify", noteMenu: true, when: (c) => !!c.note?.setFollowing && !!c.note.following, run: (c) => c.note!.setFollowing!(false) },
  { id: "note.history", title: "Version history", group: "Note", icon: "history", keywords: "revisions restore undo old", noteMenu: true, when: (c) => !!c.note, run: (c) => c.note!.history() },
  { id: "note.listen", title: "Listen: read aloud", group: "View", icon: "listen", shortcut: "⌥L", keywords: "speak speech read aloud voice audio hear text to speech tts", when: (c) => !!c.note?.listen, run: (c) => c.note!.listen!() },
  { id: "note.kokoro", title: "Record with Kokoro…", group: "Note", icon: "listen", keywords: "audio recording voice read aloud speech tts kokoro mp3 m4a podcast listen later", noteMenu: true, when: (c) => !!c.note?.recordKokoro, run: (c) => c.note!.recordKokoro!() },
  { id: "note.download", title: "Download .md", group: "Note", icon: "download", keywords: "export markdown file", noteMenu: true, when: (c) => !!c.note, href: (c) => c.note!.downloadHref, run: (c) => void (location.href = c.note!.downloadHref) },
  { id: "note.bookmark", title: "Bookmark", group: "Note", icon: "bookmark", keywords: "star favourite pin sidebar", noteMenu: true, when: (c) => !!c.note && !c.note.bookmarked, run: (c) => c.note!.bookmark() },
  { id: "note.unbookmark", title: "Remove bookmark", group: "Note", icon: "bookmark", keywords: "unstar favourite pin", noteMenu: true, when: (c) => !!c.note && c.note.bookmarked, run: (c) => c.note!.bookmark() },
  { id: "note.copyid", title: "Copy the note's id", group: "Note", icon: "copy", keywords: "ai-xf identifier stable clipboard", noteMenu: true, when: (c) => !!c.note?.aixfId, run: (c) => void navigator.clipboard?.writeText(c.note!.aixfId!).then(() => toast("Id copied"), toastError) },
  { id: "note.copylink", title: "Copy wikilink", group: "Note", icon: "link", keywords: "clipboard [[", noteMenu: true, when: (c) => !!c.note, run: (c) => c.note!.copyLink() },
  { id: "note.rename", title: "Rename", group: "Note", icon: "edit", keywords: "title name", noteMenu: true, when: writable, run: (c) => c.note!.rename() },
  { id: "note.icon", title: "Icon…", group: "Note", icon: "sparkle", keywords: "emoji page icon symbol", noteMenu: true, when: editing, run: (c) => void pickIcon(ed(c), c.note!.look.icon) },
  { id: "note.cover", title: "Cover picture…", group: "Note", icon: "image", keywords: "banner header image page cover", noteMenu: true, when: editing, run: (c) => void pickCover(c.note!.vaultId, ed(c), c.note!.look.cover) },
  { id: "note.foldheadings", title: "Fold all headings", group: "Note", icon: "chevron", keywords: "collapse outline sections hide", when: (c) => !!c.note?.editor && c.note.mode !== "read", run: (c) => c.note!.editor!.foldHeadings() },
  { id: "note.unfold", title: "Unfold all", group: "Note", icon: "chevron", keywords: "expand open sections show folded", when: (c) => !!c.note?.editor && c.note.mode !== "read", run: (c) => c.note!.editor!.unfoldAll() },
  { id: "note.wide", title: "Wide page", group: "Note", icon: "panel", keywords: "width full wider page layout", when: (c) => editing(c) && !c.note!.look.width, run: (c) => ed(c).setProperty("width", "wide") },
  { id: "note.narrow", title: "Normal page width", group: "Note", icon: "panel", keywords: "width narrow page layout", when: (c) => editing(c) && !!c.note!.look.width, run: (c) => ed(c).setProperty("width", null) },
  { id: "note.place", title: "Place under…", group: "Note", icon: "rows", keywords: "part of parent put inside explorer relationship hub file under", noteMenu: true, when: (c) => writable(c) && !!c.note?.placeUnder, run: (c) => c.note!.placeUnder!() },
  { id: "note.move", title: "Move to…", group: "Note", icon: "folder", keywords: "file folder organise", noteMenu: true, when: writable, run: (c) => c.note!.moveTo() },
  { id: "note.copyvault", title: "Copy to another collection…", group: "Note", icon: "copy", keywords: "vault duplicate collection repo github send", noteMenu: true, when: (c) => !!c.note?.canSend, run: (c) => c.note!.sendTo(false) },
  { id: "note.movevault", title: "Move to another collection…", group: "Note", icon: "vault", keywords: "vault transfer collection repo github send", noteMenu: true, when: (c) => writable(c) && c.note!.canSend, run: (c) => c.note!.sendTo(true) },
  { id: "note.trash", title: "Move to Trash", group: "Note", icon: "trash", keywords: "delete remove", noteMenu: true, danger: true, when: writable, run: (c) => c.note!.trash() },

  // ── Create, go, vault (the palette) ────────────────────────────────────────────────────
  { id: "create.note", title: "New note", group: "Create", icon: "plus", shortcut: "⌥N", keywords: "add page", when: canCreate, run: (c) => c.app!.newNote() },
  { id: "create.template", title: "New note from template", group: "Create", icon: "template", when: canCreate, run: (c) => c.app!.newFromTemplate() },
  { id: "create.board", title: "New board", group: "Create", icon: "graph", keywords: "canvas whiteboard visual cards map heptabase scrintal mind", when: canCreate, run: (c) => c.app!.newBoard() },
  { id: "board.write", title: "Write on the card", group: "Note", icon: "edit", keywords: "board canvas card edit type note text", when: (c) => !!c.board?.write && writable(c), run: (c) => c.board!.write!() },
  { id: "board.fold", title: "Fold or unfold the cards", group: "Note", icon: "chevron", keywords: "board canvas card collapse title", when: (c) => !!c.board?.hasSelection && writable(c), run: (c) => c.board!.fold() },
  { id: "board.fittext", title: "Fit the cards to their text", group: "Note", icon: "width", keywords: "board canvas card height size grow", when: (c) => !!c.board?.hasSelection && writable(c), run: (c) => c.board!.fitText() },
  { id: "board.tonote", title: "Make this card a note…", group: "Note", icon: "file", keywords: "board canvas text card convert", when: (c) => !!c.board?.toNote && writable(c), run: (c) => c.board!.toNote!() },
  { id: "board.snap", title: "Snap cards to the grid", group: "Note", icon: "table", keywords: "board canvas grid align guides", when: (c) => !!c.board && writable(c), run: (c) => c.board!.toggleSnap() },
  { id: "board.text", title: "Add a text card", group: "Note", icon: "text", keywords: "board canvas card write", when: (c) => !!c.board && writable(c), run: (c) => c.board!.addText() },
  { id: "board.note", title: "Add a note to the board…", group: "Note", icon: "file", keywords: "board canvas card existing", when: (c) => !!c.board && writable(c), run: (c) => c.board!.addNote() },
  { id: "board.newnote", title: "New note on the board…", group: "Note", icon: "plus", keywords: "board canvas card create", when: (c) => !!c.board && writable(c), run: (c) => c.board!.newNote() },
  { id: "board.link", title: "Add a link card…", group: "Note", icon: "globe", keywords: "board canvas card web url", when: (c) => !!c.board && writable(c), run: (c) => c.board!.addLink() },
  { id: "board.group", title: "Group on the board…", group: "Note", icon: "rows", keywords: "board canvas section frame", when: (c) => !!c.board && writable(c), run: (c) => c.board!.addGroup() },
  { id: "board.arrange", title: "Arrange the group", group: "Note", icon: "rows", keywords: "board canvas section tidy grid layout cards", when: (c) => !!c.board?.group && writable(c), run: (c) => c.board!.group!.arrange() },
  { id: "board.fitgroup", title: "Fit the group to its cards", group: "Note", icon: "width", keywords: "board canvas section frame size shrink", when: (c) => !!c.board?.group && writable(c), run: (c) => c.board!.group!.fit() },
  { id: "board.namegroup", title: "Name the group…", group: "Note", icon: "tag", keywords: "board canvas section rename label title", when: (c) => !!c.board?.group && writable(c), run: (c) => c.board!.group!.rename() },
  { id: "board.arrowstyle", title: "Arrow style…", group: "Note", icon: "branch", keywords: "board canvas edge line dashed dotted straight curved right angle both ways arrowhead", when: (c) => !!c.board?.hasArrow && writable(c), run: (c) => c.board!.arrowStyle() },
  { id: "board.details", title: "Tags and properties on cards", group: "View", icon: "template", keywords: "board canvas card type show hide details", when: (c) => !!c.board, run: (c) => c.board!.toggleDetails() },
  { id: "board.fit", title: "Fit the board", group: "View", icon: "width", keywords: "board canvas zoom all show", when: (c) => !!c.board, run: (c) => c.board!.fit() },
  { id: "board.tidy", title: "Tidy up the board", group: "Note", icon: "columns", keywords: "board canvas arrange overlap grid snap layout", when: (c) => !!c.board && writable(c), run: (c) => c.board!.tidy() },
  { id: "board.related", title: "Add related notes to the board", group: "Note", icon: "link", keywords: "board canvas graph links backlinks relationships neighbours connected around expand", when: (c) => !!c.board?.related, run: (c) => c.board!.related!() },
  { id: "board.mindmap", title: "Mind map from the selected card", group: "Note", icon: "branch", keywords: "board canvas layout tree arrange", when: (c) => !!c.board?.hasSelection && writable(c), run: (c) => c.board!.mindMap() },
  { id: "board.remove", title: "Remove from the board", group: "Note", icon: "trash", keywords: "board canvas delete card arrow", when: (c) => !!c.board && (c.board.hasSelection || c.board.hasArrow) && writable(c), run: (c) => c.board!.remove() },
  { id: "board.front", title: "Bring to front", group: "Note", icon: "arrow-up", keywords: "board canvas order raise top", when: (c) => !!c.board?.hasSelection && writable(c), run: (c) => c.board!.front() },
  { id: "board.back", title: "Send to back", group: "Note", icon: "arrow-down", keywords: "board canvas order lower bottom", when: (c) => !!c.board?.hasSelection && writable(c), run: (c) => c.board!.back() },
  { id: "board.label", title: "Label the arrow…", group: "Note", icon: "tag", keywords: "board canvas edge connection text", when: (c) => !!c.board?.hasArrow && writable(c), run: (c) => c.board!.labelArrow() },
  { id: "board.reverse", title: "Reverse the arrow", group: "Note", icon: "swap", keywords: "board canvas edge direction turn round swap flip", when: (c) => !!c.board?.hasArrow && writable(c), run: (c) => c.board!.reverse() },
  { id: "board.connect", title: "Connect to…", group: "Note", icon: "arrow-right", keywords: "board canvas arrow join edge link card keyboard", when: (c) => !!c.board?.hasSelection && writable(c), run: (c) => c.board!.connect() },
  { id: "board.arrows", title: "Arrows on this board", group: "View", icon: "list", keywords: "board canvas edges list sentences connections screen reader", when: (c) => !!c.board, run: (c) => c.board!.arrows() },
  { id: "board.relation", title: "Make the arrow a relationship…", group: "Note", icon: "link", keywords: "board canvas edge property link type", when: (c) => !!c.board?.relation && writable(c), run: (c) => c.board!.relation!() },
  { id: "create.typed", title: "New note of a type…", group: "Create", icon: "shapes", keywords: "type object person meeting project book thing", when: canCreate, run: (c) => c.app!.newTyped() },
  { id: "create.weblink", title: "Save a web link…", group: "Create", icon: "link", keywords: "url bookmark article page web clip read later weblink", when: canCreate, run: (c) => c.app!.saveLink() },
  { id: "create.type", title: "New type", group: "Create", icon: "shapes", keywords: "type object schema properties define kind", when: canCreate, run: (c) => c.app!.newType() },
  { id: "create.github", title: "New collection from GitHub…", group: "Create", icon: "branch", keywords: "vault repo repository git clone import pull request docs", when: (c) => !!c.app, run: (c) => c.app!.newGitVault() },
  { id: "git.review", title: "Review changes", group: "Collection", icon: "branch", keywords: "github git diff branch changed", when: (c) => !!c.app?.git, run: (c) => c.app!.git!.review() },
  { id: "git.pr", title: "Open pull request", group: "Collection", icon: "pull-request", keywords: "github pr push commit", when: (c) => !!c.app?.canWrite && !!c.app.git && !c.app.git.hasPr && c.app.git.changes > 0, run: (c) => c.app!.git!.pullRequest() },
  { id: "git.push", title: "Push changes to the pull request", group: "Collection", icon: "pull-request", keywords: "github pr commit", when: (c) => !!c.app?.canWrite && !!c.app.git?.hasPr && c.app.git.unpushed > 0, run: (c) => c.app!.git!.pullRequest() },
  { id: "git.send", title: "Send to GitHub now", group: "Collection", icon: "upload", keywords: "github push publish sync automatic", when: (c) => !!c.app?.canWrite && !!c.app.git?.auto, run: (c) => c.app!.git!.sendNow() },
  { id: "git.pause", title: "Pause automatic pushes", group: "Collection", icon: "pause", keywords: "github stop hold sync schedule", when: (c) => !!c.app?.canWrite && !!c.app.git?.auto && !c.app.git.paused, run: (c) => c.app!.git!.setPaused(true) },
  { id: "git.resume", title: "Carry on with automatic pushes", group: "Collection", icon: "play", keywords: "github resume unpause sync schedule", when: (c) => !!c.app?.canWrite && !!c.app.git?.auto && c.app.git.paused, run: (c) => c.app!.git!.setPaused(false) },
  { id: "git.sending", title: "How changes go to GitHub…", group: "Settings", icon: "settings", keywords: "github automatic schedule review sync publish main push", when: (c) => !!c.app?.git, run: () => openSettings("vault") },
  { id: "git.update", title: "Update from GitHub", group: "Collection", icon: "download", keywords: "pull main merge sync fetch", when: (c) => !!c.app?.canWrite && !!c.app.git, run: (c) => c.app!.git!.update() },
  { id: "git.cancel", title: "Cancel the branch", group: "Collection", icon: "undo", keywords: "github discard revert reset", danger: true, when: (c) => !!c.app?.canWrite && !!c.app.git && (c.app.git.changes > 0 || c.app.git.pushed), run: (c) => c.app!.git!.cancel() },
  { id: "create.folder", title: "New folder", group: "Create", icon: "folder-plus", keywords: "directory", when: (c) => canCreate(c) && !!c.sidebar, run: (c) => c.sidebar!.newFolder() },
  { id: "go.today", title: "Today's note", group: "Go", icon: "calendar", keywords: "daily journal", when: (c) => !!c.app, run: (c) => c.app!.today() },
  { id: "go.find", title: "Find a note", group: "Go", icon: "search", shortcut: "⌘O", keywords: "open switcher quick", when: (c) => !!c.app, run: (c) => c.app!.findNote() },
  { id: "go.search", title: "Search", group: "Go", icon: "search", shortcut: "⌘⇧F", keywords: "full text find in notes", when: (c) => !!c.app, run: (c) => c.app!.search() },
  { id: "journal.new", title: "New journal entry", group: "Create", icon: "edit", keywords: "journal diary day one write today reflect entry", noteMenu: true, when: (c) => !!c.app, run: () => newJournalEntry() },
  { id: "journal.reflect", title: "Reflect on this week", group: "Create", icon: "sparkle", keywords: "journal week review summary diary ai assistant think", when: (c) => !!c.app, run: (c) => c.app!.reflect() },
  { id: "recall.import", title: "Bring in cards from Recall…", group: "Collection", icon: "download", keywords: "recall import cards articles videos read later weblinks migrate", when: (c) => !!c.app?.canWrite && !!c.app.importRecall, run: (c) => c.app!.importRecall!() },
  { id: "journal.import", title: "Import from Day One or Journey", group: "Collection", icon: "upload", keywords: "journal diary dayone day one journey export json zip import", when: (c) => !!c.app?.canWrite, run: (c) => c.app!.importDayOne() },
  { id: "go.review", title: "Review saved articles", group: "Go", icon: "history", keywords: "review remember spaced repetition quiz articles weblinks read later recall", when: (c) => !!c.app?.review, run: (c) => c.app!.review!() },
  { id: "go.journal", title: "Journal", group: "Go", icon: "book", keywords: "diary entries on this day day one", when: (c) => !!c.app, run: (c) => c.app!.journal() },
  { id: "go.book", title: "Book: chapters and their facts", group: "Go", icon: "book", keywords: "book chapters manuscript facts summary characters threads plot novel fill in index", when: (c) => !!c.app?.book, run: (c) => c.app!.book!() },
  { id: "go.book-cast", title: "Book: who relates to whom, as a board", group: "Go", icon: "shapes", keywords: "book board characters relationships cast concept map draw redraw picture diagram", when: (c) => !!c.app?.bookBoard, run: (c) => c.app!.bookBoard!("cast") },
  { id: "go.book-threads", title: "Book: threads through the chapters, as a board", group: "Go", icon: "shapes", keywords: "book board plot threads lines of argument structure timeline draw redraw picture diagram", when: (c) => !!c.app?.bookBoard, run: (c) => c.app!.bookBoard!("threads") },
  { id: "book.draft", title: "Book: draft from here", group: "Note", icon: "sparkle", keywords: "book write continue chapter draft assistant ai next passage prose", when: (c) => !!c.app?.bookAsk, run: (c) => c.app!.bookAsk!("draft") },
  { id: "book.critique", title: "Book: critique this chapter", group: "Note", icon: "sparkle", keywords: "book chapter critique edit editor feedback review assistant ai", when: (c) => !!c.app?.bookAsk, run: (c) => c.app!.bookAsk!("critique") },
  { id: "book.check", title: "Book: check continuity", group: "Note", icon: "sparkle", keywords: "book continuity consistency contradiction check plot hole terms claims assistant ai", when: (c) => !!c.app?.bookAsk, run: (c) => c.app!.bookAsk!("check") },
  { id: "go.check", title: "Check this collection", group: "Go", icon: "flag", keywords: "knowledge check report stale verified unverified changed deprecated contradicts description okf ai-xf trust audit health", when: (c) => !!c.app?.check, run: (c) => c.app!.check!() },
  { id: "go.tasks", title: "Tasks", group: "Go", icon: "check", keywords: "todo to-do checklist due open done", when: (c) => !!c.app, run: (c) => c.app!.tasks() },
  { id: "note.openboard", title: "Open as board", group: "Note", icon: "graph", keywords: "board box canvas map areas parts hub what is part of this", noteMenu: true, when: (c) => !!c.note?.openAsBoard, run: (c) => c.note!.openAsBoard!() },
  { id: "note.relatedboard", title: "Related notes as a board", group: "Note", icon: "graph", keywords: "graph links backlinks relationships neighbours connected network map around board canvas", noteMenu: true, when: (c) => !!c.note?.relatedBoard, run: (c) => c.note!.relatedBoard!() },
  { id: "go.home", title: "Collection home", group: "Go", icon: "vault", keywords: "vault start recent", when: (c) => !!c.app, run: (c) => c.app!.home() },
  { id: "view.files", title: "Show or hide the file panel", group: "View", icon: "panel-left", shortcut: "⌘\\", keywords: "sidebar files tree left folders focus", when: (c) => !!c.app, run: (c) => c.app!.toggleLeft() },
  { id: "view.ai", title: "Ask your agent in the side panel", group: "View", icon: "sparkle", shortcut: "⌘J", keywords: "ai assistant agent chat claude acp librarian organise", when: (c) => !!c.app, run: (c) => c.app!.askAi() },
  { id: "view.focus", title: "Focus mode", group: "View", icon: "book", keywords: "zen distraction free writing typewriter hide everything", when: (c) => !!c.note && !focusModeOn(), run: () => setFocusMode(true) },
  { id: "view.unfocus", title: "Leave focus mode", group: "View", icon: "x", keywords: "zen distraction exit", when: (c) => !!c.note && focusModeOn(), run: () => setFocusMode(false) },
  { id: "view.fullwidth", title: "Full-width editor", group: "View", icon: "width", keywords: "wide wider page width fill window stretch layout", when: (c) => !!c.app && !fullWidthOn(), run: () => setFullWidth(true) },
  { id: "view.normalwidth", title: "Normal editor width", group: "View", icon: "width", keywords: "narrow reading width page layout", when: (c) => !!c.app && fullWidthOn(), run: () => setFullWidth(false) },
  { id: "view.theme.auto", title: "Theme: Auto (follow the system)", group: "View", icon: "theme-auto", keywords: "appearance dark light mode system colour scheme", when: () => getTheme() !== "auto", run: () => setTheme("auto") },
  { id: "view.theme.light", title: "Theme: Light", group: "View", icon: "sun", keywords: "appearance light mode day colour scheme", when: () => getTheme() !== "light", run: () => setTheme("light") },
  { id: "view.theme.dark", title: "Theme: Dark", group: "View", icon: "moon", keywords: "appearance dark mode night colour scheme", when: () => getTheme() !== "dark", run: () => setTheme("dark") },
  { id: "view.spelling.off", title: "Turn off spelling and grammar help", group: "View", icon: "x", keywords: "spellcheck spell check autocorrect grammarly suggestions writing", when: () => writingAidsOn(), run: () => setWritingAids(false) },
  { id: "view.spelling.on", title: "Turn on spelling and grammar help", group: "View", icon: "check", keywords: "spellcheck spell check autocorrect grammarly suggestions writing", when: () => !writingAidsOn(), run: () => setWritingAids(true) },
  { id: "view.panel", title: "Show or hide the side panel", group: "View", icon: "panel", keywords: "outline backlinks right sidebar calendar", when: (c) => !!c.note, run: (c) => c.app!.toggleRight() },
  { id: "vault.import", title: "Import markdown", group: "Collection", icon: "upload", keywords: "markdown zip upload", when: canCreate, run: () => openSettings("vault") },
  { id: "vault.aixf", title: "Export collection as AI-XF bundle", group: "Collection", icon: "download", keywords: "ai-xf aixf longview okf bundle export typed links ids", when: (c) => !!c.app, run: (c) => void exportAixf(c.app!.vaultId, c.app!.canWrite) },
  { id: "vault.export", title: "Export collection as .zip", group: "Collection", icon: "download", keywords: "vault download backup markdown", when: (c) => !!c.app, href: (c) => c.app!.exportHref, run: (c) => void (location.href = c.app!.exportHref) },
  { id: "vault.trash", title: "Trash", group: "Collection", icon: "trash", keywords: "deleted restore", when: canCreate, run: (c) => c.app!.trash() },
  // Settings (F17): one command per section, so ⌘K finds a setting by what it's about.
  { id: "settings.open", title: "Settings", group: "Settings", icon: "settings", keywords: "preferences options configure", when: (c) => !!c.app, run: () => openSettings() },
  { id: "settings.account", title: "Account", group: "Settings", icon: "user", keywords: "profile name password sign out log out", when: (c) => !!c.app, run: () => openSettings("account") },
  { id: "settings.vault", title: "Collection settings", group: "Settings", icon: "vault", keywords: "vault this collection members share invite people role rename export leave delete", when: (c) => !!c.app, run: () => openSettings("vault") },
  { id: "settings.folder", title: "Keep in a folder on this Mac", group: "Settings", icon: "folder", keywords: "folder mac disk files markdown obsidian sync local laptop export setup kept", when: (c) => !!c.app?.folders, run: () => openSettings("vault") },
  { id: "settings.site", title: "Publish as a website", group: "Settings", icon: "globe", keywords: "web site publish public page share link unlisted take down unpublish", when: (c) => !!c.app, run: () => openSettings("site") },
  { id: "settings.assistants", title: "Agents on this Mac", group: "Settings", icon: "sparkle", keywords: "ai agent assistant claude acp helper pair", when: (c) => !!c.app, run: () => openSettings("assistants") },
  { id: "floe.bring", title: "Bring in a landscape from Floe…", group: "Collection", icon: "download", keywords: "floe architecture landscape c4 systems import model", when: (c) => canCreate(c) && floeConnected(), run: (c) => void bringInLandscape(c.app!.vaultId, (p) => void c.app!.openNote(p)) },
  { id: "settings.connections", title: "Connections", group: "Settings", icon: "link", keywords: "github token claude mcp code agent iphone share shortcut capture", when: (c) => !!c.app, run: () => openSettings("connections") },
  { id: "help.open", title: "Help", group: "Help", icon: "help", keywords: "guide manual how to docs documentation explain learn ?", when: (c) => !!c.app, run: () => openHelp() },
  { id: "help.tour", title: "Take the tour", group: "Help", icon: "lightbulb", keywords: "guided tour walkthrough introduction start learn how welcome", when: (c) => !!c.app, run: (c) => c.app!.tour("full") },
  { id: "help.whatsnew", title: "What's new", group: "Help", icon: "sparkle", keywords: "new features release changes recent updates tour", when: (c) => !!c.app, run: (c) => c.app!.tour("new") },
  { id: "help.shortcuts", title: "Keyboard shortcuts", group: "Help", icon: "help", keywords: "keys hotkeys help", when: (c) => !!c.app, run: () => openHelp("shortcuts") },
  { id: "settings.admin", title: "Admin", group: "Settings", icon: "users", keywords: "accounts users create storage database", when: (c) => !!c.app?.isAdmin, run: () => openSettings("admin") },
];

/** The note's ⋯ menu: commands by id, `SEP` lines, and named groups that open as submenus.
 *  View switches are there only on a phone, where the header has one Edit/Read toggle instead of
 *  the mode buttons. To add an item, put its id where it goes (a command needs `noteMenu: true`). */
export const SEP = "-";
export type NoteMenuSpec = string | { group: string; icon: string; items: string[] };
export const NOTE_MENU: NoteMenuSpec[] = [
  "note.listen", "note.source", "note.live", "view.focus", "view.unfocus",
  SEP,
  "note.bookmark", "note.unbookmark", "note.comment", "note.follow", "note.unfollow", "note.history",
  SEP,
  { group: "Add", icon: "plus", items: ["note.summarise", "insert.property", "insert.relationship", "insert.picture", "insert.template", "note.icon", "note.cover", "journal.new"] },
  { group: "Knowledge", icon: "sparkle", items: ["note.fill-fields", "note.suggest-links", SEP, "note.verify", "note.check-sources", "note.unverify"] },
  { group: "Share & export", icon: "send", items: ["note.share", "note.medium", "note.longview", "note.download", "note.kokoro", SEP, "note.copylink", "note.copyid"] },
  { group: "Organise", icon: "folder", items: ["note.rename", "note.place", "note.move", "note.copyvault", "note.movevault", "note.openboard", "note.relatedboard"] },
  { group: "Floe", icon: "shapes", items: ["note.floe-update", "note.floe-diagrams", "note.floe-open"] },
  SEP,
  "note.trash",
];

/** What the ⋯ menu shows: a command, a line, or a group of them. */
export type NoteMenuEntry = { command: Command } | { separator: true } | { group: string; icon: string; items: NoteMenuEntry[] };

/** Lines only between items: none first, last or twice in a row. */
function tidy(entries: NoteMenuEntry[]): NoteMenuEntry[] {
  const out: NoteMenuEntry[] = [];
  const isLine = (e: NoteMenuEntry | undefined) => !!e && "separator" in e;
  for (const e of entries) if (!isLine(e) || (out.length && !isLine(out.at(-1)))) out.push(e);
  while (isLine(out.at(-1))) out.pop();
  return out;
}

/** Shape a menu spec with `pick` (a command id to the command, or null when it doesn't apply):
 *  commands that don't apply are left out, then empty groups, a group of one becomes that item,
 *  and lines are tidied. */
export function shapeMenu(spec: NoteMenuSpec[], pick: (id: string) => Command | null): NoteMenuEntry[] {
  const one = (id: string): NoteMenuEntry | null => {
    if (id === SEP) return { separator: true };
    const command = pick(id);
    return command ? { command } : null;
  };
  const entries = spec.flatMap((s): NoteMenuEntry[] => {
    if (typeof s === "string") return [one(s)].filter((e) => e !== null);
    const items = tidy(s.items.map(one).filter((e) => e !== null));
    if (items.length === 0) return [];
    if (items.length === 1) return items;
    return [{ group: s.group, icon: s.icon, items }];
  });
  return tidy(entries);
}

export function noteMenu(): NoteMenuEntry[] {
  return shapeMenu(NOTE_MENU, (id) => {
    const c = COMMANDS.find((c) => c.id === id);
    return c && offered(c) && c.when(ctx) && (c.group !== "View" || !!ctx.note?.narrow) ? c : null;
  });
}

/** The ⋯ menu as items for `<Menu>`, read when it opens. */
export function noteMenuItems(): MenuItem[] {
  const item = (e: NoteMenuEntry): MenuItem => {
    if ("separator" in e) return MENU_SEPARATOR;
    if ("group" in e) return { label: e.group, icon: e.icon, submenu: e.items.map(item) };
    const c = e.command;
    return { label: c.title, icon: c.icon, danger: c.danger, href: c.href?.(ctx), onSelect: c.href ? undefined : () => c.run(ctx) };
  };
  return noteMenu().map(item);
}

/** The commands that apply right now, optionally only those for one place. */
export function available(where?: "slash" | "noteMenu"): Command[] {
  return COMMANDS.filter((c) => offered(c) && (where ? c[where] : true) && c.when(ctx));
}

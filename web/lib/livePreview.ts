// Live Preview for CodeMirror: markdown renders in place as you type. Syntax
// (#, **, [[ ]], link URLs, > , - [ ]) is hidden everywhere except on the lines the cursor or
// selection touches, so editing a line shows its source and leaving it shows the result.
// Inline replacements stay within one line (a ViewPlugin). Frontmatter and tables span lines, so
// they are block widgets, which CodeMirror only accepts from a StateField.

import { syntaxTree } from "@codemirror/language";
import { type EditorState, type Range, StateEffect, StateField, type Transaction } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from "@codemirror/view";
import { STATUS_ALL, statusColour, TOC_RE, tocHtml, WEB_LINE } from "../../src/blocks";
import { kindsInLine } from "../../src/inlineKinds";
import { findWikiLinks, headings, isAttachmentPath, titleFromPath } from "../../src/markdown";
import type { NoteSummary } from "./api";
import { resolveLocal } from "./links";
import { readProps } from "./frontmatter";
import { frontmatterYaml, PropertiesWidget } from "./propertiesWidget";
import { inlineQuery } from "../../src/dataview";
import { fillDataview } from "./dataview";
import { fillDataviewJs } from "./dataviewjs";
import { iconElement } from "../ui/Icon";
import { drawDiagrams } from "./mermaid";
import { fileUrl, renderMarkdown } from "./render";
import { colourOf, hiloColour } from "./colours";
import { type EmbedCtx, fillCard, fillEmbed, fillWebCard } from "./embeds";
import { TableEditWidget } from "./tableWidget";
import { CODE_LANGUAGES } from "../../src/codeHighlight";
import { chooseDialog, toast, toastError } from "../ui/overlays";
import { openableHref, taskMarkerAt } from "./editing";
import { openLightbox } from "../ui/lightbox";

/** One table cell's markdown as HTML (the paragraph wrapper removed). */
function inlineHtml(md: string, cfg: LivePreviewConfig): string {
  if (!md.trim()) return "";
  return renderMarkdown(md, cfg.vaultId, cfg.notes(), notePath(cfg)).trim().replace(/^<p>([\s\S]*)<\/p>$/, "$1");
}
import { typeNamed } from "./types";

export interface LivePreviewConfig {
  vaultId: number;
  notes: () => NoteSummary[];
  /** A type's own note (F16): its definition is edited in the type editor above, so the
   *  frontmatter shows as one quiet line here instead of a second, rawer form. */
  typeNote?: () => boolean;
  /** The open note, so an embed of it (directly or through others) isn't shown again (F2). */
  noteId?: () => number | null;
  /** The open note's path, as loaded with the note: a note just made may not be in notes() yet. */
  notePath?: () => string | undefined;
}

/** The open note's path, so `./` and `../` file links resolve against its folder. */
function notePath(cfg: LivePreviewConfig): string | undefined {
  const known = cfg.notePath?.();
  if (known) return known;
  const id = cfg.noteId?.();
  return id == null ? undefined : cfg.notes().find((n) => n.id === id)?.path;
}

/** A `./` or `../` file link: it means nothing until the note's own folder is known. */
const RELATIVE = /^\.\.?\//;

/** `![[Note]]` on its own line (F2), or a card for a typed note's `[[link]]` on its own line. */
class NoteBlockWidget extends WidgetType {
  constructor(
    readonly kind: "embed" | "card",
    readonly target: string,
    /** Changes when the linked note does, so the widget redraws. */
    readonly version: string,
    readonly ctx: () => EmbedCtx,
  ) {
    super();
  }
  eq(o: NoteBlockWidget) {
    return o.kind === this.kind && o.target === this.target && o.version === this.version;
  }
  toDOM(view: EditorView) {
    const div = document.createElement("div");
    div.className = `cm-lp-block cm-lp-${this.kind} markdown`;
    if (this.kind === "embed") void fillEmbed(div, this.target, this.ctx());
    else {
      div.classList.add("link-card");
      void fillCard(div, this.target, this.ctx());
    }
    // A click outside its links shows the line's source, as tables and callouts do.
    div.addEventListener("mousedown", (e) => {
      if ((e.target as HTMLElement).closest("a")) return;
      e.preventDefault();
      const pos = view.posAtDOM(div);
      view.focus();
      view.dispatch({ selection: { anchor: Math.min(pos + 2, view.state.doc.length) } });
    });
    return div;
  }
  ignoreEvent() {
    return true;
  }
}

/** The markers around Floe's part of a note (F41): a quiet label for the start, a rule for the end. */
class FloeMark extends WidgetType {
  constructor(readonly start: boolean) {
    super();
  }
  eq(o: FloeMark) {
    return o.start === this.start;
  }
  toDOM() {
    const div = document.createElement("div");
    div.className = `cm-lp-block cm-floe-mark ${this.start ? "cm-floe-start" : "cm-floe-end"}`;
    if (this.start) div.textContent = "From Floe · Update from Floe replaces this part";
    return div;
  }
  ignoreEvent() {
    return false;
  }
}

class TypeDefLine extends WidgetType {
  constructor(readonly onEditYaml: (view: EditorView) => void) {
    super();
  }
  eq() {
    return true;
  }
  toDOM(view: EditorView) {
    const div = document.createElement("div");
    div.className = "cm-lp-block cm-type-def-line";
    div.append("Its properties, icon and colour are set in the form above. ");
    const b = div.appendChild(document.createElement("button"));
    b.type = "button";
    b.className = "props-yaml";
    b.textContent = "Edit YAML";
    b.onclick = () => this.onEditYaml(view);
    return div;
  }
  ignoreEvent() {
    return true;
  }
}

const IMAGE = /\.(png|jpe?g|gif|webp|svg|bmp|avif|heic)$/i;
const hide = Decoration.replace({});

class ImageWidget extends WidgetType {
  constructor(
    readonly src: string,
    readonly alt: string,
    readonly width?: string,
  ) {
    super();
  }
  eq(o: ImageWidget) {
    return o.src === this.src && o.width === this.width && o.alt === this.alt;
  }
  toDOM() {
    const img = document.createElement("img");
    img.className = "cm-lp-image";
    img.src = this.src;
    img.alt = this.alt;
    img.loading = "lazy";
    if (this.width) img.width = Number(this.width);
    // A click shows it on its own; clicking beside it puts the cursor on its line to edit.
    img.addEventListener("mousedown", (e) => e.preventDefault());
    img.addEventListener("click", () => openLightbox(this.src, this.alt));
    return img;
  }
  ignoreEvent(e: Event) {
    return e.type === "mousedown" || e.type === "click";
  }
}

const AUDIO = /\.(mp3|m4a|wav|ogg)$/i;
/** An audio file embedded (a recording, F47): a player, as in the reading view. Its own events
 *  stay with it, so playing and seeking don't move the cursor onto its line. */
class AudioWidget extends WidgetType {
  constructor(
    readonly src: string,
    readonly name: string,
  ) {
    super();
  }
  eq(o: AudioWidget) {
    return o.src === this.src;
  }
  toDOM() {
    const audio = document.createElement("audio");
    audio.className = "cm-lp-audio";
    audio.controls = true;
    audio.preload = "metadata";
    audio.src = this.src;
    audio.title = this.name;
    return audio;
  }
  ignoreEvent() {
    return true;
  }
}

class CheckboxWidget extends WidgetType {
  constructor(readonly checked: boolean) {
    super();
  }
  eq(o: CheckboxWidget) {
    return o.checked === this.checked;
  }
  toDOM() {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.className = "cm-lp-task";
    box.checked = this.checked;
    box.setAttribute("aria-label", "Done");
    // The tick is the text's: a click changes the note (the handler below), which redraws the box.
    // Left to itself the box would flip on its own, and show a tick the note doesn't have.
    box.addEventListener("click", (e) => e.preventDefault());
    return box;
  }
  ignoreEvent() {
    return false;
  }
}

class BulletWidget extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const s = document.createElement("span");
    s.className = "cm-lp-bullet";
    s.textContent = "•";
    return s;
  }
}

class RuleWidget extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const s = document.createElement("span");
    s.className = "cm-lp-hr";
    return s;
  }
}

/** Line numbers the selection touches: those show raw markdown. */
function activeLines(state: EditorState, focused: boolean): Set<number> {
  const lines = new Set<number>();
  if (!focused) return lines;
  for (const r of state.selection.ranges) {
    const a = state.doc.lineAt(r.from).number;
    const b = state.doc.lineAt(r.to).number;
    for (let n = a; n <= b; n++) lines.add(n);
  }
  return lines;
}

function build(view: EditorView, cfg: LivePreviewConfig, onOpenLink: (target: string, newNote: boolean) => void): DecorationSet {
  const { state } = view;
  const doc = state.doc;
  const active = activeLines(state, view.hasFocus);
  const isActive = (pos: number) => active.has(doc.lineAt(pos).number);
  const linkedFrom = notePath(cfg); // file links resolve against the note's folder
  const decos: Range<Decoration>[] = [];
  // Ranges the inline regex passes must leave alone: code, and anything already replaced.
  const claimed: [number, number][] = [];
  const free = (from: number, to: number) => !claimed.some(([a, b]) => from < b && to > a);
  const lineDeco = (pos: number, cls: string, attrs?: Record<string, string>) =>
    decos.push(Decoration.line({ class: cls, attributes: attrs }).range(doc.lineAt(pos).from));

  for (const { from, to } of view.visibleRanges) {
    // Wikilinks first: lezer reads the inner "[x]" of "[[x]]" as a shortcut link.
    const wikis: { from: number; to: number; l: ReturnType<typeof findWikiLinks>[number] }[] = [];
    for (let pos = doc.lineAt(from).from; pos <= to; ) {
      const line = doc.lineAt(pos);
      for (const l of findWikiLinks(line.text)) wikis.push({ from: line.from + l.from, to: line.from + l.to, l });
      pos = line.to + 1;
    }
    const inWiki = (a: number, b: number) => wikis.some((w) => a < w.to && b > w.from);

    syntaxTree(state).iterate({
      from,
      to,
      enter: (node) => {
        const name = node.name;
        const n = node.node;

        if (name === "FencedCode" || name === "CodeBlock") {
          claimed.push([node.from, node.to]);
          for (let pos = node.from; pos <= node.to; ) {
            const line = doc.lineAt(pos);
            const fence = /^\s*(```|~~~)/.test(line.text) && name === "FencedCode";
            lineDeco(pos, fence ? "cm-lp-codeblock cm-lp-fence" : "cm-lp-codeblock");
            pos = line.to + 1;
          }
          if (name === "FencedCode") {
            const open = doc.lineAt(node.from);
            const info = (FENCE.exec(open.text)?.[3] ?? "").toLowerCase();
            if (!NOT_CODE.has(info)) decos.push(Decoration.widget({ widget: new CodeBarWidget(open.from, info), side: 1 }).range(open.to));
          }
          return false;
        }
        if (name === "InlineCode") {
          claimed.push([node.from, node.to]);
          // `= expression`: its result, until the cursor is on the line.
          const expr = isActive(node.from) ? null : inlineQuery(doc.sliceString(node.from, node.to).replace(/^`+|`+$/g, ""));
          if (expr !== null) {
            decos.push(Decoration.replace({ widget: new DataviewWidget(expr, true, cfg, onOpenLink) }).range(node.from, node.to));
            return false;
          }
          decos.push(Decoration.mark({ class: "cm-lp-code" }).range(node.from, node.to));
          if (!isActive(node.from)) {
            for (let c = n.firstChild; c; c = c.nextSibling) if (c.name === "CodeMark") decos.push(hide.range(c.from, c.to));
          }
          return false;
        }
        if (name === "FrontMatter" || name === "Frontmatter") return false;

        const heading = /^ATXHeading(\d)$/.exec(name);
        if (heading) {
          lineDeco(node.from, `cm-lp-h cm-lp-h${heading[1]}`);
          return;
        }
        if (name === "HeaderMark") {
          if (n.parent?.name.startsWith("ATXHeading") && !isActive(node.from)) {
            const end = doc.sliceString(node.to, node.to + 1) === " " ? node.to + 1 : node.to;
            decos.push(hide.range(node.from, end));
          }
          return;
        }
        if (name === "EmphasisMark" || name === "StrikethroughMark") {
          if (!isActive(node.from)) decos.push(hide.range(node.from, node.to));
          return;
        }

        if (name === "Link" || name === "Image") {
          if (inWiki(node.from, node.to)) return false;
          const url = n.getChild("URL");
          if (!url) return; // shortcut "[x]": not a link, leave as text
          const href = doc.sliceString(url.from, url.to);
          const marks = n.getChildren("LinkMark");
          if (name === "Image") {
            if (isActive(node.from)) return false;
            // Left as text until the note's path is known; asked without it, it would 404.
            if (!linkedFrom && RELATIVE.test(href)) return false;
            const alt = marks.length >= 2 ? doc.sliceString(marks[0]!.to, marks[1]!.from) : "";
            const src = /^([a-z]+:|\/\/)/i.test(href) ? href : fileUrl(cfg.vaultId, safeDecode(href), linkedFrom);
            decos.push(Decoration.replace({ widget: new ImageWidget(src, alt) }).range(node.from, node.to));
            claimed.push([node.from, node.to]);
            return false;
          }
          if (isActive(node.from) || marks.length < 2) return;
          const textFrom = marks[0]!.to;
          const textTo = marks[1]!.from;
          decos.push(hide.range(node.from, textFrom));
          decos.push(hide.range(textTo, node.to));
          // An address with a scheme goes out only if it's one a click may open (web/lib/editing.ts);
          // `javascript:` and the like stay as words that do nothing.
          const external = /^[a-z][a-z0-9+.-]*:/i.test(href);
          const out = external ? openableHref(href) : null;
          const attrs: Record<string, string> = external ? (out ? { "data-href": out } : {}) : { "data-target": safeDecode(href) };
          if (textTo > textFrom) decos.push(Decoration.mark({ class: "cm-lp-link", attributes: attrs }).range(textFrom, textTo));
          claimed.push([node.from, node.to]);
          return;
        }
        if (name === "URL" && n.parent?.name !== "Link" && n.parent?.name !== "Image" && n.parent?.name !== "Autolink") {
          const href = doc.sliceString(node.from, node.to);
          if (/^https?:/i.test(href)) decos.push(Decoration.mark({ class: "cm-lp-link", attributes: { "data-href": href } }).range(node.from, node.to));
          return;
        }

        if (name === "Blockquote") {
          const first = doc.lineAt(node.from);
          const callout = /^\s*>\s*\[!([\w-]+)\][+-]?\s*(.*)$/.exec(first.text);
          for (let pos = node.from; pos <= node.to; ) {
            const line = doc.lineAt(pos);
            const cls = callout ? `cm-lp-quote cm-lp-callout${line.from === first.from ? " cm-lp-callout-title" : ""}` : "cm-lp-quote";
            lineDeco(pos, cls, callout ? { "data-callout": callout[1]!.toLowerCase() } : undefined);
            pos = line.to + 1;
          }
          if (callout && !isActive(first.from)) {
            const m = /\[![\w-]+\][+-]?\s*/.exec(first.text)!;
            const start = first.from + m.index;
            // "[!tip]" alone becomes the title "Tip", as in reading view.
            if (!callout[2]) {
              const t = callout[1]!;
              decos.push(Decoration.replace({ widget: new TextWidget(t[0]!.toUpperCase() + t.slice(1)) }).range(start, start + m[0].length));
            } else decos.push(hide.range(start, start + m[0].length));
            claimed.push([start, start + m[0].length]);
          }
          return;
        }
        if (name === "QuoteMark") {
          if (!isActive(node.from)) {
            const end = doc.sliceString(node.to, node.to + 1) === " " ? node.to + 1 : node.to;
            decos.push(hide.range(node.from, end));
          }
          return;
        }

        if (name === "ListMark") {
          const item = n.parent;
          const task = item?.getChild("Task")?.getChild("TaskMarker");
          if (task) {
            const checked = /x/i.test(doc.sliceString(task.from, task.to));
            if (checked) lineDeco(node.from, "cm-lp-done");
            if (!isActive(node.from)) {
              const end = doc.sliceString(task.to, task.to + 1) === " " ? task.to + 1 : task.to;
              decos.push(Decoration.replace({ widget: new CheckboxWidget(checked) }).range(node.from, end));
              claimed.push([node.from, end]);
            }
            return;
          }
          if (/^[-*+]$/.test(doc.sliceString(node.from, node.to)) && !isActive(node.from)) {
            decos.push(Decoration.replace({ widget: new BulletWidget() }).range(node.from, node.to));
          }
          return;
        }
        if (name === "TaskMarker") return;

        if (name === "HorizontalRule") {
          if (!isActive(node.from)) decos.push(Decoration.replace({ widget: new RuleWidget() }).range(node.from, node.to));
          return;
        }
      },
    });

    for (const w of wikis) {
      if (!free(w.from, w.to)) continue;
      claimed.push([w.from, w.to]);
      const { l } = w;
      if (isActive(w.from)) continue;
      const path = l.target.split("#")[0]!;
      if (l.embed && isAttachmentPath(path) && IMAGE.test(path)) {
        if (!linkedFrom && RELATIVE.test(path)) continue; // as above: wait for the note's path
        const size = /^(\d+)(?:x\d+)?$/.exec(l.alias ?? "");
        decos.push(Decoration.replace({ widget: new ImageWidget(fileUrl(cfg.vaultId, path, linkedFrom), path, size?.[1]) }).range(w.from, w.to));
        continue;
      }
      if (l.embed && isAttachmentPath(path) && AUDIO.test(path)) {
        if (!linkedFrom && RELATIVE.test(path)) continue;
        decos.push(Decoration.replace({ widget: new AudioWidget(fileUrl(cfg.vaultId, path, linkedFrom), path.split("/").pop()!) }).range(w.from, w.to));
        continue;
      }
      const raw = doc.sliceString(w.from, w.to);
      const open = raw.startsWith("!") ? 3 : 2;
      const pipe = raw.indexOf("|");
      const labelFrom = w.from + (pipe >= 0 ? pipe + 1 : open);
      const labelTo = w.to - 2;
      if (labelTo <= labelFrom) continue;
      const resolved = isAttachmentPath(path) || !!resolveLocal(cfg.notes(), l.target);
      decos.push(hide.range(w.from, labelFrom));
      decos.push(Decoration.mark({ class: `cm-lp-link cm-lp-wikilink${resolved ? "" : " cm-lp-unresolved"}`, attributes: { "data-target": l.target } }).range(labelFrom, labelTo));
      decos.push(hide.range(labelTo, w.to));
    }

    // (supports:: [[Survey]]): the kind said on a link (F44 step 2). Off the line being edited,
    // the brackets and colons go and the kind shows as a label before its links.
    for (let pos = doc.lineAt(from).from; pos <= to; ) {
      const line = doc.lineAt(pos);
      if (line.text.includes("::") && !isActive(line.from)) {
        for (const k of kindsInLine(line.text)) {
          const at = (n: number) => line.from + n;
          if (!free(at(k.keyFrom), at(k.keyTo)) || !line.text.slice(k.keyTo).startsWith("::")) continue;
          if (k.open) decos.push(hide.range(at(k.from), at(k.keyFrom)));
          decos.push(Decoration.mark({ class: "cm-lp-kind", attributes: { title: "How this note relates to the link" } }).range(at(k.keyFrom), at(k.keyTo)));
          decos.push(hide.range(at(k.keyTo), at(k.linksFrom)));
          if (k.open) decos.push(hide.range(at(k.linksTo), at(k.to)));
        }
      }
      pos = line.to + 1;
    }

    // ==highlight==, and Hilo's =={red}coloured highlight== (F10)
    for (let pos = doc.lineAt(from).from; pos <= to; ) {
      const line = doc.lineAt(pos);
      for (const m of line.text.matchAll(/==(?=\S)([^=\n]+?)==/g)) {
        const a = line.from + m.index!;
        const b = a + m[0].length;
        if (!free(a, b)) continue;
        const hilo = hiloColour(m[1]!);
        const open = hilo ? 2 + m[1]!.length - hilo.text.length : 2;
        decos.push(Decoration.mark({ class: hilo ? `cm-lp-highlight cm-lp-colour hl-${hilo.name}` : "cm-lp-highlight" }).range(a, b));
        if (!active.has(line.number)) {
          decos.push(hide.range(a, a + open));
          decos.push(hide.range(b - 2, b));
        }
      }
      // :status[Done]{.green}: a coloured label (F28); the syntax shows on the cursor's line.
      for (const m of line.text.matchAll(STATUS_ALL)) {
        const a = line.from + m.index!;
        const b = a + m[0].length;
        if (!free(a, b)) continue;
        claimed.push([a, b]);
        const labelFrom = a + ":status[".length;
        const labelTo = labelFrom + m[1]!.length;
        decos.push(Decoration.mark({ class: `status status-${statusColour(m[2])}` }).range(labelFrom, labelTo));
        if (!active.has(line.number)) {
          decos.push(hide.range(a, labelFrom));
          decos.push(hide.range(labelTo, b));
        }
      }
      // Colour tags: <mark style="background: …">, <span style="color: …">, <font color="…">
      for (const m of line.text.matchAll(/<(mark|span|font)\b([^>]*)>([^<]*)<\/\1>/gi)) {
        const a = line.from + m.index!;
        const b = a + m[0].length;
        if (!free(a, b) || !m[3]) continue;
        const attr = (name: string) => new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(m[2]!)?.slice(1).find((x) => x !== undefined) ?? null;
        const { classes, style } = colourOf(m[1]!, { style: attr("style"), color: attr("color"), class: attr("class") });
        if (!classes.length && !style) continue;
        const openEnd = a + m[0].indexOf(">") + 1;
        const closeStart = b - m[1]!.length - 3;
        claimed.push([a, b]);
        decos.push(Decoration.mark({ class: ["cm-lp-colour", ...classes].join(" "), attributes: style ? { style } : undefined }).range(openEnd, closeStart));
        if (!active.has(line.number)) {
          decos.push(hide.range(a, openEnd));
          decos.push(hide.range(closeStart, b));
        }
      }
      pos = line.to + 1;
    }
  }
  return Decoration.set(decos, true);
}


// ── Block widgets: frontmatter → properties table, GFM tables → rendered tables ───────────────

const setFocus = StateEffect.define<boolean>();

/** Dispatch when the vault's note list changes, so [[links]] re-resolve (and lose "unresolved"). */
export const refreshLivePreview = StateEffect.define<null>();

/** A folding callout (`> [!note]-`, F28's Expand) opened or closed by its chevron: where it
 *  starts. Folding is a view of the note, so it never changes the text. */
const flipFold = StateEffect.define<number>();
const flippedFolds = StateField.define<readonly number[]>({
  create: () => [],
  update(v, tr) {
    let next = tr.docChanged ? v.map((p) => tr.changes.mapPos(p)) : v;
    for (const e of tr.effects) if (e.is(flipFold)) next = next.includes(e.value) ? next.filter((p) => p !== e.value) : [...next, e.value];
    return next;
  },
});

/** A code block's bar, at the end of its opening fence: its language (a picker when editable)
 *  and Copy. Fences ending the block, and diagrams and queries, have none. */
const FENCE = /^(\s*)(`{3,}|~{3,})\s*(\S*)(.*)$/;
const NOT_CODE = new Set(["mermaid", "dataview", "dataviewjs"]);
class CodeBarWidget extends WidgetType {
  constructor(
    readonly at: number,
    readonly info: string,
  ) {
    super();
  }
  eq(o: CodeBarWidget) {
    return o.at === this.at && o.info === this.info;
  }
  toDOM(view: EditorView) {
    const bar = document.createElement("span");
    bar.className = "cm-lp-codebar";
    const button = (label: string, cls: string, run: () => unknown) => {
      const b = bar.appendChild(document.createElement("button"));
      b.type = "button";
      b.className = cls;
      b.textContent = label;
      b.addEventListener("mousedown", (e) => e.preventDefault());
      b.addEventListener("click", (e) => {
        e.preventDefault();
        void Promise.resolve().then(run).catch(toastError);
      });
      return b;
    };
    const known = CODE_LANGUAGES.find((l) => l.name === this.info || l.aliases.includes(this.info));
    const lang = button(known?.label ?? (this.info || "Plain text"), "cm-lp-codelang", () => this.pickLanguage(view));
    lang.title = "Language";
    button("Copy", "cm-lp-codecopy", async () => {
      await navigator.clipboard.writeText(codeAt(view.state, this.at));
      toast("Code copied");
    }).setAttribute("aria-label", "Copy code");
    return bar;
  }
  async pickLanguage(view: EditorView) {
    if (view.state.readOnly) return;
    const name = await chooseDialog({
      title: "Language",
      placeholder: "Find a language…",
      options: [{ value: "", label: "Plain text" }, ...CODE_LANGUAGES.map((l) => ({ value: l.name, label: l.label, hint: l.name }))],
    });
    if (name === null) return;
    const line = view.state.doc.lineAt(this.at);
    const m = FENCE.exec(line.text);
    if (!m) return;
    const text = `${m[1]}${m[2]}${name}${name && m[4] && !m[4].startsWith(" ") ? " " : ""}${m[4]}`;
    view.dispatch({ changes: { from: line.from, to: line.to, insert: text }, userEvent: "input" });
  }
  ignoreEvent() {
    return true;
  }
}
/** The code inside the block whose opening fence is on `at`'s line. */
function codeAt(state: EditorState, at: number): string {
  const doc = state.doc;
  const first = doc.lineAt(at);
  const fence = FENCE.exec(first.text)?.[2] ?? "```";
  const out: string[] = [];
  for (let n = first.number + 1; n <= doc.lines; n++) {
    const t = doc.line(n).text;
    if (t.trim().startsWith(fence[0]!.repeat(3)) && /^\s*(`{3,}|~{3,})\s*$/.test(t)) break;
    out.push(t);
  }
  return out.join("\n");
}

class FoldWidget extends WidgetType {
  constructor(
    readonly at: number,
    readonly open: boolean,
  ) {
    super();
  }
  eq(o: FoldWidget) {
    return o.at === this.at && o.open === this.open;
  }
  toDOM(view: EditorView) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `cm-lp-fold${this.open ? " open" : ""}`;
    b.textContent = "›";
    b.setAttribute("aria-label", this.open ? "Close" : "Open");
    b.setAttribute("aria-expanded", String(this.open));
    b.addEventListener("mousedown", (e) => {
      e.preventDefault();
      view.dispatch({ effects: flipFold.of(this.at) });
    });
    return b;
  }
  ignoreEvent() {
    return true;
  }
}
/** A web address on its own line, as a card; the link opens the page, a click elsewhere shows
 *  the address to edit. Until the page is read (or if it can't be), the plain link. */
class WebCardWidget extends WidgetType {
  constructor(
    readonly url: string,
    readonly vaultId: number,
  ) {
    super();
  }
  eq(o: WebCardWidget) {
    return o.url === this.url;
  }
  toDOM(view: EditorView) {
    const div = document.createElement("div");
    div.className = "cm-lp-block cm-lp-webcard web-card markdown";
    const a = document.createElement("a");
    a.href = this.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = this.url;
    const p = document.createElement("p");
    p.append(a);
    div.append(p);
    void fillWebCard(div, this.url, this.vaultId).then(() => view.requestMeasure());
    div.addEventListener("mousedown", (e) => {
      if ((e.target as HTMLElement).closest("a")) return;
      e.preventDefault();
      view.focus();
      view.dispatch({ selection: { anchor: view.posAtDOM(div) } });
    });
    return div;
  }
  ignoreEvent() {
    return true;
  }
}

/** [TOC]: the note's headings; a click on one moves there, elsewhere shows the line. */
class TocWidget extends WidgetType {
  readonly key: string;
  constructor(readonly hs: ReturnType<typeof headings>) {
    super();
    this.key = JSON.stringify(hs);
  }
  eq(o: TocWidget) {
    return o.key === this.key;
  }
  toDOM(view: EditorView) {
    const div = document.createElement("div");
    div.className = "cm-lp-block cm-lp-toc markdown";
    const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    div.innerHTML = tocHtml(this.hs, () => "#", esc);
    div.addEventListener("mousedown", (e) => {
      e.preventDefault();
      const a = (e.target as HTMLElement).closest<HTMLElement>("a.toc-link");
      const h = a ? this.hs[Number(a.dataset.heading)] : undefined;
      const at = h ? view.state.doc.line(Math.min(h.line + 1, view.state.doc.lines)).from : view.posAtDOM(div);
      view.focus();
      view.dispatch({ selection: { anchor: at }, scrollIntoView: true });
    });
    return div;
  }
  ignoreEvent() {
    return true;
  }
}

const refreshed = (u: { transactions: readonly { effects: readonly StateEffect<unknown>[] }[] }) =>
  u.transactions.some((tr) => tr.effects.some((e) => e.is(refreshLivePreview)));

/** Rendered HTML for a multi-line block; a click inside reveals its source (or follows a link). */
class BlockWidget extends WidgetType {
  constructor(
    readonly source: string,
    readonly html: string,
    readonly kind: "properties" | "table",
    readonly onOpenLink: (target: string, newNote: boolean) => void,
  ) {
    super();
  }
  eq(o: BlockWidget) {
    return o.html === this.html;
  }
  toDOM(view: EditorView) {
    const div = document.createElement("div");
    div.className = `cm-lp-block cm-lp-${this.kind} markdown`;
    div.innerHTML = this.html; // sanitised by renderMarkdown (DOMPurify)
    div.addEventListener("click", (e) => {
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a.internal-link");
      if (a) {
        e.preventDefault();
        if (a.dataset.target) this.onOpenLink(a.dataset.target, false);
      }
    });
    div.addEventListener("mousedown", (e) => {
      if ((e.target as HTMLElement).closest("a")) return; // external links open natively
      e.preventDefault();
      const pos = view.posAtDOM(div);
      view.focus();
      view.dispatch({ selection: { anchor: Math.min(pos + (this.kind === "properties" ? 4 : 0), view.state.doc.length) } });
    });
    return div;
  }
  ignoreEvent() {
    return true;
  }
}

/** A ```mermaid block, drawn; a click on it (outside a linked node) shows its source. */
class DiagramWidget extends WidgetType {
  constructor(
    readonly html: string,
    readonly onOpenLink: (target: string, newNote: boolean) => void,
  ) {
    super();
  }
  eq(o: DiagramWidget) {
    return o.html === this.html;
  }
  toDOM(view: EditorView) {
    const div = document.createElement("div");
    div.className = "cm-lp-block cm-lp-diagram markdown";
    div.innerHTML = this.html; // sanitised by renderMarkdown (DOMPurify)
    div.addEventListener("cp-diagram", () => view.requestMeasure());
    drawDiagrams(div, (t) => this.onOpenLink(t, false));
    div.addEventListener("mousedown", (e) => {
      e.preventDefault();
      const pos = view.posAtDOM(div);
      view.focus();
      view.dispatch({ selection: { anchor: Math.min(view.state.doc.lineAt(pos).to, view.state.doc.length) } });
    });
    return div;
  }
  ignoreEvent() {
    return true;
  }
}

/** A ```dataview block's results, or an inline `= expression`'s; a click outside a link or a
 *  checkbox shows the source. */
class DataviewWidget extends WidgetType {
  constructor(
    readonly source: string,
    readonly inline: boolean,
    readonly cfg: LivePreviewConfig,
    readonly onOpenLink: (target: string, newNote: boolean) => void,
  ) {
    super();
  }
  eq(o: DataviewWidget) {
    return o.source === this.source && o.inline === this.inline;
  }
  toDOM(view: EditorView) {
    const el = document.createElement(this.inline ? "span" : "div");
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    if (this.inline) {
      el.className = "dataview-inline cm-lp-dataview-inline";
      el.dataset.dvExpr = this.source;
      el.innerHTML = `<code>${esc(this.source)}</code>`;
    } else {
      el.className = "cm-lp-block cm-lp-dataview markdown";
      el.innerHTML = `<div class="dataview-block"><pre><code>${esc(this.source)}</code></pre></div>`;
    }
    el.addEventListener("cp-dataview", () => view.requestMeasure());
    const ctx = { vaultId: this.cfg.vaultId, noteId: this.cfg.noteId?.() ?? null, notes: this.cfg.notes, onOpen: (t: string) => this.onOpenLink(t, false), canTick: () => !view.state.readOnly };
    fillDataview(this.inline ? wrap(el) : el, ctx);
    el.addEventListener("mousedown", (e) => {
      const t = e.target as HTMLElement;
      if (t.closest("a, input, button")) return;
      e.preventDefault();
      const pos = view.posAtDOM(el);
      view.focus();
      view.dispatch({ selection: { anchor: Math.min(this.inline ? pos + 1 : view.state.doc.lineAt(pos).to, view.state.doc.length) } });
    });
    return el;
  }
  ignoreEvent() {
    return true;
  }
}

/** A ```dataviewjs block, running in its sandboxed frame; "Edit code" shows its source. */
class DataviewJsWidget extends WidgetType {
  constructor(
    readonly code: string,
    readonly cfg: LivePreviewConfig,
    readonly onOpenLink: (target: string, newNote: boolean) => void,
  ) {
    super();
  }
  eq(o: DataviewJsWidget) {
    return o.code === this.code;
  }
  toDOM(view: EditorView) {
    const el = document.createElement("div");
    el.className = "cm-lp-block cm-lp-dataviewjs markdown";
    const box = document.createElement("div");
    box.className = "dataviewjs-block";
    const pre = document.createElement("pre");
    pre.append(Object.assign(document.createElement("code"), { textContent: this.code }));
    box.append(pre);
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "cm-lp-dvjs-edit";
    edit.title = "Edit code";
    edit.setAttribute("aria-label", "Edit code");
    const icon = iconElement("code", 14);
    if (icon) edit.append(icon);
    edit.addEventListener("mousedown", (e) => {
      e.preventDefault();
      const pos = view.posAtDOM(el);
      view.focus();
      view.dispatch({ selection: { anchor: Math.min(view.state.doc.lineAt(pos).to, view.state.doc.length) } });
    });
    el.append(edit, box);
    el.addEventListener("cp-dataview", () => view.requestMeasure());
    // The frame needs to be in the page to start; CodeMirror adds this element right after.
    queueMicrotask(() => fillDataviewJs(el, { vaultId: this.cfg.vaultId, noteId: this.cfg.noteId?.() ?? null, notes: this.cfg.notes, onOpen: (t) => this.onOpenLink(t, false), canTick: () => !view.state.readOnly }));
    return el;
  }
  ignoreEvent() {
    return true;
  }
}

/** fillDataview looks for placeholders under a root; an inline one is its own root. */
function wrap(el: HTMLElement): ParentNode {
  return { querySelectorAll: (sel: string) => (el.matches(sel) ? [el] : []) } as unknown as ParentNode;
}

/** "Edit YAML": put the cursor on the first property line, which reveals the frontmatter. */
function editYaml(view: EditorView) {
  // The cursor first, then focus: the keyboard that comes up is then the one for properties
  // (no capitals or corrections; Editor.tsx's writing aids go by where the cursor is).
  view.dispatch({ selection: { anchor: Math.min(view.state.doc.line(Math.min(2, view.state.doc.lines)).from, view.state.doc.length) }, scrollIntoView: true });
  view.focus();
}

/** The last few answers of a function of one string, kept: the block pass below runs at every
 *  keystroke, and a note's properties, diagrams and tables are the same text nearly every time. */
function remembered<V>(make: (src: string) => V, keep = 24): (src: string) => V {
  const seen = new Map<string, V>();
  return (src) => {
    if (seen.has(src)) return seen.get(src)!;
    const v = make(src);
    seen.set(src, v);
    if (seen.size > keep) seen.delete(seen.keys().next().value!);
    return v;
  };
}
const yamlOf = remembered((src) => {
  const yaml = frontmatterYaml(src);
  return { yaml, props: yaml === null ? null : readProps(yaml) };
});
const diagramHtml = remembered((src) => renderMarkdown(src, 0, []));

/** A block that shows its source while the selection touches it: where it is, and whether the
 *  selection touched it when the blocks were last drawn. */
type Touchable = { from: number; to: number; was: boolean };
type Blocks = { deco: DecorationSet; touchable: Touchable[] };
const touches = (state: EditorState, focused: boolean, from: number, to: number) => focused && state.selection.ranges.some((r) => r.from <= to && r.to >= from);

function blockDecorations(state: EditorState, cfg: BlockConfig, focused: boolean): Blocks {
  const decos: Range<Decoration>[] = [];
  const touchable: Touchable[] = [];
  const touched = (from: number, to: number) => {
    const was = touches(state, focused, from, to);
    touchable.push({ from, to, was });
    return was;
  };
  syntaxTree(state).iterate({
    enter: (node) => {
      if (node.name === "Frontmatter") {
        if (touched(node.from, node.to)) return false;
        const src = state.doc.sliceString(node.from, node.to);
        const { yaml, props } = yamlOf(src + "\n");
        if (yaml !== null && cfg.typeNote?.()) {
          decos.push(Decoration.replace({ widget: new TypeDefLine(editYaml), block: true }).range(node.from, node.to));
        } else if (yaml !== null && (props ?? []).length > 0 && props!.every((p) => p.key === "id")) {
          // Only its AI-XF id (F9): nothing to show. Source mode and Edit YAML still reach it.
          decos.push(Decoration.replace({ block: true }).range(node.from, node.to));
        } else if (yaml !== null && props) {
          decos.push(Decoration.replace({ widget: new PropertiesWidget(yaml, state.readOnly, editYaml, (path) => fileUrl(cfg.vaultId, path, notePath(cfg))), block: true }).range(node.from, node.to));
        } else {
          // YAML that doesn't parse to a map: show what renders, click to fix it as text.
          const html = renderMarkdown(src + "\n", cfg.vaultId, cfg.notes(), notePath(cfg));
          if (html.includes("<table")) decos.push(Decoration.replace({ widget: new BlockWidget(src, html, "properties", cfg.onOpenLink), block: true }).range(node.from, node.to));
        }
        return false;
      }
      if (node.name === "Table") {
        const from = state.doc.lineAt(node.from).from;
        const to = state.doc.lineAt(node.to).to;
        if (touched(from, to)) return false;
        const src = state.doc.sliceString(from, to);
        // Editable cell by cell (F8); a read-only note shows the rendered table.
        const widget = state.readOnly
          ? new BlockWidget(src, renderMarkdown(src, cfg.vaultId, cfg.notes(), notePath(cfg)), "table", cfg.onOpenLink)
          : new TableEditWidget(src, (md) => inlineHtml(md, cfg), (t) => cfg.onOpenLink(t, false));
        decos.push(Decoration.replace({ widget, block: true }).range(from, to));
        return false;
      }
      // A folding callout: a chevron, and closed, only its title line shows (F28's Expand).
      if (node.name === "Blockquote") {
        const first = state.doc.lineAt(node.from);
        const m = /^\s*>\s*\[![\w-]+\]([+-])/.exec(first.text);
        if (!m) return;
        const last = state.doc.lineAt(node.to);
        const open = (m[1] === "+") !== (state.field(flippedFolds, false) ?? []).includes(first.from);
        decos.push(Decoration.widget({ widget: new FoldWidget(first.from, open), side: -1 }).range(first.from));
        if (open || last.from === first.from || touched(first.to + 1, last.to)) return;
        decos.push(Decoration.replace({}).range(first.to, last.to));
        return false;
      }
      // The note's first heading when it is just the title the header already shows: hidden, with
      // the blank line after it, so the title isn't said twice. Always, not only away from the
      // cursor: showing it on focus moved every line under a click. Source mode shows it, and it
      // comes back if it stops matching the name.
      if (node.name === "ATXHeading1") {
        const line = state.doc.lineAt(node.from);
        const path = notePath(cfg);
        const before = state.doc.sliceString(0, line.from).replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "");
        if (path && !before.trim() && line.text.replace(/^#\s+/, "").trim() === titleFromPath(path)) {
          const next = line.number < state.doc.lines ? state.doc.line(line.number + 1) : null;
          const to = next && !next.text.trim() ? next.to : line.to;
          decos.push(Decoration.replace({ block: true }).range(line.from, to));
        }
        return false;
      }
      // A line that is only ![[Note]] shows the note; only [[Typed note]], its card (F2).
      if (node.name === "Paragraph") {
        const line = state.doc.lineAt(node.from);
        if (line.to < node.to) return false;
        // A web address alone: a card with the page's title and picture (F28).
        const web = WEB_LINE.exec(line.text);
        if (web) {
          if (!touched(line.from, line.to)) decos.push(Decoration.replace({ widget: new WebCardWidget(web[1]!, cfg.vaultId), block: true }).range(line.from, line.to));
          return false;
        }
        // [TOC] alone: the note's headings, each a jump (F28).
        if (TOC_RE.test(line.text)) {
          if (!touched(line.from, line.to)) decos.push(Decoration.replace({ widget: new TocWidget(headings(state.doc.toString())), block: true }).range(line.from, line.to));
          return false;
        }
        const m = /^\s*(!?)\[\[([^\[\]|\n]+?)(?:\|[^\]\n]*)?\]\]\s*$/.exec(line.text);
        if (!m || touched(line.from, line.to)) return false;
        const embed = m[1] === "!";
        const target = m[2]!.trim();
        if (embed && isAttachmentPath(target.split("#")[0]!)) return false;
        const hit = resolveLocal(cfg.notes(), target.split("#")[0]!);
        if (!embed && !(hit && typeNamed(hit.type)?.cards)) return false;
        const ctx = (): EmbedCtx => ({ vaultId: cfg.vaultId, notes: cfg.notes(), ancestors: [cfg.noteId?.() ?? -1], onOpen: (t) => cfg.onOpenLink(t, false) });
        decos.push(Decoration.replace({ widget: new NoteBlockWidget(embed ? "embed" : "card", target, `${hit?.id}:${hit?.updated_at}:${hit?.type}`, ctx), block: true }).range(line.from, line.to));
        return false;
      }
      if (node.name === "CommentBlock") {
        const src = state.doc.sliceString(node.from, node.to).trim();
        const start = src === "<!-- floe -->";
        if (!start && !/^<!-- \/floe(?: [0-9a-z]+)? -->$/.test(src)) return false;
        const from = state.doc.lineAt(node.from).from;
        const to = state.doc.lineAt(node.to).to;
        if (!touched(from, to)) decos.push(Decoration.replace({ widget: new FloeMark(start), block: true }).range(from, to));
        return false;
      }
      if (node.name === "FencedCode") {
        const info = node.node.getChild("CodeInfo");
        const lang = info ? state.doc.sliceString(info.from, info.to).trim().toLowerCase() : "";
        if (lang !== "mermaid" && lang !== "dataview" && lang !== "dataviewjs") return false;
        const from = state.doc.lineAt(node.from).from;
        const to = state.doc.lineAt(node.to).to;
        if (touched(from, to)) return false;
        const src = state.doc.sliceString(from, to);
        if (lang === "mermaid") decos.push(Decoration.replace({ widget: new DiagramWidget(diagramHtml(src), cfg.onOpenLink), block: true }).range(from, to));
        else if (lang === "dataviewjs") {
          const body = state.doc.sliceString(state.doc.lineAt(node.from).to + 1, node.to).replace(/\n?\s*(```|~~~)\s*$/, "");
          decos.push(Decoration.replace({ widget: new DataviewJsWidget(body, cfg, cfg.onOpenLink), block: true }).range(from, to));
        } else {
          // The query is the text between the fences (an unclosed block runs to the end).
          const body = state.doc.sliceString(state.doc.lineAt(node.from).to + 1, node.to).replace(/\n?\s*(```|~~~)\s*$/, "");
          decos.push(Decoration.replace({ widget: new DataviewWidget(body, false, cfg, cfg.onOpenLink), block: true }).range(from, to));
        }
        return false;
      }
      // Tables and frontmatter are blocks; skip walking inline content.
      if (node.name === "Paragraph" || node.name === "FencedCode" || node.name === "CodeBlock" || node.name.startsWith("ATXHeading")) return false;
    },
  });
  return { deco: Decoration.set(decos, true), touchable };
}

// A line that is, starts or could become a block (blockDecorations above), or sits in one that
// spans lines: a heading, a quote or callout, a table row, a fence, a rule or the properties'
// fence, an HTML comment, a web address, [TOC], or a line that is one [[link]] or ![[embed]].
const BLOCKISH = /^\s*(#|>|\||`{3}|~{3}|-{3}|<|https?:|\[TOC\]|!?\[\[)|\|/i;

/** Is this change only typing within lines of prose, clear of every block? Then no block can
 *  have been made, unmade or altered by it. Anything else is drawn afresh. */
function plainTyping(tr: Transaction, v: Blocks): boolean {
  let plain = true;
  const blocks = v.touchable;
  tr.changes.iterChanges((fromA, toA, fromB, toB, inserted) => {
    if (!plain) return;
    // One line before and after: no line made or joined.
    if (inserted.lines > 1 || tr.startState.doc.lineAt(fromA).number !== tr.startState.doc.lineAt(toA).number) return void (plain = false);
    const before = tr.startState.doc.lineAt(fromA);
    const after = tr.state.doc.lineAt(fromB);
    if (BLOCKISH.test(before.text) || BLOCKISH.test(after.text) || !after.text.trim() || !before.text.trim()) return void (plain = false);
    // Not in a block that spans lines (the properties, a table, a fence, a callout), nor on the
    // line next to one (a table grows by the line under it; a paragraph joins a quote above it).
    const doc = tr.startState.doc;
    if (blocks.some((b) => before.number >= doc.lineAt(b.from).number - 1 && before.number <= doc.lineAt(Math.min(b.to, doc.length)).number + 1)) return void (plain = false);
    for (let n: SyntaxNode | null = syntaxTree(tr.startState).resolveInner(fromA, 1); n; n = n.parent) {
      if (/^(FencedCode|CodeBlock|Blockquote|Table|Frontmatter|HTMLBlock|CommentBlock|SetextHeading\d)$/.test(n.name)) return void (plain = false);
    }
    void toB;
  });
  return plain;
}

type BlockConfig = LivePreviewConfig & { onOpenLink: (target: string, newNote: boolean) => void };

function blockField(cfg: BlockConfig) {
  const focus = StateField.define<boolean>({
    create: () => false,
    update: (v, tr) => tr.effects.reduce((f, e) => (e.is(setFocus) ? e.value : f), v),
  });
  const blocks = StateField.define<Blocks>({
    create: (s) => blockDecorations(s, cfg, false),
    update(v, tr) {
      const focusChanged = tr.effects.some((e) => e.is(setFocus) || e.is(refreshLivePreview) || e.is(flipFold));
      const roChanged = tr.state.readOnly !== tr.startState.readOnly;
      // Typing inside an ordinary line of prose changes no block: the blocks there are move
      // along with the text instead of the whole note being walked again at every key.
      if (tr.docChanged && !focusChanged && !roChanged && plainTyping(tr, v)) {
        const moved = v.touchable.map((b) => ({ from: tr.changes.mapPos(b.from, 1), to: tr.changes.mapPos(b.to, -1), was: b.was }));
        const focused = tr.state.field(focus);
        if (moved.every((b) => touches(tr.state, focused, b.from, b.to) === b.was)) return { deco: v.deco.map(tr.changes), touchable: moved };
      }
      if (tr.docChanged || focusChanged || roChanged || syntaxTree(tr.startState) !== syntaxTree(tr.state)) {
        return blockDecorations(tr.state, cfg, tr.state.field(focus));
      }
      // The cursor moving redraws the blocks only when it goes into or out of one: a tap or an
      // arrow key elsewhere in the note used to walk the whole of it again.
      if (tr.selection) {
        const focused = tr.state.field(focus);
        if (v.touchable.some((b) => touches(tr.state, focused, b.from, b.to) !== b.was)) return blockDecorations(tr.state, cfg, focused);
      }
      return v;
    },
    provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
  });
  return [focus, flippedFolds, blocks, EditorView.focusChangeEffect.of((_s, focusing) => setFocus.of(focusing))];
}

class TextWidget extends WidgetType {
  constructor(readonly text: string) {
    super();
  }
  eq(o: TextWidget) {
    return o.text === this.text;
  }
  toDOM() {
    const s = document.createElement("span");
    s.textContent = this.text;
    return s;
  }
}

function safeDecode(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** The Live Preview extension for the editor: the inline ViewPlugin, the block StateField and their
 *  click handling (links, tasks). */
export function livePreview(cfg: LivePreviewConfig, onOpenLink: (target: string, newNote: boolean) => void) {
  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = build(view, cfg, onOpenLink);
      }
      update(u: ViewUpdate) {
        if (u.docChanged || u.selectionSet || u.viewportChanged || u.focusChanged || refreshed(u) || syntaxTree(u.startState) !== syntaxTree(u.state)) {
          this.decorations = build(u.view, cfg, onOpenLink);
        }
      }
    },
    { decorations: (v) => v.decorations },
  );

  const clicks = EditorView.domEventHandlers({
    mousedown(e, view) {
      const el = e.target as HTMLElement;
      if (el instanceof HTMLInputElement && el.classList.contains("cm-lp-task")) {
        // Flip "[ ]" ↔ "[x]" in the source; the widget re-renders from the new text.
        e.preventDefault();
        if (view.state.readOnly) return true;
        // The box is found in the text, not by where the line starts, so one inside a quote or a
        // callout (`> - [ ] …`) ticks too.
        const mark = taskMarkerAt(view.state, view.posAtDOM(el));
        if (mark) view.dispatch({ changes: { from: mark.from + 1, to: mark.from + 2, insert: mark.checked ? " " : "x" }, userEvent: "input.task" });
        return true;
      }
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
      const link = el.closest<HTMLElement>(".cm-lp-link");
      if (!link) return false;
      // On a touch screen, in the line being written, a tap on a link puts the cursor there like
      // a tap anywhere else in the line: it used to open the link and take you out of the note
      // mid-sentence. Links in every other line open at a tap, as before.
      if (view.hasFocus && matchMedia("(hover: none)").matches && activeLines(view.state, true).has(view.state.doc.lineAt(view.posAtDOM(link)).number)) return false;
      e.preventDefault();
      const href = link.dataset.href ? openableHref(link.dataset.href) : null;
      if (href) window.open(href, "_blank", "noopener,noreferrer");
      else if (link.dataset.target) onOpenLink(link.dataset.target, false);
      return true;
    },
  });

  return [plugin, blockField({ ...cfg, onOpenLink }), clicks];
}

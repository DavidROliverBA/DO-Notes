// A board on a published site (F43 step 7). A site's pages run no script and take no inline
// styles (src/publish.ts: PAGE_HEADERS), so a board is published as a picture that is still
// text: one SVG at the board's own size, every position an attribute, with each card's words in
// a <foreignObject> so they wrap, can be selected and read aloud, and their links work. It
// scrolls in its frame when it's wider than the page. No panning, zooming or folding.
//
// Pure: src/publish.ts says what each card's note, file and text become.

import type { Canvas, CanvasItem } from "./canvas";

const PAD = 24;
const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export interface BoardParts {
  /** A published note or board on a card: its title, its page, and (a note) its text as HTML.
   *  Null for one that isn't published: its card is drawn without its name, which a site never
   *  gives away (as a link to an unpublished note shows as plain words). */
  note(path: string): { title: string; href: string; html?: string } | null;
  /** A picture or other file on a card: where the site serves it, if it does. */
  file(path: string): string | null;
  /** A text card's Markdown as HTML. */
  text(md: string): string;
}

type Side = "top" | "right" | "bottom" | "left";
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const boxOf = (n: CanvasItem): Box => ({ x: num(n.x), y: num(n.y), w: num(n.width, 250), h: num(n.height, 60) });
const SIDES: Side[] = ["top", "right", "bottom", "left"];

/** The side of `a` that faces `b`, for arrows that don't say. */
function facing(a: Box, b: Box): Side {
  const dx = b.x + b.w / 2 - (a.x + a.w / 2);
  const dy = b.y + b.h / 2 - (a.y + a.h / 2);
  return Math.abs(dx) * a.h > Math.abs(dy) * a.w ? (dx > 0 ? "right" : "left") : dy > 0 ? "bottom" : "top";
}
const point = (b: Box, s: Side) => (s === "top" ? { x: b.x + b.w / 2, y: b.y } : s === "bottom" ? { x: b.x + b.w / 2, y: b.y + b.h } : s === "left" ? { x: b.x, y: b.y + b.h / 2 } : { x: b.x + b.w, y: b.y + b.h / 2 });

/** A card's colour as JSON Canvas writes it: a preset "1"–"6" is a class; others keep the default. */
const colour = (c: unknown) => (typeof c === "string" && /^[1-6]$/.test(c) ? ` sb-c${c}` : "");
const SHAPE = /^(rounded|ellipse|diamond)$/;
const r = (n: number) => Math.round(n * 10) / 10;

export function renderBoard(c: Canvas, parts: BoardParts): string {
  if (!c.nodes.length) return `<p class="site-board-empty">This board is empty.</p>`;
  const boxes = new Map(c.nodes.map((n) => [n.id, boxOf(n)]));
  const all = [...boxes.values()];
  const x0 = Math.min(...all.map((b) => b.x)) - PAD;
  const y0 = Math.min(...all.map((b) => b.y)) - PAD;
  const w = Math.max(...all.map((b) => b.x + b.w)) + PAD - x0;
  const h = Math.max(...all.map((b) => b.y + b.h)) + PAD - y0;
  const out: string[] = [];
  const at = (b: Box) => `x="${r(b.x)}" y="${r(b.y)}" width="${r(b.w)}" height="${r(b.h)}"`;
  const words = (b: Box, cls: string, html: string) => `<foreignObject ${at(b)}><div xmlns="http://www.w3.org/1999/xhtml" class="sb-words ${cls}">${html}</div></foreignObject>`;

  // Groups underneath, then arrows, then cards (as the board draws them).
  for (const n of c.nodes) {
    if (n.type !== "group") continue;
    const b = boxes.get(n.id)!;
    const label = typeof n.label === "string" ? n.label.trim() : "";
    out.push(`<g class="sb-group${colour(n.color)}"><rect ${at(b)} rx="10"/>${label ? `<text x="${r(b.x + 12)}" y="${r(b.y + 22)}">${esc(label)}</text>` : ""}</g>`);
  }
  for (const e of c.edges) {
    const a = boxes.get(e.fromNode as string);
    const b = boxes.get(e.toNode as string);
    if (!a || !b) continue;
    const from = point(a, SIDES.includes(e.fromSide as Side) ? (e.fromSide as Side) : facing(a, b));
    const to = point(b, SIDES.includes(e.toSide as Side) ? (e.toSide as Side) : facing(b, a));
    const head = e.toEnd !== "none";
    const tail = e.fromEnd === "arrow";
    const label = typeof e.label === "string" ? e.label.trim() : "";
    const style = e.line === "dashed" || e.line === "dotted" ? ` sb-${e.line}` : "";
    out.push(
      `<g class="sb-arrow${colour(e.color)}${style}"><line x1="${r(from.x)}" y1="${r(from.y)}" x2="${r(to.x)}" y2="${r(to.y)}"${head ? ' marker-end="url(#sb-head)"' : ""}${tail ? ' marker-start="url(#sb-tail)"' : ""}/>` +
        (label ? `<text x="${r((from.x + to.x) / 2)}" y="${r((from.y + to.y) / 2 - 6)}" text-anchor="middle">${esc(label)}</text>` : "") +
        `</g>`,
    );
  }
  for (const n of c.nodes) {
    if (n.type === "group") continue;
    const b = boxes.get(n.id)!;
    const cls = colour(n.color);
    if (n.type === "file" && typeof n.file === "string") {
      const name = n.file.split("/").pop()!;
      if (/\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(n.file)) {
        const src = parts.file(n.file);
        out.push(src ? `<image ${at(b)} href="${esc(src)}" preserveAspectRatio="xMidYMid meet"><title>${esc(name)}</title></image>` : `<g class="sb-card${cls}"><rect ${at(b)} rx="8"/>${words(b, "sb-file", `<span class="sb-private">A picture that isn't published</span>`)}</g>`);
        continue;
      }
      if (/\.(md|markdown|canvas)$/i.test(n.file)) {
        const note = parts.note(n.file);
        const inside = note
          ? `<a class="sb-title" href="${esc(note.href)}">${esc(note.title)}</a>${n.folded === true ? "" : `<div class="sb-body markdown">${note.html ?? ""}</div>`}`
          : `<span class="sb-private">A note that isn't published</span>`;
        out.push(`<g class="sb-card sb-note${cls}"><rect ${at(b)} rx="8"/>${words(b, "", inside)}</g>`);
        continue;
      }
      const src = parts.file(n.file);
      out.push(`<g class="sb-card${cls}"><rect ${at(b)} rx="8"/>${words(b, "sb-file", src ? `<a href="${esc(src)}">${esc(name)}</a>` : `<span class="sb-private">A file that isn't published</span>`)}</g>`);
      continue;
    }
    if (n.type === "link" && typeof n.url === "string") {
      const safe = /^https?:\/\//i.test(n.url);
      let host = n.url;
      try {
        host = new URL(n.url).hostname.replace(/^www\./, "");
      } catch {}
      out.push(`<g class="sb-card sb-link${cls}"><rect ${at(b)} rx="8"/>${words(b, "", safe ? `<a class="sb-title" href="${esc(n.url)}" rel="noopener noreferrer">${esc(host)}</a><p class="sb-url">${esc(n.url)}</p>` : esc(n.url))}</g>`);
      continue;
    }
    const text = typeof n.text === "string" ? n.text : "";
    const shape = typeof n.shape === "string" && SHAPE.test(n.shape) ? n.shape : "";
    const frame =
      shape === "ellipse"
        ? `<ellipse cx="${r(b.x + b.w / 2)}" cy="${r(b.y + b.h / 2)}" rx="${r(b.w / 2)}" ry="${r(b.h / 2)}"/>`
        : shape === "diamond"
          ? `<polygon points="${r(b.x + b.w / 2)},${r(b.y)} ${r(b.x + b.w)},${r(b.y + b.h / 2)} ${r(b.x + b.w / 2)},${r(b.y + b.h)} ${r(b.x)},${r(b.y + b.h / 2)}"/>`
          : `<rect ${at(b)} rx="${shape === "rounded" ? 28 : 8}"/>`;
    out.push(`<g class="sb-card sb-text${cls}">${frame}${words(b, shape ? `sb-shape sb-${shape}` : "", n.folded === true ? esc(text.split("\n")[0] ?? "") : `<div class="sb-body markdown">${parts.text(text)}</div>`)}</g>`);
  }
  const marker = (id: string, d: string) => `<marker id="${id}" viewBox="0 0 10 10" refX="${id === "sb-head" ? 9 : 1}" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="${d}"/></marker>`;
  return (
    `<div class="site-board" role="group" aria-label="A board of ${c.nodes.filter((n) => n.type !== "group").length} cards">` +
    `<svg class="site-board-svg" xmlns="http://www.w3.org/2000/svg" viewBox="${r(x0)} ${r(y0)} ${r(w)} ${r(h)}" width="${Math.round(w)}" height="${Math.round(h)}">` +
    `<defs>${marker("sb-head", "M0,0 L10,5 L0,10 z")}${marker("sb-tail", "M10,0 L0,5 L10,10 z")}</defs>` +
    out.join("") +
    `</svg></div>`
  );
}

/** The files a board's cards show (pictures and other files, not notes or boards). */
export function boardFiles(c: Canvas): string[] {
  return c.nodes.filter((n) => n.type === "file" && typeof n.file === "string" && !/\.(md|markdown|canvas)$/i.test(n.file as string)).map((n) => n.file as string);
}

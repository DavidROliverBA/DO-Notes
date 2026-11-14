// A web page's article as Markdown, so a saved Weblink keeps the whole thing, not just its link
// (read-later, after Recall). Mozilla's Readability (Firefox's Reader View) finds the article in
// the page, on a server-side DOM (linkedom), and Turndown writes it as Markdown. Pure: no fetching
// here. The pictures it finds are listed for src/weblinks.ts to fetch safely and store.
//
// The page may be the server's own fetch of a public link, or the clipper's copy of the page as
// the person sees it (signed in, after its scripts ran). Either way it's someone else's HTML, so
// nothing of it survives as HTML: only Markdown text, http(s) links and the listed pictures.
//
// The article sits under `## Article` in the note, after the person's `## Notes`. Its own headings
// start at ###, so the section stays whole (and src/publish.ts can leave it off sites).

import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import TurndownService from "turndown";
// @ts-expect-error no types published
import { gfm } from "turndown-plugin-gfm";
import { countWords } from "./markdown";

export const ARTICLE_HEADING = "## Article";
/** Less text than this isn't an article (a home page, a log-in wall, a video page). */
const MIN_CHARS = 400;
/** Longer articles are cut here (a note can hold 5 MB; a book-length page isn't read later). */
export const MAX_ARTICLE_CHARS = 600_000;
/** Pictures kept per article; the rest stay as links. */
export const MAX_PICTURES = 40;

export interface Article {
  title: string;
  byline: string;
  site: string;
  /** YYYY-MM-DD when the page says when it was published, else "". */
  published: string;
  excerpt: string;
  lang: string;
  /** The article as Markdown. Pictures are `![alt](https://…)` until they're stored. */
  markdown: string;
  /** Picture addresses in the order they appear, at most MAX_PICTURES. */
  pictures: string[];
  words: number;
  cut: boolean;
}

const httpUrl = (raw: string | null | undefined, base: string): string | null => {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim(), base);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
};

/** The widest candidate in a srcset ("a.jpg 400w, b.jpg 800w"). */
function widest(srcset: string | null): string | null {
  if (!srcset) return null;
  let best: string | null = null;
  let bestW = -1;
  for (const part of srcset.split(/,\s+/)) {
    const [url, size] = part.trim().split(/\s+/);
    if (!url) continue;
    const w = size ? parseFloat(size) * (size.endsWith("x") ? 1000 : 1) : 1;
    if (w > bestW) [best, bestW] = [url, w];
  }
  return best;
}

/** ( ) and spaces would end a Markdown link's address early: escape them (encodeURIComponent
 *  leaves brackets alone). */
const escapeUrlChar = (c: string) => (c === "(" ? "%28" : c === ")" ? "%29" : "%20");

/** Undo the three escapes the picture and link rules make, ( ) and space; never throws. */
const unescapeUrl = (s: string) => s.replace(/%28/g, "(").replace(/%29/g, ")").replace(/%20/g, " ");

const PLACEHOLDER = /^data:|\/(blank|spacer|placeholder|pixel|transparent)\.(gif|png)/i;

/** Make the page's links and pictures absolute, and wake lazy pictures, before Readability runs
 *  (it would otherwise drop pictures that only load on scroll). */
function prepare(document: any, pageUrl: string) {
  for (const img of document.querySelectorAll("img")) {
    const lazy = ["data-src", "data-lazy-src", "data-original", "data-url", "data-hi-res-src"].map((a) => img.getAttribute(a)).find(Boolean);
    const src = img.getAttribute("src");
    const fromSet = widest(img.getAttribute("srcset") ?? img.getAttribute("data-srcset"));
    const parentSet = img.parentElement?.tagName === "PICTURE" ? widest(img.parentElement.querySelector("source")?.getAttribute("srcset") ?? null) : null;
    const best = (!src || PLACEHOLDER.test(src) ? (lazy ?? fromSet ?? parentSet) : (fromSet ?? src)) ?? src;
    const abs = httpUrl(best, pageUrl);
    if (abs) img.setAttribute("src", abs);
    else img.remove();
    img.removeAttribute("srcset");
  }
  for (const a of document.querySelectorAll("a[href]")) {
    const abs = httpUrl(a.getAttribute("href"), pageUrl);
    if (abs) a.setAttribute("href", abs);
  }
}

/** Tables. One laid out with blocks in its cells (an infobox: lists, pictures, tables in tables)
 *  is a layout, not data: its cells become paragraphs. A data table whose first row isn't headings
 *  is kept as HTML by the tables plugin, so its first row is made the headings. */
const BLOCKS = "ul, ol, img, table, p, div, figure, blockquote, pre, h1, h2, h3, h4, h5, h6";
function tidyTables(document: any) {
  for (const table of [...document.querySelectorAll("table")].reverse()) {
    const rows = [...table.querySelectorAll("tr")];
    const cells = rows.flatMap((r: any) => [...r.children]);
    if (!rows.length || cells.some((c: any) => c.querySelector(BLOCKS))) {
      const out = document.createElement("div");
      const caption = table.querySelector("caption");
      if (caption?.textContent?.trim()) {
        const p = document.createElement("p");
        const b = document.createElement("strong");
        b.textContent = caption.textContent.trim();
        p.appendChild(b);
        out.appendChild(p);
      }
      for (const cell of cells) {
        const div = document.createElement("div");
        for (const n of [...cell.childNodes]) div.appendChild(n);
        if (div.textContent?.trim() || div.querySelector("img")) out.appendChild(div);
      }
      table.replaceWith(out);
      continue;
    }
    for (const td of [...rows[0].children].filter((c: any) => c.tagName === "TD")) {
      const th = document.createElement("th");
      for (const n of [...td.childNodes]) th.appendChild(n);
      td.replaceWith(th);
    }
  }
}

/** Article-like text: characters in paragraphs of more than a line, and how much is link text. */
function bodyText(html: string): { prose: number; linkDensity: number } {
  const { document } = parseHTML(`<!doctype html><html><body>${html}</body></html>`);
  const squash = (s: string | null) => (s ?? "").replace(/\s+/g, "").length;
  const all = squash(document.body?.textContent ?? "");
  let linked = 0;
  for (const a of document.querySelectorAll("a")) linked += squash(a.textContent);
  let prose = 0;
  for (const p of document.querySelectorAll("p")) {
    const n = (p.textContent ?? "").trim().length;
    if (n > 80) prose += n;
  }
  return { prose, linkDensity: all ? linked / all : 1 };
}

/** YYYY-MM-DD from whatever date the page gives, or "". */
function day(raw: string | null | undefined): string {
  if (!raw) return "";
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim());
  if (m) return m[1]!;
  const t = Date.parse(raw);
  return Number.isNaN(t) ? "" : new Date(t).toISOString().slice(0, 10);
}

function publishedFrom(document: any): string {
  const metas = ["article:published_time", "og:published_time", "datePublished", "pubdate", "date", "dc.date", "parsely-pub-date"];
  for (const k of metas) {
    const tag = document.querySelector(`meta[property="${k}"], meta[name="${k}"], meta[itemprop="${k}"]`);
    const v = day(tag?.getAttribute("content"));
    if (v) return v;
  }
  return day(document.querySelector("time[datetime]")?.getAttribute("datetime"));
}

const INLINE_PARENTS = new Set(["P", "A", "SPAN", "EM", "STRONG", "B", "I", "LI", "TD", "TH", "LABEL", "SMALL", "SUP", "SUB"]);

function turndown(): TurndownService {
  const td = new TurndownService({
    headingStyle: "atx",
    codeBlockStyle: "fenced",
    bulletListMarker: "-",
    emDelimiter: "*",
    strongDelimiter: "**",
    linkStyle: "inlined",
    // Never the page's own HTML: what Turndown (or its tables plugin) would keep as HTML becomes
    // its Markdown content instead.
    keepReplacement: (content, node) => ((node as any).isBlock ? `\n\n${content}\n\n` : content),
  });
  td.use(gfm);
  td.remove(["script", "style", "noscript", "form", "button", "input", "select", "textarea", "canvas", "object", "embed", "template"] as any);
  // The article's headings sit under `## Article`: h1/h2 become ###, h3 ####, the rest #####.
  td.addRule("headings", {
    filter: ["h1", "h2", "h3", "h4", "h5", "h6"],
    replacement: (content, node) => {
      const level = Number((node as HTMLElement).nodeName[1]);
      const text = content.replace(/\s+/g, " ").trim();
      return text ? `\n\n${"#".repeat(level <= 2 ? 3 : level === 3 ? 4 : 5)} ${text}\n\n` : "";
    },
  });
  td.addRule("pictures", {
    filter: "img",
    replacement: (_c, node) => {
      const el = node as HTMLElement;
      const src = el.getAttribute("src");
      if (!src || !/^https?:\/\//i.test(src)) return "";
      const alt = (el.getAttribute("alt") ?? "").replace(/[[\]\n]/g, " ").replace(/\s+/g, " ").trim();
      const md = `![${alt}](${src.replace(/[()\s]/g, escapeUrlChar)})`;
      // A picture in a line of text stays in it; one on its own is a paragraph of its own.
      return INLINE_PARENTS.has(el.parentNode?.nodeName ?? "") ? md : `\n\n${md}\n\n`;
    },
  });
  td.addRule("links", {
    filter: (node) => node.nodeName === "A",
    replacement: (content, node) => {
      const href = (node as HTMLElement).getAttribute("href") ?? "";
      const text = content.trim();
      if (!/^(https?:|mailto:)/i.test(href) || !text) return content;
      if (text.startsWith("![")) return content; // a picture that links to itself: just the picture
      return `[${text}](${href.replace(/[()\s]/g, escapeUrlChar)})`;
    },
  });
  td.addRule("figcaption", { filter: "figcaption", replacement: (content) => (content.trim() ? `\n\n*${content.trim()}*\n\n` : "") });
  // A video or other embed: a link to it, so it isn't lost.
  td.addRule("iframe", {
    filter: "iframe",
    replacement: (_c, node) => {
      const src = (node as HTMLElement).getAttribute("src") ?? "";
      if (!/^https?:\/\//i.test(src)) return "";
      return `\n\n[Embedded: ${new URL(src).hostname.replace(/^www\./, "")}](${src.replace(/[()\s]/g, escapeUrlChar)})\n\n`;
    },
  });
  return td;
}

/** Turndown escapes markdown, but not what DO Notes reads besides: #tags, [[links]], %%comments%%,
 *  ==highlights==. Outside code, those become plain text. */
function quiet(md: string, keepHighlights = false): string {
  const parts = md.split(/(```[\s\S]*?```|`[^`\n]*`)/g);
  return parts
    .map((p, i) =>
      i % 2
        ? p
        : p
            .replace(/(^|[\s(,;])#(?=[\p{L}\p{N}_\-/])/gu, "$1\\#")
            .replace(/%%/g, "%\\%")
            .replace(/==/g, keepHighlights ? "==" : "=\\="),
    )
    .join("");
}

/** Shift the article's headings so the highest is ###, keeping their order (outside code). */
function levelHeadings(md: string): string {
  const parts = md.split(/(```[\s\S]*?```)/g);
  const levels = parts.flatMap((p, i) => (i % 2 ? [] : [...p.matchAll(/^(#{3,6}) /gm)].map((m) => m[1]!.length)));
  const shift = levels.length ? Math.min(...levels) - 3 : 0;
  if (shift <= 0) return md;
  return parts.map((p, i) => (i % 2 ? p : p.replace(/^(#{3,6}) /gm, (_m, h: string) => `${"#".repeat(h.length - shift)} `))).join("");
}

/** The article in a page, or null when the page isn't one. */
export function extractArticle(html: string, pageUrl: string): Article | null {
  if (!html || html.length < MIN_CHARS) return null;
  let document: any;
  try {
    ({ document } = parseHTML(html));
  } catch {
    return null;
  }
  if (!document?.body) return null;
  prepare(document, pageUrl);
  tidyTables(document);
  const published = publishedFrom(document);
  const lang = (document.documentElement?.getAttribute("lang") ?? "").slice(0, 20);
  let parsed: ReturnType<Readability["parse"]>;
  try {
    parsed = new Readability(document, { charThreshold: MIN_CHARS, keepClasses: false }).parse();
  } catch {
    return null;
  }
  if (!parsed?.content || (parsed.textContent ?? "").trim().length < MIN_CHARS) return null;
  // A home or section page is links and headlines, not paragraphs.
  const text = bodyText(parsed.content);
  if (text.prose < MIN_CHARS || text.linkDensity > 0.5) return null;

  let markdown = levelHeadings(quiet(turndown().turndown(parsed.content)))
    .replace(/ /g, " ")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  // Turndown writes "-   item"; "- item" reads the same and as people write it.
  markdown = markdown
    .split(/(```[\s\S]*?```)/g)
    .map((p, i) => (i % 2 ? p : p.replace(/^(\s*)- {3}/gm, "$1- ")))
    .join("");
  let cut = false;
  if (markdown.length > MAX_ARTICLE_CHARS) {
    markdown = markdown.slice(0, markdown.lastIndexOf("\n\n", MAX_ARTICLE_CHARS) > 0 ? markdown.lastIndexOf("\n\n", MAX_ARTICLE_CHARS) : MAX_ARTICLE_CHARS);
    cut = true;
  }
  const pictures = [...new Set([...markdown.matchAll(/!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g)].map((m) => unescapeUrl(m[1]!)))].slice(0, MAX_PICTURES);
  const one = (s: string | null | undefined, n: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  return {
    title: one(parsed.title, 200),
    byline: one(parsed.byline, 200).replace(/^by\s+/i, ""),
    site: one(parsed.siteName, 100),
    published: published || day(parsed.publishedTime),
    excerpt: one(parsed.excerpt, 500),
    lang,
    markdown,
    pictures,
    words: countWords(markdown.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\]\([^)]*\)/g, "]")),
    cut,
  };
}

/** Put stored pictures in place of their addresses: `stored` maps an address to a vault path.
 *  A picture that wasn't stored stays a plain link to it (the app shows no outside pictures). */
export function placePictures(markdown: string, stored: Map<string, string>): string {
  return markdown.replace(/!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g, (_m, alt: string, enc: string) => {
    const url = unescapeUrl(enc);
    const path = stored.get(url);
    if (path) return `![[${path}]]`;
    return `[Picture${alt ? `: ${alt}` : ""}](${enc})`;
  });
}

/** The `## Article` section for a note: the source line, then the article. */
export function articleSection(a: Pick<Article, "byline" | "published" | "cut">, markdown: string, url: string, savedDay: string): string {
  const by = [a.byline && `By ${a.byline.replace(/[[\]]/g, "")}`, a.published && `published ${a.published}`, `saved ${savedDay}`].filter(Boolean).join(" · ");
  return [
    ARTICLE_HEADING,
    "",
    `*${by}. [Original](${url.replace(/[()\s]/g, escapeUrlChar)})*`,
    "",
    markdown,
    ...(a.cut ? ["", "*The article was longer than a note keeps: the rest is at the original.*"] : []),
    "",
  ].join("\n");
}

/** Markdown from somewhere else (a Recall card), made safe to keep under `## Article` or
 *  `## Notes`: no HTML, DO Notes' own syntax as plain text (==highlights== stay: they're the
 *  person's), links to the source's own items (a bare id) as their words, headings from ### down,
 *  and pictures as links (they aren't fetched). */
export function tidyMarkdown(md: string): string {
  const parts = md.replace(/\r\n?/g, "\n").split(/(```[\s\S]*?```)/g);
  const levels = parts.flatMap((p, i) => (i % 2 ? [] : [...p.matchAll(/^(#{1,6}) /gm)].map((m) => m[1]!.length)));
  const shift = levels.length ? 3 - Math.min(...levels) : 0;
  const out = parts
    .map((p, i) =>
      i % 2
        ? p
        : p
            .replace(/<\/?[a-z][^>]*>/gi, "")
            .replace(/\[\[/g, "\\[\\[")
            .replace(/(?<!!)\[([^\]\n]+)\]\((?![a-z][a-z0-9+.-]*:|\/|#)[^)\s]*\)/gi, "$1")
            .replace(/^(#{1,6}) /gm, (_m, h: string) => `${"#".repeat(Math.min(6, Math.max(3, h.length + shift)))} `),
    )
    .join("");
  return placePictures(quiet(out, true), new Map())
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_ARTICLE_CHARS);
}

/** Someone's own HTML (a journal entry from Journey) as Markdown: their words as written, #tags
 *  and all, but no HTML. Pictures that aren't on the web are left out. */
export function htmlToMarkdown(html: string): string {
  return turndown()
    .turndown(html)
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+$/gm, "")
    .replace(/^(\s*)- {3}/gm, "$1- ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Whether a note already has its article. */
export const hasArticle = (md: string) => /(^|\n)##[ \t]+article[ \t]*(\r?\n|$)/i.test(md);

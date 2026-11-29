// Summaries of saved articles (read-later, after Recall): a Weblink note's article gets a
// `## Summary` above `## Notes`: a few sentences, the key points, and tags. An agent writes one
// with `set_article_summary` (src/tools.ts) after reading the article itself; this file is the
// parts that don't ask a model: finding the article, cleaning what was offered, and placing it.
//
// What an agent offers is data: it's written as plain Markdown, its tags cleaned to tag
// characters, so a page can't make it write links or anything else.

import { ARTICLE_HEADING } from "./article";
import { HttpError } from "./auth";
import { parseFrontmatter } from "./markdown";

export const SUMMARY_HEADING = "## Summary";
/** The most of an article sent: enough for any article, not a book. */
/** The most of an article read for a summary. */
const MAX_SENT = 60_000;
const MAX_POINTS = 7;
const MAX_TAGS = 5;

// ── the person's choice ─────────────────────────────────────────────────────────────────────

/** The article's text from a Weblink note: its `## Article` section, pictures and the source line
 *  taken out, cut to MAX_SENT. "" when there's none. */
export function articleText(md: string): string {
  const { body } = parseFrontmatter(md);
  const start = body.search(/(^|\n)##[ \t]+article[ \t]*(\r?\n|$)/i);
  if (start === -1) return "";
  const rest = body.slice(start).replace(/^\n?##[^\n]*\n/, "");
  const end = rest.search(/\n##?[ \t]/);
  return (end === -1 ? rest : rest.slice(0, end))
    .replace(/^\s*\*[^\n]*\[Original\]\([^)]*\)\*\s*$/m, "")
    .replace(/!\[\[[^\]]*\]\]/g, "")
    .replace(/\[Picture[^\]]*\]\([^)]*\)/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_SENT);
}

export interface Summary {
  summary: string;
  points: string[];
  tags: string[];
}

const tagOf = (t: string) =>
  t
    .trim()
    .replace(/^#/, "")
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^\p{L}\p{N}_\-/]/gu, "")
    .replace(/^[-/]+|[-/]+$/g, "")
    .slice(0, 40);

/** Plain text for a line of Markdown: no line breaks, links, pictures, HTML or DO Notes syntax. */
const plain = (s: string, max: number) =>
  String(s ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/!?\[\[([^\]]*)\]\]/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(^|[\s(,;])#(?=[\p{L}\p{N}_\-/])/gu, "$1")
    .replace(/%%|==/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/** The model's reply as a Summary: the first JSON object in it, cleaned. */
export function parseSummary(reply: string): Summary {
  const json = reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1);
  let o: any;
  try {
    o = JSON.parse(json);
  } catch {
    throw new HttpError(502, "The assistant's reply wasn't a summary: try again, or another assistant");
  }
  const summary = plain(o?.summary, 1200);
  if (!summary) throw new HttpError(502, "The assistant's reply had no summary: try again, or another assistant");
  const points = (Array.isArray(o.points) ? o.points : []).map((p: unknown) => plain(String(p), 300)).filter(Boolean).slice(0, MAX_POINTS);
  const tags = [...new Set((Array.isArray(o.tags) ? o.tags : []).map((t: unknown) => tagOf(String(t))).filter((t: string) => t && /\p{L}/u.test(t)))].slice(0, MAX_TAGS) as string[];
  return { summary, points, tags };
}

/** The `## Summary` section. */
export function summarySection(s: Summary, by: string): string {
  return [
    SUMMARY_HEADING,
    "",
    s.summary,
    "",
    ...s.points.map((p) => `- ${p}`),
    ...(s.points.length ? [""] : []),
    ...(s.tags.length ? [s.tags.map((t) => `#${t}`).join(" "), ""] : []),
    `*Summarised by ${plain(by, 60)}.*`,
    "",
  ].join("\n");
}

/** The note with its summary in place: replacing one there, else above `## Notes` (or above the
 *  article, or at the end). Pure, so it applies to the live text. */
export function withSummary(md: string, section: string): string {
  const lines = md.split("\n");
  const at = (re: RegExp) => lines.findIndex((l) => re.test(l.trim()));
  const old = at(/^##\s+summary$/i);
  if (old !== -1) {
    let end = lines.findIndex((l, i) => i > old && /^##?\s/.test(l));
    if (end === -1) end = lines.length;
    return [...lines.slice(0, old), ...section.replace(/\n$/, "").split("\n"), "", ...lines.slice(end)].join("\n").replace(/\n{3,}/g, "\n\n");
  }
  let before = at(/^##\s+notes$/i);
  if (before === -1) before = at(new RegExp(`^${ARTICLE_HEADING}$`, "i"));
  if (before === -1) return `${md.replace(/\s+$/, "")}\n\n${section}`;
  return [...lines.slice(0, before), ...section.split("\n"), ...lines.slice(before)].join("\n").replace(/\n{3,}/g, "\n\n");
}

// ── asking ──────────────────────────────────────────────────────────────────────────────────

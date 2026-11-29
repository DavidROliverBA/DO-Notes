// What a note says out loud (F47): its words as sentences, each with where it sits in the
// Markdown, so a reader can highlight the sentence it's on and start from the cursor. Shared by
// Listen (Apple's voices and the browser's), and by Record with Kokoro.
//
// Read: headings, paragraphs, list items, quotes, callouts (their title), task text, a link's
// words. Left out: frontmatter, comments, embeds of other notes, pictures but for their alt text,
// footnotes, and the blocks that draw something (Mermaid, queries, boards). Other code blocks
// say "A code block." Tables are read a row at a time, "Units: £4,200".

import { parseFrontmatter, plainInline } from "./markdown";

export interface Spoken {
  text: string;
  /** Where it is in the Markdown (the whole note, frontmatter included). */
  from: number;
  to: number;
  /** What comes after it: a heading and a line end want a longer pause than a sentence. */
  pause: "sentence" | "line" | "heading";
}

export interface SpeakOptions {
  /** Read tables (default true). */
  tables?: boolean;
  /** Read a saved article's `## Summary` (default true). */
  summary?: boolean;
}

/** Fenced blocks that draw something rather than show code: nothing is said for them. */
const DRAWN = new Set(["mermaid", "dataview", "dataviewjs", "query", "tasks", "board", "chart", "floe", "base", "math"]);
/** Words whose full stop doesn't end a sentence. */
const ABBREV = /(?:^|\s)(?:mr|mrs|ms|dr|st|prof|sr|jr|vs|etc|e\.g|i\.e|no|fig|approx|inc|ltd|co)\.$/i;

/** Where sentences end in a line, as offsets into it. Links, code and the like are masked first,
 *  so a full stop inside `[[Dr. Who]]` or a web address doesn't end one. */
function sentenceEnds(line: string): number[] {
  const masked = line
    .replace(/!?\[\[[^\]]*\]\]/g, (m) => "x".repeat(m.length))
    .replace(/!?\[[^\]]*\]\([^)]*\)/g, (m) => "x".repeat(m.length))
    .replace(/`[^`]*`/g, (m) => "x".repeat(m.length))
    .replace(/https?:\/\/\S+/g, (m) => "x".repeat(m.length));
  const ends: number[] = [];
  const re = /[.!?…]+["'”’)\]*_]*(?=\s+\S)/g;
  for (let m: RegExpExecArray | null; (m = re.exec(masked)); ) {
    const at = m.index + m[0].length;
    const before = masked.slice(0, m.index + 1);
    if (m[0].startsWith(".") && (ABBREV.test(before) || /(?:^|\s)\p{Lu}\.$/u.test(before) || /\d\.$/.test(before) && /^\s+\d/.test(masked.slice(at)))) continue;
    ends.push(at);
  }
  return ends;
}

/** A piece of a line as it is spoken. */
function spoken(s: string): string {
  return plainInline(
    s
      .replace(/%%.*?%%/g, "")
      .replace(/<!--.*?-->/g, "")
      .replace(/!\[\[[^\]]*\]\]/g, "")
      .replace(/\[\^[^\]]+\]/g, "")
      .replace(/:[a-z]+\[([^\]]*)\](?:\{[^}]*\})?/g, "$1")
      .replace(/<[^>]+>/g, "")
      .replace(/(^|[\s(])#([\p{L}\p{N}_\-/]+)/gu, "$1$2")
      .replace(/\s\^[\w-]+\s*$/, "")
      .replace(/\p{Extended_Pictographic}️?/gu, ""),
  )
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
}

/** A table row's cells, without the outer pipes. */
const cells = (row: string) =>
  row
    .trim()
    .replace(/^\|/, "")
    .replace(/(?<!\\)\|$/, "")
    .split(/(?<!\\)\|/)
    .map((c) => spoken(c))
    .filter(Boolean);

export function speakableText(md: string, o: SpeakOptions = {}): Spoken[] {
  const out: Spoken[] = [];
  const start = md.length - parseFrontmatter(md).body.length;
  const lines = md.slice(start).split("\n");
  let at = start;
  let fence: { mark: string; lang: string; from: number } | null = null;
  let comment = false;
  let html = false;
  /** Leaving out a section (the summary) until a heading at this level or above. */
  let skipBelow = 0;

  const say = (text: string, from: number, to: number, pause: Spoken["pause"]) => {
    if (/[\p{L}\p{N}]/u.test(text)) out.push({ text, from, to, pause });
  };
  /** Say a line's content (from `off` in the note), a sentence at a time. */
  const sayLine = (content: string, off: number, pause: Spoken["pause"]) => {
    let from = 0;
    for (const end of [...sentenceEnds(content), content.length]) {
      const piece = content.slice(from, end);
      const lead = piece.length - piece.trimStart().length;
      const text = spoken(piece);
      if (text) say(text, off + from + lead, off + from + piece.trimEnd().length, end === content.length ? pause : "sentence");
      from = end;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const lineAt = at;
    at += line.length + 1;
    const trimmed = line.trim();

    if (fence) {
      if (trimmed.startsWith(fence.mark) && /^(`{3,}|~{3,})\s*$/.test(trimmed)) {
        if (!DRAWN.has(fence.lang) && !skipBelow) say("A code block.", fence.from, lineAt + line.length, "line");
        fence = null;
      }
      continue;
    }
    const open = /^\s*(`{3,}|~{3,})\s*([\w-]*)/.exec(line);
    if (open) {
      fence = { mark: open[1]!, lang: open[2]!.toLowerCase(), from: lineAt };
      continue;
    }
    // %% … %% and <!-- … --> over several lines.
    if (comment) {
      if ((line.match(/%%/g) ?? []).length % 2) comment = false;
      continue;
    }
    if (html) {
      if (line.includes("-->")) html = false;
      continue;
    }
    if (trimmed.startsWith("%%") && (line.match(/%%/g) ?? []).length % 2) {
      comment = true;
      continue;
    }
    if (trimmed.startsWith("<!--") && !trimmed.includes("-->")) {
      html = true;
      continue;
    }

    const heading = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading) {
      const level = heading[1]!.length;
      if (skipBelow && level <= skipBelow) skipBelow = 0;
      if (o.summary === false && /^summary$/i.test(heading[2]!.trim())) {
        skipBelow = level;
        continue;
      }
      if (!skipBelow) say(spoken(heading[2]!), lineAt + line.indexOf(heading[2]!), lineAt + line.trimEnd().length, "heading");
      continue;
    }
    if (skipBelow || !trimmed) continue;
    if (/^\[TOC\]$/i.test(trimmed) || /^([-*_])(\s*\1){2,}$/.test(trimmed)) continue;
    if (/^\[\^[^\]]+\]:/.test(trimmed)) continue;
    if (/^!\[\[[^\]]*\]\]$/.test(trimmed)) continue;

    // A table: a row of pipes. The row under the header (---) and the header itself aren't read.
    if (trimmed.startsWith("|")) {
      const next = lines[i + 1]?.trim() ?? "";
      const isRule = (s: string) => /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(s);
      if (isRule(trimmed) || isRule(next) || o.tables === false) continue;
      const c = cells(line);
      if (c.length) say(c.length > 1 ? `${c[0]}: ${c.slice(1).join(", ")}.` : c[0]!, lineAt + line.indexOf("|"), lineAt + line.trimEnd().length, "line");
      continue;
    }

    // A quote's or callout's marks, then a list item's or task's.
    let content = line;
    let off = 0;
    const quote = /^(\s*>\s?)+/.exec(content);
    if (quote) {
      off += quote[0].length;
      content = content.slice(quote[0].length);
      const callout = /^\[!([\w-]+)\][+-]?\s*(.*)$/.exec(content);
      if (callout) {
        const title = callout[2]!.trim() || callout[1]![0]!.toUpperCase() + callout[1]!.slice(1).toLowerCase();
        say(spoken(title), lineAt + off, lineAt + line.trimEnd().length, "heading");
        continue;
      }
    }
    const item = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX\-/>]\]\s+)?/.exec(content);
    if (item) {
      off += item[0].length;
      content = content.slice(item[0].length);
    }
    sayLine(content.trimEnd(), lineAt + off, "line");
  }
  return out;
}

/** The first sentence at or after a place in the note (the cursor): where reading starts. */
export function sentenceAt(spoken: Spoken[], pos: number): number {
  const i = spoken.findIndex((s) => s.to > pos);
  return i < 0 ? 0 : i;
}

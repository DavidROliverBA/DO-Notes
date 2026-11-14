// Publish to Medium: what Medium's "Import a story" would lose from a note, worked out before
// anything is shared. Medium closed its API to new writers, so the only way in is its importer,
// which reads a public page (the note's share page, F38) "to the best of its ability". It has two
// heading sizes, no tables, takes JPG, PNG and GIF pictures up to 25 MB, and wants them at least
// 1192 px wide to fill every layout. Shared with tests; no server imports.

import { findWikiLinks, headings, isAttachmentPath, maskCode } from "./markdown";

export const MEDIUM_IMPORT_URL = "https://medium.com/p/import";
export const MEDIUM_MIN_WIDTH = 1192;
export const MEDIUM_MAX_BYTES = 25 * 1024 * 1024;
const MEDIUM_PICTURE = /\.(jpe?g|png|gif)$/i;
export const PICTURE = /\.(png|jpe?g|gif|webp|svg|bmp|avif|heic)$/i;

/** A picture the note shows: a file in the collection, or an address on the web. */
export interface MediumPicture {
  /** The file's path, or the address. */
  path: string;
  /** Width in pixels, when it could be read cheaply (PNG, GIF and JPEG headers). */
  width: number | null;
  bytes: number | null;
}

const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const name = (p: string) => p.split("?")[0]!.split("/").pop() || p;
const list = (names: string[]) => (names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`);

/** Body heading levels to Medium's two sizes: the note's top two levels become the large and small
 *  headings (h2, h3), deeper ones bold paragraphs (null). */
export function mediumHeadingMap(body: string): (level: number) => number | null {
  const levels = [...new Set(headings(body).map((h) => h.level))].sort((a, b) => a - b);
  return (level) => {
    const at = levels.indexOf(level);
    return at === 0 ? 2 : at === 1 ? 3 : null;
  };
}

/** Tables in markdown: a header row followed by a delimiter row. */
export function countTables(body: string): number {
  const lines = maskCode(body).split("\n");
  let n = 0;
  for (let i = 1; i < lines.length; i++)
    if (/^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$|^\s*\|\s*:?-+:?\s*\|\s*$/.test(lines[i]!) && lines[i - 1]!.includes("|")) n++;
  return n;
}

/** What Medium will lose, in plain words, one line each; empty when it should take it all.
 *  `body` is the text the page shows (no frontmatter, hidden comments gone). */
export function mediumWarnings(body: string, pictures: MediumPicture[]): string[] {
  const out: string[] = [];
  const masked = maskCode(body);

  const tables = countTables(body);
  if (tables) out.push(`${plural(tables, "table")}: Medium has no tables, so ${tables === 1 ? "it arrives" : "they arrive"} as loose text or not at all. A picture of a table travels better.`);

  const levels = [...new Set(headings(body).map((h) => h.level))].sort((a, b) => a - b);
  if (levels.length > 2) {
    const deep = headings(body).filter((h) => levels.indexOf(h.level) >= 2).length;
    out.push(`${plural(deep, "heading")} at a third level or deeper: Medium has two heading sizes, so ${deep === 1 ? "it becomes" : "they become"} bold text.`);
  }

  const fences = [...body.matchAll(/^(```|~~~)\s*([\w-]+)/gm)].map((m) => m[2]!.toLowerCase());
  const mermaid = fences.filter((f) => f === "mermaid").length;
  if (mermaid) out.push(`${plural(mermaid, "Mermaid diagram")}: ${mermaid === 1 ? "it shows" : "they show"} as code, not a drawing. Add a picture of the diagram instead.`);
  const queries = fences.filter((f) => f === "dataview" || f === "dataviewjs").length;
  if (queries) out.push(`${plural(queries, "Dataview query", "Dataview queries")}: Medium gets what ${queries === 1 ? "it shows" : "they show"} now, at best, and no tables.`);

  const links = findWikiLinks(body).filter((l) => l.embed);
  const notes = links.filter((l) => !isAttachmentPath(l.target)).length;
  if (notes) out.push(`${plural(notes, "embedded note")}: only this note is shared, so ${notes === 1 ? "it shows" : "they show"} as plain words.`);
  const files = links.filter((l) => isAttachmentPath(l.target) && !PICTURE.test(l.target.split("#")[0]!)).map((l) => name(l.target));
  if (files.length) out.push(`${plural(files.length, "embedded file")} (${list(files)}): Medium takes pictures, not sound, video or documents.`);

  const callouts = (masked.match(/^>\s*\[![\w-]+\]/gm) ?? []).length;
  if (callouts) out.push(`${plural(callouts, "callout")}: ${callouts === 1 ? "it becomes" : "they become"} a plain quote.`);

  const wrongType = pictures.filter((p) => !MEDIUM_PICTURE.test(p.path.split("?")[0]!)).map((p) => name(p.path));
  if (wrongType.length) out.push(`${plural(wrongType.length, "picture")} Medium can't take (${list(wrongType)}): it takes JPG, PNG and GIF only. Save ${wrongType.length === 1 ? "it" : "them"} as PNG or JPG.`);
  const big = pictures.filter((p) => (p.bytes ?? 0) > MEDIUM_MAX_BYTES).map((p) => name(p.path));
  if (big.length) out.push(`${plural(big.length, "picture")} over 25 MB (${list(big)}): Medium won't take ${big.length === 1 ? "it" : "them"}.`);
  const narrow = pictures.filter((p) => p.width !== null && p.width < MEDIUM_MIN_WIDTH && MEDIUM_PICTURE.test(p.path.split("?")[0]!)).map((p) => `${name(p.path)}, ${p.width} px`);
  if (narrow.length) out.push(`${plural(narrow.length, "picture")} narrower than ${MEDIUM_MIN_WIDTH} px (${list(narrow)}): ${narrow.length === 1 ? "it" : "they"} can't fill Medium's wide layouts.`);

  return out;
}

/** A picture's width from the first bytes of a PNG, GIF or JPEG file; null for anything else. */
export function pictureWidth(b: Uint8Array): number | null {
  if (b.length >= 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return ((b[16]! << 24) | (b[17]! << 16) | (b[18]! << 8) | b[19]!) >>> 0;
  if (b.length >= 10 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return b[6]! | (b[7]! << 8);
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1]!;
      if (marker === 0xff) {
        i++;
        continue;
      }
      const len = (b[i + 2]! << 8) | b[i + 3]!;
      // Start of frame (any kind but DHT, JPG and DAC, which share the range): height, then width.
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return (b[i + 7]! << 8) | b[i + 8]!;
      i += 2 + len;
    }
  }
  return null;
}

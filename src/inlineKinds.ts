// Kinds on links in the text (F44 step 2): a relationship said where the link is written, in
// Dataview's inline form, as well as the property form (F27):
//
//   The budget (supports:: [[Survey]]) and so on.     in a sentence, () or []
//   supports:: [[Survey]], [[Quote]]                  on a line of its own (or a list item)
//
// Only a field whose whole value is links counts; `rating:: 5` is Dataview's business, not ours.
// The server keeps what it finds beside the note's properties (`notes.inline_rels`), so the side
// panel, graph, explorer, boards and AI-XF export read both forms the same way.
// Shared with the browser: no server imports.

import { kebabId } from "./aixfId";
import { NOT_RELATIONS } from "./graphParts";
import { maskCode, parseFrontmatter } from "./markdown";

export interface InlineKind {
  /** The kind as written: `supports`, `Depends on`. */
  key: string;
  /** The whole field: both brackets, or from the key to the end of the line. */
  from: number;
  to: number;
  keyFrom: number;
  keyTo: number;
  /** The links, from the first `[[` to the last `]]`. */
  linksFrom: number;
  linksTo: number;
  /** The bracket it opens with, or "" for a line of its own. */
  open: "(" | "[" | "";
  links: { target: string; from: number; to: number }[];
}

const KEY = String.raw`[\p{L}\p{N}_][\p{L}\p{N}_ \-/]*?`;
const LINK = String.raw`\[\[[^\[\]\n]+?\]\]`;
const LINKS = `${LINK}(?:[ \\t]*,[ \\t]*${LINK})*`;
const BRACKET = new RegExp(`([\\[(])[ \\t]*(${KEY})::[ \\t]*(${LINKS})[ \\t]*([\\])])`, "gu");
const LINE = new RegExp(`^(\\s*(?:>\\s*)*(?:(?:[-*+]|\\d+[.)])\\s+(?:\\[.\\]\\s+)?)?(?:\\*\\*|__)?)(${KEY})((?:\\*\\*|__)?::[ \\t]*)(${LINKS})[ \\t]*$`, "u");
const ONE_LINK = new RegExp(LINK, "g");

const isKind = (key: string) => !NOT_RELATIONS.has(key.trim().toLowerCase()) && !!kebabId(key);

function linksIn(text: string, at: number): InlineKind["links"] {
  return [...text.matchAll(ONE_LINK)].map((m) => ({
    target: m[0].slice(2, -2).split("|")[0]!.replace(/\\$/, "").trim(),
    from: at + m.index!,
    to: at + m.index! + m[0].length,
  }));
}

/** The kinds on one line (offsets within the line). Pass the line with its code masked. */
export function kindsInLine(line: string): InlineKind[] {
  const whole = LINE.exec(line);
  if (whole && isKind(whole[2]!)) {
    const keyFrom = whole[1]!.length;
    const keyTo = keyFrom + whole[2]!.length;
    const linksFrom = keyTo + whole[3]!.length;
    const linksTo = linksFrom + whole[4]!.length;
    return [{ key: whole[2]!.trim(), from: keyFrom, to: linksTo, keyFrom, keyTo, linksFrom, linksTo, open: "", links: linksIn(whole[4]!, linksFrom) }];
  }
  const out: InlineKind[] = [];
  for (const m of line.matchAll(BRACKET)) {
    if ((m[1] === "(") !== (m[4] === ")") || !isKind(m[2]!)) continue;
    const from = m.index!;
    const keyFrom = from + m[0].indexOf(m[2]!);
    const keyTo = keyFrom + m[2]!.length;
    const linksFrom = from + m[0].indexOf("[[", keyTo - from);
    const linksTo = linksFrom + m[3]!.length;
    out.push({ key: m[2]!.trim(), from, to: from + m[0].length, keyFrom, keyTo, linksFrom, linksTo, open: m[1] as "(" | "[", links: linksIn(m[3]!, linksFrom) });
  }
  return out;
}

/** Every kind in a note's text (offsets within the note), outside its properties and its code. */
export function findInlineKinds(md: string): InlineKind[] {
  if (!md.includes("::")) return [];
  const { body } = parseFrontmatter(md);
  let at = md.length - body.length;
  const out: InlineKind[] = [];
  for (const line of maskCode(body).split("\n")) {
    if (line.includes("::")) {
      for (const k of kindsInLine(line)) {
        out.push({ ...k, from: k.from + at, to: k.to + at, keyFrom: k.keyFrom + at, keyTo: k.keyTo + at, linksFrom: k.linksFrom + at, linksTo: k.linksTo + at, links: k.links.map((l) => ({ ...l, from: l.from + at, to: l.to + at })) });
      }
    }
    at += line.length + 1;
  }
  return out;
}

/** A note's in-text relationships as properties would say them: `{supports: ["[[Survey]]"]}`.
 *  Spellings of one kind (`Depends on`, `depends-on`) are gathered under the first one written. */
export function inlineRelations(md: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const named = new Map<string, string>();
  for (const k of findInlineKinds(md)) {
    const key = named.get(kebabId(k.key)) ?? k.key;
    named.set(kebabId(k.key), key);
    const list = (out[key] ??= []);
    for (const l of k.links) if (!list.includes(`[[${l.target}]]`)) list.push(`[[${l.target}]]`);
  }
  return out;
}

/** A note's properties with its in-text relationships added, for anything that reads
 *  relationships. A link a property says already isn't said twice. */
export function withInline(frontmatter: Record<string, unknown> | null | undefined, inline: Record<string, string[]> | null | undefined): [key: string, value: unknown, inText: boolean][] {
  const fm = Object.entries(frontmatter ?? {}).map(([k, v]) => [k, v, false] as [string, unknown, boolean]);
  return [...fm, ...Object.entries(inline ?? {}).map(([k, v]) => [k, v, true] as [string, unknown, boolean])];
}

/**
 * Change the kind on a link in the text. `points` says whether a link's target is the note meant.
 *  - `from` and `to`: the link said as `from` is said as `to` instead.
 *  - `from` only: the kind comes off, and the link stays.
 *  - `to` only: the first plain link to the note takes the kind; if the text has none, a line
 *    `to:: link` is added at the end (when `link` is given). `drop` with `from` only takes such
 *    a line away again, link and all.
 * Returns the new text, or null when there was nothing to change.
 */
export function setLinkKind(md: string, points: (target: string) => boolean, from: string | null, to: string | null, link?: string, drop = false): string | null {
  const kinds = findInlineKinds(md);
  if (from) {
    const k = kinds.find((x) => kebabId(x.key) === kebabId(from) && x.links.some((l) => points(l.target)));
    if (!k) return null;
    if (to) return kebabId(to) === kebabId(from) ? null : md.slice(0, k.keyFrom) + to + md.slice(k.keyTo);
    // Taking back a line this added: the line goes too, when it's still only that.
    if (drop && !k.open && k.links.length === 1) {
      const a = md.lastIndexOf("\n", k.from - 1) + 1;
      const b = md.indexOf("\n", k.to);
      if (a === k.from && md.slice(k.to, b < 0 ? md.length : b).trim() === "") return (md.slice(0, a).replace(/\n+$/, "\n") + md.slice(b < 0 ? md.length : b + 1)).replace(/^\n+$/, "");
    }
    const mine = k.links.filter((l) => points(l.target));
    const rest = k.links.filter((l) => !points(l.target));
    const plain = mine.map((l) => md.slice(l.from, l.to)).join(", ");
    // Others said with it keep their kind; this one steps outside.
    if (rest.length) return md.slice(0, k.linksFrom) + rest.map((l) => md.slice(l.from, l.to)).join(", ") + md.slice(k.linksTo, k.to) + (k.open ? " " : "\n") + plain + md.slice(k.to);
    return md.slice(0, k.from) + plain + md.slice(k.to);
  }
  if (!to) return null;
  if (kinds.some((x) => kebabId(x.key) === kebabId(to) && x.links.some((l) => points(l.target)))) return null;
  const { body } = parseFrontmatter(md);
  const start = md.length - body.length;
  const masked = maskCode(body);
  for (const m of masked.matchAll(ONE_LINK)) {
    const a = start + m.index!;
    const b = a + m[0].length;
    if (md[a - 1] === "!" || kinds.some((x) => a >= x.from && b <= x.to)) continue;
    if (!points(m[0].slice(2, -2).split("|")[0]!.replace(/\\$/, "").trim())) continue;
    return `${md.slice(0, a)}(${to}:: ${md.slice(a, b)})${md.slice(b)}`;
  }
  if (!link) return null;
  return `${md.replace(/\s+$/, "")}${md.trim() ? "\n\n" : ""}${to}:: ${link}\n`;
}

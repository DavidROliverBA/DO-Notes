// Small decisions the editor makes, kept free of the page so they can be tested on their own
// (test/editing.test.ts): which web addresses a click may open, when a paste that carries both
// words and a picture means the words, what a block button does to a line's markup, and where a
// to-do's box is in the text.

import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";

/** Addresses a click in the editor may open: web pages, email and phone links. Anything else
 *  (`javascript:`, `data:`, `file:`, an app's own scheme) stays as words, as reading view has it. */
const OPENABLE = /^(https?|mailto|tel):/i;
export function openableHref(href: string): string | null {
  const h = href.trim();
  return OPENABLE.test(h) ? h : null;
}

/** A paste with files on it isn't always a picture: spreadsheets and word processors put a
 *  picture of the copied cells or words beside the text itself. Then the text is what's meant.
 *  A screenshot has no text; a picture copied from a web page has only an <img> as its HTML; a
 *  file copied from a folder has its name as text but no HTML. Those stay pictures. */
export function pasteMeansText(text: string, html: string): boolean {
  if (!text.trim() || !html.trim()) return false;
  return !/^\s*(?:<meta\b[^>]*>\s*)*(?:<!--[\s\S]*?-->\s*)*<img\b[^>]*>\s*(?:<!--[\s\S]*?-->\s*)*$/i.test(html);
}

// A line's block markup: heading, list item, to-do or quote (with its indent).
export const BLOCK_PREFIX = /^(\s*)((?:#{1,6} |[-*+] \[[ xX]\] |[-*+] |\d+[.)] |> ?)?)/;

/** What a block button (Task, List, Heading) does to a line: the markup it already has is
 *  swapped for the button's, and pressing the same one again takes it off. Offsets are within
 *  the line; the indent is kept. */
export function blockPrefixChange(line: string, prefix: string): { from: number; to: number; insert: string } {
  const [, indent = "", old = ""] = BLOCK_PREFIX.exec(line) ?? [];
  const same = old === prefix || (/^[-*+] \[[ xX]\] $/.test(old) && /^[-*+] \[[ xX]\] $/.test(prefix));
  return { from: indent.length, to: indent.length + old.length, insert: same ? "" : prefix };
}

/** The `[ ]` or `[x]` of the to-do at or after `pos` on its line, wherever the item sits: at the
 *  line's start, indented, or inside a quote or callout (`> - [ ] …`). */
export function taskMarkerAt(state: EditorState, pos: number): { from: number; to: number; checked: boolean } | null {
  const line = state.doc.lineAt(pos);
  let found: { from: number; to: number; checked: boolean } | null = null;
  syntaxTree(state).iterate({
    from: line.from,
    to: line.to,
    enter: (n) => {
      if (found) return false;
      if (n.name !== "TaskMarker" || n.from < line.from || n.to > line.to || n.to < pos) return;
      found = { from: n.from, to: n.to, checked: /x/i.test(state.sliceDoc(n.from, n.to)) };
      return false;
    },
  });
  if (found) return found;
  // The tree may not have reached this line yet: read the line itself.
  const m = /^((?:\s*>)*\s*(?:[-*+]|\d+[.)])\s+)\[([ xX])\]/.exec(line.text);
  return m ? { from: line.from + m[1]!.length, to: line.from + m[1]!.length + 3, checked: m[2] !== " " } : null;
}

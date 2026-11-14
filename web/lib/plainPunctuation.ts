// The iPhone keyboard's Smart Punctuation turns the second of two hyphens into an em dash and
// straight quotes into curly ones as you type. That's welcome in prose and wrong in the parts of
// a note that are read by a machine: `---` around the properties and for a rule, YAML, code, web
// addresses and [[links]] (a curly quote in a property's value or a dash in a fence breaks it).
// No page can switch the keyboard's setting off, and it ignores attributes below the text box
// itself, so what it typed there is put back as typed: — is --, “ ” are ", ‘ ’ are '.
//
// Only what the keyboard types: pasted text keeps its punctuation.

import { syntaxTree } from "@codemirror/language";
import { EditorSelection, EditorState, type Transaction, type TransactionSpec } from "@codemirror/state";

const SMART = /[“”‘’—–]/;
const DASHES = /^[-—–]+$/;
const LITERAL = /^(FencedCode|CodeBlock|CodeText|CodeInfo|InlineCode|URL|Autolink|HTMLBlock|HTMLTag|Frontmatter)$/;

/** Smart punctuation as the keys that were pressed. */
export function straighten(text: string): string {
  return text.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/—/g, "--").replace(/–/g, "-");
}

/** Is `pos` somewhere punctuation must stay as typed? `text` is what's being typed there. */
export function literalAt(state: EditorState, pos: number, text: string): boolean {
  const line = state.doc.lineAt(pos);
  const before = line.text.slice(0, pos - line.from);
  // A line of nothing but hyphens so far: a rule, or the fence around the properties.
  if (DASHES.test(text) && /^\s*[-—–]*$/.test(before)) return true;
  if (inProperties(state, pos) || inCode(state, pos)) return true;
  // `code` and [[a link]] still open on this line: the parser doesn't call them that yet.
  if ((before.match(/`/g)?.length ?? 0) % 2 === 1) return true;
  if (before.lastIndexOf("[[") > before.lastIndexOf("]]")) return true;
  return false;
}

/** In the properties at the top, closed or still being written. Looks at no more than their
 *  first lines, so it's cheap enough to ask at every keystroke. */
export function inProperties(state: EditorState, pos: number): boolean {
  const doc = state.doc;
  if (doc.line(1).text.trimEnd() !== "---") return false;
  for (let n = 2; n <= Math.min(doc.lines, 300); n++) {
    const line = doc.line(n);
    if (line.text.trimEnd() === "---") return pos <= line.to;
    if (line.from > pos) return true;
  }
  return true;
}

/** In code or a web address, as the parser knows them. */
export function inCode(state: EditorState, pos: number): boolean {
  for (const side of [-1, 1] as const) {
    for (let n: ReturnType<ReturnType<typeof syntaxTree>["resolveInner"]> | null = syntaxTree(state).resolveInner(pos, side); n; n = n.parent) {
      if (LITERAL.test(n.name)) return true;
    }
  }
  return false;
}

/** The typing transaction with its smart punctuation straightened where it must be, or null to
 *  leave it as it is. */
export function straightened(tr: Transaction): TransactionSpec | null {
  if (!tr.docChanged || !tr.isUserEvent("input.type")) return null;
  const changes: { from: number; to: number; insert: string }[] = [];
  let changed = false;
  tr.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
    let insert = inserted.toString();
    if (SMART.test(insert) && literalAt(tr.startState, from, insert)) {
      insert = straighten(insert);
      changed = true;
    }
    changes.push({ from, to, insert });
  });
  if (!changed) return null;
  const set = tr.startState.changes(changes);
  // The cursor follows the typing: after what the last change put in.
  const last = changes[changes.length - 1]!;
  return { changes: set, selection: EditorSelection.cursor(set.mapPos(last.to, 1)), userEvent: "input.type", scrollIntoView: true };
}

export const plainPunctuation = EditorState.transactionFilter.of((tr) => straightened(tr) ?? tr);

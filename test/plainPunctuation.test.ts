// The iPhone keyboard's smart punctuation put back as typed where a machine reads the text
// (web/lib/plainPunctuation.ts). No database or browser needed.

import { describe, expect, test } from "bun:test";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { ensureSyntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { literalAt, plainPunctuation, straighten } from "../web/lib/plainPunctuation";

function typed(doc: string, at: number, insert: string, replace = 0, userEvent = "input.type"): string {
  const state = EditorState.create({ doc, extensions: [markdown({ base: markdownLanguage }), plainPunctuation] });
  ensureSyntaxTree(state, state.doc.length, 5000);
  return state.update({ changes: { from: at - replace, to: at, insert }, userEvent }).state.doc.toString();
}

describe("smart punctuation", () => {
  test("straighten gives back the keys that were pressed", () => {
    expect(straighten("“a” ‘b’ — –")).toBe("\"a\" 'b' -- -");
  });

  test("prose keeps what the keyboard made of it", () => {
    expect(typed("A long pause -", 14, "—", 1)).toBe("A long pause —");
    expect(typed("She said ", 9, "“")).toBe("She said “");
  });

  test("a line of hyphens stays hyphens: a rule, and the fence round the properties", () => {
    // iOS swaps the hyphen before the cursor for an em dash when the second is typed.
    expect(typed("-", 1, "—", 1)).toBe("--");
    expect(typed("Text\n\n--", 8, "—", 1)).toBe("Text\n\n---");
  });

  test("the properties, closed or still being written", () => {
    const fm = "---\ntitle: \n---\n\nBody ";
    expect(typed(fm, 11, "“")).toBe('---\ntitle: "\n---\n\nBody ');
    expect(typed("---\ntitle: ", 11, "‘")).toBe("---\ntitle: '");
    expect(typed(fm, fm.length, "“")).toBe(`${fm}“`); // the body is prose
  });

  test("code, inline code still open, web addresses and [[links]]", () => {
    expect(typed("```\nx = \n```\n", 8, "“")).toBe('```\nx = "\n```\n');
    expect(typed("Run `git log -", 14, "—", 1)).toBe("Run `git log --");
    expect(typed("See [[Don", 9, "’")).toBe("See [[Don'");
    expect(literalAt(EditorState.create({ doc: "plain words " }), 12, "“")).toBe(false);
  });

  test("pasted text is left alone", () => {
    expect(typed("```\n\n```\n", 4, "“quoted”", 0, "input.paste")).toBe("```\n“quoted”\n```\n");
  });
});

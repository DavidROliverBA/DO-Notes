// The editor's small decisions (web/lib/editing.ts): which addresses a click opens, when a paste
// with a picture on it means its text, what a block button does to a line, and where a to-do's
// box is, quotes and callouts included.
import { describe, expect, test } from "bun:test";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { ensureSyntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { blockPrefixChange, openableHref, pasteMeansText, taskMarkerAt } from "../web/lib/editing";

describe("links a click may open", () => {
  test("web pages, email and phone numbers", () => {
    expect(openableHref("https://example.com/a?b=1")).toBe("https://example.com/a?b=1");
    expect(openableHref("HTTP://example.com")).toBe("HTTP://example.com");
    expect(openableHref("mailto:sam@example.com")).toBe("mailto:sam@example.com");
    expect(openableHref("tel:+441632960000")).toBe("tel:+441632960000");
  });
  test("never script, data, files or another app's scheme", () => {
    for (const bad of ["javascript:alert(1)", " JavaScript:alert(1)", "data:text/html,<script>1</script>", "file:///etc/passwd", "vbscript:x", "commonplace://find?q=x", "notes/Plan.md"])
      expect(openableHref(bad)).toBeNull();
  });
});

describe("a paste that carries both text and a picture", () => {
  const cells = "Firm\tPrice\nAcme\t100";
  test("a spreadsheet's range, or a word processor's words, means the text", () => {
    expect(pasteMeansText(cells, "<table><tr><td>Firm</td><td>Price</td></tr></table>")).toBe(true);
    expect(pasteMeansText("Dear Sam,", '<meta charset="utf-8"><p class="MsoNormal">Dear Sam,</p>')).toBe(true);
  });
  test("a screenshot, a picture from a web page and a file from a folder stay pictures", () => {
    expect(pasteMeansText("", "")).toBe(false);
    expect(pasteMeansText("", '<meta charset="utf-8"><img src="https://example.com/a.png" alt="A">')).toBe(false);
    expect(pasteMeansText("https://example.com/a.png", '<meta charset="utf-8"><img src="https://example.com/a.png">')).toBe(false);
    expect(pasteMeansText("Kitchen plan.png", "")).toBe(false);
  });
});

describe("block buttons", () => {
  const apply = (line: string, prefix: string) => {
    const c = blockPrefixChange(line, prefix);
    return line.slice(0, c.from) + c.insert + line.slice(c.to);
  };
  test("a plain line takes the markup", () => {
    expect(apply("ring the plumber", "- [ ] ")).toBe("- [ ] ring the plumber");
    expect(apply("Costs", "## ")).toBe("## Costs");
  });
  test("a line that has some swaps it, keeping its indent", () => {
    expect(apply("- a list item", "- [ ] ")).toBe("- [ ] a list item");
    expect(apply("  - nested", "- [ ] ")).toBe("  - [ ] nested");
    expect(apply("- [ ] a job", "- ")).toBe("- a job");
    expect(apply("# Title", "## ")).toBe("## Title");
    expect(apply("1. first", "- ")).toBe("- first");
  });
  test("the same button again takes it off, a ticked to-do included", () => {
    expect(apply("- a list item", "- ")).toBe("a list item");
    expect(apply("## Costs", "## ")).toBe("Costs");
    expect(apply("- [x] done", "- [ ] ")).toBe("done");
  });
});

describe("where a to-do's box is", () => {
  const state = (doc: string) => {
    const s = EditorState.create({ doc, extensions: [markdown({ base: markdownLanguage })] });
    ensureSyntaxTree(s, s.doc.length, 5000);
    return s;
  };
  const at = (doc: string, needle: string) => {
    const s = state(doc);
    const m = taskMarkerAt(s, s.doc.lineAt(doc.indexOf(needle)).from);
    return m && { text: s.sliceDoc(m.from, m.to), checked: m.checked };
  };
  test("at the start of a line, indented and numbered", () => {
    expect(at("- [ ] outside", "outside")).toEqual({ text: "[ ]", checked: false });
    expect(at("- a\n  - [x] nested", "nested")).toEqual({ text: "[x]", checked: true });
    expect(at("1. [ ] first", "first")).toEqual({ text: "[ ]", checked: false });
  });
  test("inside a quote or a callout", () => {
    expect(at("> [!todo] Jobs\n> - [ ] ring plumber\n", "ring")).toEqual({ text: "[ ]", checked: false });
    expect(at("> - [X] quoted", "quoted")).toEqual({ text: "[X]", checked: true });
    expect(at("> > - [ ] deep", "deep")).toEqual({ text: "[ ]", checked: false });
  });
  test("a line with no to-do has none", () => {
    expect(at("- just a list item", "just")).toBeNull();
    expect(at("some [ ] words", "some")).toBeNull();
  });
});

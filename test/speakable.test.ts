import { describe, expect, test } from "bun:test";
import { sentenceAt, speakableText } from "../src/speakable";

const texts = (md: string, o?: Parameters<typeof speakableText>[1]) => speakableText(md, o).map((s) => s.text);

describe("speakableText (F47)", () => {
  test("splits a paragraph into sentences, each with its place in the note", () => {
    const md = "First one. Second one! A third?";
    const s = speakableText(md);
    expect(s.map((x) => x.text)).toEqual(["First one.", "Second one!", "A third?"]);
    for (const x of s) expect(md.slice(x.from, x.to)).toBe(x.text);
    expect(s.map((x) => x.pause)).toEqual(["sentence", "sentence", "line"]);
  });

  test("leaves frontmatter out, and its places count from the start of the note", () => {
    const md = "---\ntags: [home]\nstatus: draft\n---\n# Kitchen plan\n\nQuartz it is.";
    const s = speakableText(md);
    expect(s.map((x) => x.text)).toEqual(["Kitchen plan", "Quartz it is."]);
    expect(s[0]!.pause).toBe("heading");
    expect(md.slice(s[1]!.from, s[1]!.to)).toBe("Quartz it is.");
  });

  test("reads a link's words, not where it goes, and drops the marks", () => {
    expect(texts("Agreed with [[Contractors|our builders]]: **quartz**, *oak* and ==new lighting==. See [the site](https://example.com/a.b) and [[Tom Reed]].")).toEqual([
      "Agreed with our builders: quartz, oak and new lighting.",
      "See the site and Tom Reed.",
    ]);
  });

  test("doesn't end a sentence at an abbreviation, an initial, or a full stop inside a link", () => {
    expect(texts("Ask Dr. Shah about it, e.g. on Monday. Then J. Smith. Read [[Mr. Jones]] next.")).toEqual(["Ask Dr. Shah about it, e.g. on Monday.", "Then J. Smith.", "Read Mr. Jones next."]);
  });

  test("reads list items and tasks without their marks", () => {
    expect(texts("- [x] Get quotes\n- [ ] Choose tiles 📅 2026-10-09\n1. First\n* Starred")).toEqual(["Get quotes", "Choose tiles 2026-10-09", "First", "Starred"]);
  });

  test("a quote is read; a callout's title is read as a heading", () => {
    const s = speakableText("> [!tip] Decision\n> Go with the quartz.\n\n> [!warning]-\n> Mind the pipes.\n\n> Just a quote.");
    expect(s.map((x) => [x.text, x.pause])).toEqual([
      ["Decision", "heading"],
      ["Go with the quartz.", "line"],
      ["Warning", "heading"],
      ["Mind the pipes.", "line"],
      ["Just a quote.", "line"],
    ]);
  });

  test("code says so once; drawn blocks say nothing", () => {
    expect(texts("Before.\n\n```sql\nselect 1;\n```\n\n```mermaid\nflowchart LR\n  A --> B\n```\n\n```dataview\nTABLE x\n```\n\nAfter.")).toEqual(["Before.", "A code block.", "After."]);
  });

  test("tables a row at a time, without the header; or not at all", () => {
    const md = "| Item | Cost |\n|---|---:|\n| Units | £4,200 |\n| Worktops | £1,900 |\n\nDone.";
    expect(texts(md)).toEqual(["Units: £4,200.", "Worktops: £1,900.", "Done."]);
    expect(texts(md, { tables: false })).toEqual(["Done."]);
  });

  test("leaves out comments, embeds, pictures without words, footnotes and block ids", () => {
    const md = "%%\nprivate\n%%\n<!-- hidden\nstill -->\n![[Other note]]\n![](pic.png)\n![A kitchen](k.png)\nA claim[^1] here. ^abc123\n\n[^1]: The source.\n\n[TOC]\n\n---\n\nAn %%aside%%end.";
    expect(texts(md)).toEqual(["A kitchen", "A claim here.", "An end."]);
  });

  test("tags lose their #, statuses keep their words, emoji are dropped", () => {
    expect(texts("Worktops :status[Ordered]{.blue} for #kitchen 🧱")).toEqual(["Worktops Ordered for kitchen"]);
  });

  test("a saved article's summary can be left out, up to the next heading at its level", () => {
    const md = "## Summary\n\nIt says three things.\n\n### Key points\n\n- One\n\n## Notes\n\nMine.\n\n## Article\n\nThe text.";
    expect(texts(md)).toEqual(["Summary", "It says three things.", "Key points", "One", "Notes", "Mine.", "Article", "The text."]);
    expect(texts(md, { summary: false })).toEqual(["Notes", "Mine.", "Article", "The text."]);
  });

  test("sentenceAt: the sentence the cursor is in, or the next one", () => {
    const md = "One. Two.\n\nThree.";
    const s = speakableText(md);
    expect(sentenceAt(s, 0)).toBe(0);
    expect(sentenceAt(s, md.indexOf("Two") + 1)).toBe(1);
    expect(sentenceAt(s, md.indexOf("\n\n"))).toBe(2);
    expect(sentenceAt(s, md.length + 5)).toBe(0);
  });
});

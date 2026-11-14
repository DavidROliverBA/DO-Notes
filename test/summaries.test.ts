// Summaries of saved articles (src/summaries.ts): what's sent, how a reply is read, and where the
// summary goes. No database needed.

import { describe, expect, test } from "bun:test";
import { articleSection } from "../src/article";
import { extractLinks } from "../src/markdown";
import { articleText, parseSummary, summarySection, withSummary } from "../src/summaries";

const article = articleSection({ byline: "Ana", published: "", cut: false }, "First para.\n\n![[attachments/weblinks/X/X 1.png]]\n\n[Picture: a loaf](https://e.example/l.png)\n\n### Later\n\nMore.", "https://e.example/a", "2026-11-13");
const note = `---\ntype: Weblink\nurl: https://e.example/a\n---\n# X\n\n[Open](https://e.example/a)\n\n## Notes\n\nMy own thoughts.\n\n${article}`;

describe("summaries", () => {
  test("only the article is sent: no notes, pictures or source line", () => {
    const t = articleText(note);
    expect(t).toBe("First para.\n\n### Later\n\nMore.");
    expect(t).not.toContain("My own thoughts");
    expect(t).not.toContain("Original");
    expect(t).not.toContain("attachments");
    expect(articleText("# No article\n\n## Notes\n")).toBe("");
  });

  test("a reply is read from its JSON and cleaned of links, HTML and DO Notes syntax", () => {
    const s = parseSummary('Sure! {"summary": "It [[links]] to <script>x</script>a [site](https://e.example) and #tags.", "points": ["One ==two==", "", 3], "tags": ["Home Baking", "#rye", "!!!", "a/b"]} hope that helps');
    expect(s).toEqual({ summary: "It links to xa site and tags.", points: ["One two", "3"], tags: ["home-baking", "rye", "a/b"] });
    expect(extractLinks(summarySection(s, "Helper"))).toEqual([]);
    expect(() => parseSummary("I can't do that.")).toThrow();
    expect(() => parseSummary('{"points": []}')).toThrow();
  });

  test("the summary goes above the Notes, and replaces an earlier one", () => {
    const first = withSummary(note, summarySection({ summary: "One.", points: ["A"], tags: ["x"] }, "Helper"));
    expect(first).toContain("[Open](https://e.example/a)\n\n## Summary\n\nOne.\n\n- A\n\n#x\n\n*Summarised by Helper.*\n\n## Notes\n\nMy own thoughts.");
    const again = withSummary(first, summarySection({ summary: "Two.", points: [], tags: [] }, "Other"));
    expect(again.match(/## Summary/g)).toHaveLength(1);
    expect(again).toContain("## Summary\n\nTwo.\n\n*Summarised by Other.*\n\n## Notes");
    expect(withSummary("# Bare\n", "## Summary\n\nS.\n")).toBe("# Bare\n\n## Summary\n\nS.\n");
  });
});

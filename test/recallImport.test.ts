// A Recall card as a Weblink note (src/recallImport.ts). No database or Recall needed.

import { expect, test } from "bun:test";
import { extractLinks, extractTags, parseFrontmatter } from "../src/markdown";
import { stripHidden } from "../src/publish";
import { cardNote, splitCard, tagFor } from "../src/recallImport";

test("Recall's tag paths become nested tags", () => {
  expect(tagFor({ name: "Impact on Society", path: "Technology / AI / Impact on Society" })).toBe("technology/ai/impact-on-society");
  expect(tagFor({ name: "C++ & Rust!" })).toBe("c-rust");
  expect(tagFor({})).toBe("");
});

test("a card's text splits into the person's notes and the saved content", () => {
  expect(splitCard("## Notes\nMine.\n## Content\nTheirs.")).toEqual({ notes: "Mine.", content: "Theirs." });
  expect(splitCard("## Content\n\nOnly theirs.\n")).toEqual({ notes: "", content: "Only theirs." });
  expect(splitCard("No headings at all.")).toEqual({ notes: "", content: "No headings at all." });
});

test("a card becomes a Weblink whose words can't add links or tags, and whose article stays off sites", () => {
  const { title, content } = cardNote(
    {
      id: "c1",
      title: "Rules: for a / Wiki?",
      url: "https://app.recall.it/item/c1",
      text: "## Notes\n==My highlight== and [[not a link]].\n## Content\n## Big heading\n\nSee [OKF](24791f5d-57ac-4539-add8-9a22cc0ecb8e) and #hashtag <img src=x onerror=alert(1)>.\n\n![](https://cdn.example/p.png)\n\n```c\n# not a heading\n```",
      metadata: { source_url: "https://medium.com/@someone/rules", created_at: "2026-09-24T08:57:41Z", tags: [{ name: "Knowledge Management", path: "Productivity / Knowledge Management" }] },
    },
    { id: "c1", title: "", created_at: "2026-09-24T08:57:41Z" },
  );
  expect(title).toBe("Rules  for a Wiki ".replace(/\s+/g, " ").trim());
  const { data, body } = parseFrontmatter(content);
  expect(data).toMatchObject({ type: "Weblink", url: "https://medium.com/@someone/rules", site: "medium.com", saved: "2026-09-24", recall_id: "c1", tags: ["productivity/knowledge-management"] });
  expect(extractTags(content)).toEqual(["productivity/knowledge-management"]);
  expect(extractLinks(content)).toEqual([]);
  expect(body).toContain("==My highlight==");
  expect(body).toContain("### Big heading");
  expect(body).toContain("See OKF and \\#hashtag .");
  expect(body).toContain("[Picture](https://cdn.example/p.png)");
  expect(body).toContain("```c\n# not a heading\n```");
  expect(body).not.toContain("onerror");
  expect(stripHidden(body)).not.toContain("Big heading");
  expect(stripHidden(body)).toContain("==My highlight==");
});

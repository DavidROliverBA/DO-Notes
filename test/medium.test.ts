// Publish to Medium: what Medium would lose (src/medium.ts), and the share page drawn for it and
// for link previews (src/publish.ts: renderSingleNote, sharedPage).

import { describe, expect, test } from "bun:test";
import { countTables, mediumHeadingMap, mediumWarnings, pictureWidth } from "../src/medium";
import { type Chosen, renderSingleNote, sharedPage } from "../src/publish";

const note = (content: string, path = "Articles/Network.md"): Chosen => ({
  id: 1,
  path,
  title: path.split("/").pop()!.replace(/\.md$/, ""),
  content,
  md5: "x",
  created_at: new Date("2026-03-04T10:00:00Z"),
  updated_at: new Date("2026-03-05T10:00:00Z"),
});

describe("what Medium will lose", () => {
  test("a plain article loses nothing", () => {
    expect(mediumWarnings("## Start\n\nSome words, a [link](https://example.com) and `code`.\n\n```ts\nlet a = 1;\n```\n", [{ path: "attachments/wide.png", width: 1600, bytes: 1000 }])).toEqual([]);
  });

  test("tables are counted, not those in code", () => {
    const md = "| a | b |\n|---|---|\n| 1 | 2 |\n\nText\n\nx | y\n--- | ---\n1 | 2\n\n```\n| c | d |\n|---|---|\n```\n";
    expect(countTables(md)).toBe(2);
    expect(mediumWarnings(md, [])[0]).toStartWith("2 tables: Medium has no tables");
  });

  test("headings deeper than two levels, diagrams, queries, embeds, callouts and files", () => {
    const md = [
      "## One",
      "### Two",
      "#### Three",
      "#### Three again",
      "```mermaid\ngraph TD; A-->B\n```",
      "```dataview\nlist\n```",
      "![[Other note]]",
      "![[attachments/talk.m4a]]",
      "> [!note] Mind",
      "> this",
    ].join("\n\n");
    const w = mediumWarnings(md, []);
    expect(w).toEqual([
      expect.stringMatching(/^2 headings at a third level or deeper: .*bold text/),
      expect.stringMatching(/^1 Mermaid diagram: it shows as code/),
      expect.stringMatching(/^1 Dataview query: /),
      expect.stringMatching(/^1 embedded note: /),
      expect.stringMatching(/^1 embedded file \(talk\.m4a\): /),
      expect.stringMatching(/^1 callout: it becomes a plain quote/),
    ]);
  });

  test("pictures: formats Medium can't take, over 25 MB, narrower than 1192 px", () => {
    const w = mediumWarnings("", [
      { path: "attachments/diagram.svg", width: null, bytes: 10 },
      { path: "attachments/photo.webp", width: null, bytes: 10 },
      { path: "attachments/huge.jpg", width: 4000, bytes: 30 * 1024 * 1024 },
      { path: "attachments/small.png", width: 640, bytes: 10 },
      { path: "https://example.com/unknown.png", width: null, bytes: null },
    ]);
    expect(w).toEqual([
      "2 pictures Medium can't take (diagram.svg, photo.webp): it takes JPG, PNG and GIF only. Save them as PNG or JPG.",
      "1 picture over 25 MB (huge.jpg): Medium won't take it.",
      "1 picture narrower than 1192 px (small.png, 640 px): it can't fill Medium's wide layouts.",
    ]);
  });

  test("a picture's width from its header", () => {
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    png.set([0, 0, 0x04, 0xb0], 16); // 1200
    expect(pictureWidth(png)).toBe(1200);
    expect(pictureWidth(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x20, 0x03, 0, 0]))).toBe(800);
    // JPEG: SOI, an APP0 segment, then SOF0 with height 0x0100 and width 0x0500 (1280).
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0x01, 0x00, 0x05, 0x00, 3, 0, 0, 0, 0]);
    expect(pictureWidth(jpeg)).toBe(1280);
    expect(pictureWidth(new TextEncoder().encode("<svg></svg>"))).toBeNull();
  });

  test("Medium's two heading sizes: the note's top two levels, deeper ones bold", () => {
    const map = mediumHeadingMap("# A\n\n## B\n\n#### C\n");
    expect([1, 2, 4].map(map)).toEqual([2, 3, null]);
  });
});

describe("the share page", () => {
  const files = ["Articles/attachments/cover.png", "Articles/attachments/inside.png"];
  const md = `---\ntitle: How the network grew\nsubtitle: Ten years of small steps\ncover_image: "[[attachments/cover.png]]"\ndate: 2025-06-01\nmedium_url: https://medium.com/@someone/old\n---\n# How the network grew\n\nIt started with one office & a router.\n\n![[attachments/inside.png]]\n\n## Early days\n\n#### A detail\n`;

  test("title and subtitle from the properties, the cover first, and what a preview shows", () => {
    const r = renderSingleNote(note(md), files, []);
    expect(r.title).toBe("How the network grew");
    expect(r.html).not.toContain("<h1"); // the first heading repeated the title
    expect(r.html).toStartWith('<figure class="site-cover"><img src="../Articles/attachments/cover.png" alt=""></figure>');
    expect(r.files).toEqual(["Articles/attachments/inside.png", "Articles/attachments/cover.png"]);
    expect(r.html).toContain('<h4 id="a-detail">'); // unchanged when not for Medium
    expect(r.html).not.toContain("medium.com"); // properties aren't shown as a table
    expect(r.meta).toEqual({ subtitle: "Ten years of small steps", description: "Ten years of small steps", image: "../Articles/attachments/cover.png", published: "2025-06-01T00:00:00.000Z" });
  });

  test("without properties: the note's title, its first words and first picture, when it was made", () => {
    const r = renderSingleNote(note("It started with one office & a router.\n\n![[attachments/inside.png]]\n"), files, []);
    expect(r.title).toBe("Network");
    expect(r.html).not.toContain("site-cover");
    expect(r.meta).toEqual({ subtitle: undefined, description: "It started with one office & a router.", image: "../Articles/attachments/inside.png", published: "2026-03-04T10:00:00.000Z" });
  });

  test("for Medium, headings fit its two sizes", () => {
    const r = renderSingleNote(note(md), files, [], { medium: true });
    // The title heading is dropped, so ## and #### are the levels the text uses.
    expect(r.html).toContain('<h2 id="early-days">Early days</h2>\n<h3 id="a-detail">A detail</h3>');
    const deep = renderSingleNote(note("## A\n\n### B\n\n#### C\n"), files, [], { medium: true });
    expect(deep.html).toBe('<h2 id="a">A</h2>\n<h3 id="b">B</h3>\n<p><strong>C</strong></p>\n');
  });

  test("absolute addresses, Open Graph details, the subtitle under the title", () => {
    const r = renderSingleNote(note(md), files, []);
    const html = sharedPage(r.page, r.title, r.html, new Date("2026-03-06T00:00:00Z"), { base: "https://notes.example.test/s/abcdefabcdefabcd/", meta: r.meta });
    const page = "https://notes.example.test/s/abcdefabcdefabcd/Articles/Network";
    expect(html).toContain(`<link rel="canonical" href="${page}">`);
    expect(html).toContain('<img src="https://notes.example.test/s/abcdefabcdefabcd/Articles/attachments/cover.png" alt="">');
    expect(html).toContain('src="https://notes.example.test/s/abcdefabcdefabcd/Articles/attachments/inside.png"');
    expect(html).not.toMatch(/src="\.\.?\//);
    expect(html).toContain('<meta property="og:title" content="How the network grew">');
    expect(html).toContain('<meta property="og:description" content="Ten years of small steps">');
    expect(html).toContain('<meta property="og:image" content="https://notes.example.test/s/abcdefabcdefabcd/Articles/attachments/cover.png">');
    expect(html).toContain('<meta property="article:published_time" content="2025-06-01T00:00:00.000Z">');
    expect(html).toMatch(/<h1>How the network grew<\/h1>\n<p class="site-subtitle">Ten years of small steps<\/p>\n<p class="site-facts">Shared from DO Notes/);
    expect(html).not.toContain("<script");
    // For Medium the "Shared from" line is left out, so it doesn't land in the story.
    expect(sharedPage(r.page, r.title, r.html, new Date(), { base: "https://notes.example.test/s/abcdefabcdefabcd/", meta: r.meta, medium: true })).not.toContain("Shared from");
  });
});

// A page's article as Markdown (src/article.ts), the clipper's copy of a page (clipper/clip.js),
// and saved articles left off published sites (src/publish.ts). No database needed.

import { describe, expect, test } from "bun:test";
import { parseHTML } from "linkedom";
import { snapshotPage } from "../clipper/clip.js";
import { articleSection, extractArticle, hasArticle, placePictures } from "../src/article";
import { extractLinks, extractTags } from "../src/markdown";
import { stripHidden } from "../src/publish";

const para = (n: number, extra = "") =>
  Array.from({ length: n }, (_, i) => `<p>Paragraph ${i + 1} of the guide, with enough words in it to read as prose rather than a caption or a link. ${extra}</p>`).join("\n");

const PAGE = `<!doctype html><html lang="en-GB"><head>
<title>How to Lay Floor Tiles | The Tiling Guide</title>
<meta property="og:title" content="How to Lay Floor Tiles">
<meta property="og:site_name" content="The Tiling Guide">
<meta property="article:published_time" content="2026-03-14T09:30:00Z">
<meta name="author" content="Sam Okafor">
<script>window.track = 1</script><style>p { color: red }</style>
</head><body>
<nav><a href="/">Home</a> <a href="/guides">Guides</a> <a href="/shop">Shop</a></nav>
<article>
  <h1>How to Lay Floor Tiles</h1>
  <p class="byline">By Sam Okafor</p>
  ${para(3, "Read the <a href=\"/guides/grout\">grout guide</a> first, and don't click <a href=\"javascript:alert(1)\">this</a>.")}
  <h2>Setting out</h2>
  <p>Find the middle of the room and snap a chalk line. Tag it #middle in your plan, and keep [[brackets]] and %%percent%% and ==equals== as they are written on the page itself.</p>
  <figure><img src="data:image/gif;base64,R0lGOD" data-src="/img/chalk-line.jpg" alt="A chalk line [blue]"><figcaption>Snap the line twice.</figcaption></figure>
  <h3>Tools</h3>
  <table><tr><td>Tool</td><td>Cost</td></tr><tr><td>Notched trowel</td><td>£12</td></tr></table>
  <table><tr><td><ul><li>Layout</li><li>Not data</li></ul></td></tr></table>
  <pre><code>tiles = area / 0.09 # with #hash kept</code></pre>
  <img srcset="/img/small.jpg 400w, /img/large.jpg 1200w" alt="Finished floor">
  <iframe src="https://www.youtube.com/embed/abc"></iframe>
  <p onclick="steal()">The last paragraph, which carries an onclick that must never survive into the note at all, whatever happens.</p>
  <div><script>alert("in the body")</script></div>
</article>
<footer>${Array.from({ length: 20 }, (_, i) => `<a href="/x${i}">Footer link ${i}</a>`).join(" ")}</footer>
</body></html>`;

describe("articles", () => {
  const a = extractArticle(PAGE, "https://tiling.example/guides/floor")!;

  test("finds the article and what the page says about it", () => {
    expect(a).not.toBeNull();
    expect(a.title).toBe("How to Lay Floor Tiles");
    expect(a.byline).toBe("Sam Okafor");
    expect(a.published).toBe("2026-03-14");
    expect(a.lang).toBe("en-GB");
    expect(a.words).toBeGreaterThan(100);
    expect(a.cut).toBe(false);
    expect(a.markdown).not.toContain("Footer link");
    expect(a.markdown).not.toContain("Shop");
  });

  test("is Markdown only: no scripts, styles, handlers or HTML from the page", () => {
    const outsideCode = a.markdown.replace(/```[\s\S]*?```/g, "");
    expect(outsideCode).not.toMatch(/<\/?[a-z][a-z0-9]*[\s>/]/i);
    expect(a.markdown).not.toContain("alert");
    expect(a.markdown).not.toContain("steal");
    expect(a.markdown).not.toContain("javascript:");
    expect(a.markdown).not.toContain("color: red");
  });

  test("headings sit under ## Article, links are absolute, tables are Markdown", () => {
    const levels = [...a.markdown.matchAll(/^(#+) (.+)$/gm)].map((m) => `${m[1]} ${m[2]}`);
    expect(levels).toContain("### Setting out");
    expect(levels).toContain("#### Tools");
    expect(levels.every((l) => l.startsWith("###"))).toBe(true);
    expect(a.markdown).toContain("[grout guide](https://tiling.example/guides/grout)");
    expect(a.markdown).toMatch(/\| Tool \| Cost \|\n\| --- \| --- \|\n\| Notched trowel \| £12 \|/);
    expect(a.markdown).toContain("- Layout"); // the layout table's list, as a list
    expect(a.markdown).toContain("*Snap the line twice.*");
    expect(a.markdown).toContain("[Embedded: youtube.com](https://www.youtube.com/embed/abc)");
  });

  test("lazy and responsive pictures are found, the widest of a srcset", () => {
    expect(a.pictures).toEqual(["https://tiling.example/img/chalk-line.jpg", "https://tiling.example/img/large.jpg"]);
  });

  test("the page's #hashtags, [[brackets]], %%comments%% and ==highlights== stay plain text", () => {
    expect(extractTags(a.markdown)).toEqual([]);
    expect(extractLinks(a.markdown)).toEqual([]);
    expect(a.markdown).toContain("```\ntiles = area / 0.09 # with #hash kept\n```");
    const section = articleSection(a, a.markdown, "https://tiling.example/guides/floor", "2026-11-13");
    expect(stripHidden(section)).toBe(""); // and no %% left open to hide the rest
  });

  test("pictures that were stored are embedded; the rest stay links", () => {
    const stored = new Map([["https://tiling.example/img/chalk-line.jpg", "attachments/weblinks/Floor/Floor 1.jpg"]]);
    const md = placePictures(a.markdown, stored);
    expect(md).toContain("![[attachments/weblinks/Floor/Floor 1.jpg]]");
    expect(md).toContain("[Picture: Finished floor](https://tiling.example/img/large.jpg)");
    expect(md).not.toMatch(/!\[[^\]]*\]\(https?:/);
  });

  test("a page of links and headlines isn't an article, nor is a short or empty page", () => {
    const index = `<html><head><title>News</title></head><body><main>${Array.from({ length: 40 }, (_, i) => `<h3><a href="/story/${i}">Headline number ${i} about something happening today</a></h3><span>2 hours ago</span>`).join("")}</main></body></html>`;
    expect(extractArticle(index, "https://news.example/")).toBeNull();
    expect(extractArticle("<html><body><p>Too short.</p></body></html>", "https://e.example/")).toBeNull();
    expect(extractArticle("", "https://e.example/")).toBeNull();
  });

  test("the section names its source and date; hasArticle knows it's there", () => {
    const s = articleSection({ byline: "Sam Okafor", published: "2026-03-14", cut: true }, "Words.", "https://tiling.example/a (b)", "2026-11-13");
    expect(s).toBe("## Article\n\n*By Sam Okafor · published 2026-03-14 · saved 2026-11-13. [Original](https://tiling.example/a%20%28b%29)*\n\nWords.\n\n*The article was longer than a note keeps: the rest is at the original.*\n");
    expect(hasArticle(`# X\n\n## Notes\n\n${s}`)).toBe(true);
    expect(hasArticle("# X\n\n## Notes\n\nAn article I liked.\n")).toBe(false);
  });
});

describe("published sites", () => {
  test("a saved article is left off; a heading someone wrote called Article stays", () => {
    const saved = articleSection({ byline: "", published: "", cut: false }, "Their words.", "https://e.example/a", "2026-11-13");
    const note = `# Link\n\nMy summary.\n\n## Notes\n\nMine.\n\n${saved}`;
    expect(stripHidden(note)).toBe("# Link\n\nMy summary.\n\n## Notes\n\nMine.\n\n");
    const mine = "# Essay\n\n## Article\n\nI wrote this myself.\n\n## After\n\nMore.\n";
    expect(stripHidden(mine)).toBe(mine);
  });
});

describe("the clipper's copy of a page", () => {
  test("keeps the text and the pictures the browser chose; drops code, styles and handlers", () => {
    const { document } = parseHTML(`<!doctype html><html><head><script>x()</script><style>a{}</style><link rel="stylesheet" href="/s.css"></head>
      <body><p style="color:red" onclick="bad()">Hello</p><img src="/a.jpg"><svg><text>icon</text></svg><textarea>draft</textarea></body></html>`);
    // linkedom has no layout, so currentSrc is the browser's choice only in a real browser.
    Object.defineProperty(document.querySelector("img"), "currentSrc", { value: "https://e.example/a-1200.jpg" });
    const html = snapshotPage(document as unknown as Document);
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain("<p>Hello</p>");
    expect(html).toContain('src="https://e.example/a-1200.jpg"');
    for (const gone of ["<script", "<style", "<link", "<svg", "<textarea", "onclick", "style="]) expect(html).not.toContain(gone);
  });
});

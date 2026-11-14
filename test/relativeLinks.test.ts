// `./` and `../` picture links outside Live Preview: every place that renders a note's markdown
// passes that note's path, and a relative picture waits (no request) until the path is known.
// The browser's sanitiser needs a DOM, so here it passes the HTML through; what it removes is
// tested in the UI suite.

import { describe, expect, mock, test } from "bun:test";

mock.module("dompurify", () => ({ default: { sanitize: (html: string) => html } }));
const { fileUrl, isRelativeLink, noteFileUrl, renderMarkdown } = await import("../web/lib/render");
const { coverSrc } = await import("../web/lib/look");

const PATH = "Projects/Alpha/Plan.md";

describe("relative links wait for the note's path", () => {
  test("isRelativeLink: ./ and ../ only", () => {
    expect(isRelativeLink("./a.png")).toBe(true);
    expect(isRelativeLink("../x/a.png")).toBe(true);
    expect(isRelativeLink("attachments/a.png")).toBe(false);
    expect(isRelativeLink(".hidden/a.png")).toBe(false);
  });

  test("noteFileUrl: a relative link has no address until the path is known; others always do", () => {
    expect(noteFileUrl(3, "./a.png")).toBeNull();
    expect(noteFileUrl(3, "./a.png", PATH)).toBe(fileUrl(3, "./a.png", PATH));
    expect(noteFileUrl(3, "attachments/a.png")).toBe(fileUrl(3, "attachments/a.png"));
  });

  test("renderMarkdown passes the note's path with every picture, embed and file link", () => {
    const html = renderMarkdown("![one](./d/01.png)\n\n![[../attachments/x.png]]\n\n[spec](./spec.pdf)\n", 3, [], PATH);
    const from = `from=${encodeURIComponent(PATH)}`;
    expect(html).toContain(`src="/api/vaults/3/files?path=.%2Fd%2F01.png&amp;${from}"`);
    expect(html).toContain(`src="/api/vaults/3/files?path=..%2Fattachments%2Fx.png&amp;${from}"`);
    expect(html).toContain(`href="/api/vaults/3/files?path=.%2Fspec.pdf&amp;${from}"`);
  });

  test("without the path, relative pictures and links are words, not requests; other pictures still show", () => {
    const html = renderMarkdown("![one](./d/01.png) ![[../attachments/x.png]] [spec](./spec.pdf) ![top](attachments/top.png)\n", 3, []);
    expect(html).not.toContain("path=.%2F");
    expect(html).not.toContain("path=..%2F");
    expect(html).toContain('<span class="file-waiting">one</span>');
    expect(html).toContain('<span class="file-waiting">../attachments/x.png</span>');
    expect(html).toContain('<span class="file-waiting">spec</span>');
    expect(html).toContain('src="/api/vaults/3/files?path=attachments%2Ftop.png"');
  });

  test("a cover: relative to the note once its path is known", () => {
    expect(coverSrc(3, "[[./cover.jpg]]")).toBeNull();
    expect(coverSrc(3, "[[./cover.jpg]]", PATH)).toBe(fileUrl(3, "./cover.jpg", PATH));
    expect(coverSrc(3, "[[attachments/c.jpg]]")).toBe(fileUrl(3, "attachments/c.jpg"));
  });
});

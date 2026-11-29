import { expect, test } from "bun:test";
import type { Canvas } from "../src/canvas";
import { boardFiles, renderBoard } from "../src/publishBoard";

const parts = {
  note: (path: string) => (path === "Roof.md" ? { title: "Roof", href: "../Roof", html: "<p>Slates.</p>" } : null),
  file: (path: string) => (path === "plan.png" ? "../plan.png" : null),
  text: (md: string) => `<p>${md}</p>`,
};
const board: Canvas = {
  nodes: [
    { id: "g", type: "group", label: "Phase <1>", x: -20, y: -40, width: 900, height: 400, color: "4" },
    { id: "r", type: "file", file: "Roof.md", x: 0, y: 0, width: 300, height: 200 },
    { id: "p", type: "file", file: "Private.md", x: 0, y: 500, width: 300, height: 100 },
    { id: "t", type: "text", text: "Ask <b>", x: 400, y: 0, width: 200, height: 100, color: "1" },
    { id: "d", type: "text", text: "Go?", shape: "diamond", x: 400, y: 200, width: 200, height: 120 },
    { id: "i", type: "file", file: "plan.png", x: 700, y: 0, width: 100, height: 80 },
    { id: "l", type: "link", url: "https://www.example.com/tiles", x: 700, y: 200, width: 150, height: 80 },
    { id: "j", type: "link", url: "javascript:alert(1)", x: 700, y: 300, width: 150, height: 60 },
  ],
  edges: [
    { id: "e1", fromNode: "t", toNode: "r", label: "about <it>" },
    { id: "e2", fromNode: "d", toNode: "t", fromEnd: "arrow", line: "dashed" },
    { id: "e3", fromNode: "d", toNode: "gone" },
  ],
  extra: {},
};

test("a board for a published site: one SVG, positions as attributes, no script or inline style", () => {
  const html = renderBoard(board, parts);
  expect(html).toStartWith('<div class="site-board" role="group" aria-label="A board of 7 cards"><svg class="site-board-svg"');
  expect(html).toContain('viewBox="-44 -64 948 688" width="948" height="688"');
  expect(html).not.toMatch(/<script|style=|javascript:alert\(1\)" |onclick/i);
  // A published note: its title links to its page and its text shows; an unpublished one doesn't give its name.
  expect(html).toContain('<a class="sb-title" href="../Roof">Roof</a><div class="sb-body markdown"><p>Slates.</p></div>');
  expect(html).toContain(`<span class="sb-private">A note that isn't published</span>`);
  expect(html).not.toContain("Private"); // not even its name
  // Text is the caller's HTML; labels and names are escaped here.
  expect(html).toContain('<g class="sb-card sb-text sb-c1"><rect x="400" y="0" width="200" height="100" rx="8"/>');
  expect(html).toContain("<p>Ask <b></p>");
  expect(html).toContain("Phase &lt;1&gt;");
  expect(html).toContain("about &lt;it&gt;");
  expect(html).toContain('<g class="sb-group sb-c4">');
  // A diamond, a picture, a link; an unsafe link is words, not a link.
  expect(html).toContain('<polygon points="500,200 600,260 500,320 400,260"/>');
  expect(html).toContain('<image x="700" y="0" width="100" height="80" href="../plan.png"');
  expect(html).toContain('<a class="sb-title" href="https://www.example.com/tiles" rel="noopener noreferrer">example.com</a>');
  expect(html).toContain(">javascript:alert(1)<");
  // Arrows: from the side facing the other card; heads as the board has them; one to a missing card is left out.
  expect(html).toContain('<line x1="400" y1="50" x2="300" y2="100" marker-end="url(#sb-head)"/>');
  expect(html).toContain('<g class="sb-arrow sb-dashed"><line x1="500" y1="200" x2="500" y2="100" marker-end="url(#sb-head)" marker-start="url(#sb-tail)"/>');
  expect(html.match(/<line /g)).toHaveLength(2);
});

test("an empty board says so; a board's files are its pictures and other files, not its notes", () => {
  expect(renderBoard({ nodes: [], edges: [], extra: {} }, parts)).toBe('<p class="site-board-empty">This board is empty.</p>');
  expect(boardFiles(board)).toEqual(["plan.png"]);
});

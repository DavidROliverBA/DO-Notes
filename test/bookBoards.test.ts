// A book's two boards (F45 step 4, src/bookBoards.ts): what is drawn, and what a redraw keeps. Pure.

import { describe, expect, test } from "bun:test";
import { castCanvas, redraw, threadsCanvas } from "../src/bookBoards";

const note = (id: number, title: string) => ({ id, path: `People/${title}.md`, title });

describe("a book's boards", () => {
  test("the cast: stated relationships as labelled arrows, shared chapters as dashed lines where nothing is stated", () => {
    const c = castCanvas(
      [note(1, "Tam"), note(2, "Jonty"), note(3, "Mara")],
      [
        { from: 1, to: 2, label: "Mentors" },
        { from: 2, to: 3, label: "Ally of" },
        { from: 3, to: 2, label: "ally of" },
        { from: 1, to: 9, label: "Loves" }, // not on the board
      ],
      [
        { a: 1, b: 2, chapters: 5 }, // stated already
        { a: 1, b: 3, chapters: 2 },
      ],
    );
    expect(c.nodes.map((n) => [n.id, n.type, n.file])).toEqual([["bk-n1", "file", "People/Tam.md"], ["bk-n2", "file", "People/Jonty.md"], ["bk-n3", "file", "People/Mara.md"]]);
    expect(new Set(c.nodes.map((n) => `${n.x},${n.y}`)).size).toBe(3); // no two in the same place
    expect(c.edges).toEqual([
      { id: "bk-e-r1-2-mentors", fromNode: "bk-n1", toNode: "bk-n2", label: "Mentors" },
      { id: "bk-e-r2-3-ally-of", fromNode: "bk-n2", toNode: "bk-n3", fromEnd: "arrow", label: "Ally of" },
      { id: "bk-e-s1-3", fromNode: "bk-n1", toNode: "bk-n3", toEnd: "none", line: "dashed", label: "2 chapters" },
    ]);
    // One card takes four shared lines at most, the strongest first.
    const many = castCanvas([1, 2, 3, 4, 5, 6, 7].map((i) => note(i, `N${i}`)), [], [2, 3, 4, 5, 6, 7].map((b) => ({ a: 1, b, chapters: b })));
    expect(many.edges.map((e) => e.id)).toEqual(["bk-e-s1-7", "bk-e-s1-6", "bk-e-s1-5", "bk-e-s1-4"]);
    // A big cast is a grid.
    expect(new Set(castCanvas(Array.from({ length: 30 }, (_, i) => note(i + 1, `N${i}`)), [], []).nodes.map((n) => n.y)).size).toBe(5);
  });

  test("the threads: a row each, a column for each chapter that moves one, joined in order", () => {
    const c = threadsCanvas(
      [note(1, "The signal"), note(2, "The debt"), note(3, "Unused")],
      [
        { id: 10, link: "01 Wake", title: "01 Wake", summary: "Tam wakes.", threads: [2] },
        { id: 11, link: "02 Drift", title: "02 Drift", summary: "", threads: [] },
        { id: 12, link: "Book 1/03 Land", title: "03 Land", summary: "They land.", threads: [1, 2] },
      ],
    );
    // The debt starts first, so it's the first row; a thread no chapter moves is last.
    expect(c.nodes.filter((n) => n.type === "file").map((n) => [n.id, n.y])).toEqual([["bk-t2", 0], ["bk-t1", 200], ["bk-t3", 400]]);
    const cards = c.nodes.filter((n) => n.type === "text");
    expect(cards.map((n) => [n.id, n.x, n.y])).toEqual([["bk-t2-c10", 360, 0], ["bk-t2-c12", 640, 0], ["bk-t1-c12", 640, 200]]); // chapter 2 moves nothing: no column
    expect(cards[0]!.text).toBe("**[[01 Wake|01 Wake]]**\n\nTam wakes.");
    expect(cards[1]!.text).toBe("**[[Book 1/03 Land|03 Land]]**\n\nThey land.");
    expect(c.edges.map((e) => [e.fromNode, e.toNode])).toEqual([["bk-t2", "bk-t2-c10"], ["bk-t2-c10", "bk-t2-c12"], ["bk-t1", "bk-t1-c12"]]);
  });

  test("drawn again: what was moved stays put, what the person added stays, what left the book goes", () => {
    const first = castCanvas([note(1, "Tam"), note(2, "Jonty")], [{ from: 1, to: 2, label: "Mentors" }], []);
    const edited = {
      nodes: [{ ...first.nodes[0]!, x: 900, y: -40, color: "2" }, first.nodes[1]!, { id: "mine", type: "text", text: "A note to self", x: 0, y: 0, width: 200, height: 100 }],
      edges: [{ ...first.edges[0]!, line: "dotted" }, { id: "mine-e", fromNode: "mine", toNode: "bk-n1" }, { id: "mine-gone", fromNode: "mine", toNode: "bk-n2" }],
      extra: { zoom: 1 },
    };
    const next = redraw(edited, castCanvas([note(1, "Tam"), note(3, "Mara")], [{ from: 1, to: 3, label: "Rival of" }], []));
    expect(next.nodes.map((n) => n.id)).toEqual(["bk-n1", "bk-n3", "mine"]);
    expect(next.nodes[0]).toMatchObject({ x: 900, y: -40, color: "2", file: "People/Tam.md" });
    expect(next.edges.map((e) => e.id)).toEqual(["bk-e-r1-3-rival-of", "mine-e"]); // Jonty's card went, and the arrows to it
    expect(next.extra).toEqual({ zoom: 1 });
    // The same arrow keeps the style it was given.
    expect(redraw(edited, first).edges[0]).toMatchObject({ id: "bk-e-r1-2-mentors", line: "dotted", label: "Mentors" });
    expect(redraw(null, first)).toBe(first);
  });
});

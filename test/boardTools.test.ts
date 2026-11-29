import { describe, expect, test } from "bun:test";
import { addCards, arrangeBoard, boardInWords, connectCards, findCard } from "../src/boardTools";
import { type Canvas, parseCanvas, serialiseCanvas } from "../src/canvas";

const board = (): Canvas => ({
  nodes: [
    { id: "g", type: "group", label: "Plans", x: 0, y: 0, width: 1000, height: 500 },
    { id: "r", type: "file", file: "Boards/Roof.md", x: 40, y: 60, width: 400, height: 300 },
    { id: "l", type: "file", file: "Boards/Loft.md", x: 480, y: 60, width: 400, height: 300 },
    { id: "t", type: "text", text: "**Budget**: £20k\nmore", x: 0, y: 600, width: 320, height: 120 },
  ],
  edges: [{ id: "e", fromNode: "r", toNode: "l", label: "comes before" }],
  extra: {},
});
const pos = (c: Canvas, id: string) => {
  const n = c.nodes.find((x) => x.id === id)!;
  return { x: n.x as number, y: n.y as number, w: n.width as number, h: n.height as number };
};
const apart = (a: ReturnType<typeof pos>, b: ReturnType<typeof pos>) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;

describe("board tools for agents (F43 step 5)", () => {
  test("a board in words: cards by kind and name, the group each is in, arrows as sentences", () => {
    const w = boardInWords(board());
    expect(w.cards.map((c) => [c.id, c.kind, c.name, c.group ?? null])).toEqual([
      ["g", "group", "Plans", null],
      ["r", "note", "Roof", "Plans"],
      ["l", "note", "Loft", "Plans"],
      ["t", "text", "Budget: £20k", null],
    ]);
    expect(w.cards[1]).toMatchObject({ path: "Boards/Roof.md", x: 40, y: 60, width: 400, height: 300 });
    expect(w.cards[3]!.text).toContain("£20k");
    expect(w.arrows).toEqual([{ id: "e", from: "Roof", to: "Loft", label: "comes before", says: "Roof → comes before → Loft" }]);
  });

  test("a card is found by id, name or path; none or several is refused with what's there", () => {
    const c = board();
    expect(findCard(c, "r").id).toBe("r");
    expect(findCard(c, "loft").id).toBe("l");
    expect(findCard(c, "[[Boards/Roof]]").id).toBe("r");
    expect(findCard(c, "Plans").id).toBe("g");
    expect(findCard(c, "budget: £20k").id).toBe("t");
    expect(() => findCard(c, "Shed")).toThrow(/No card “Shed”.*Roof \(r\)/);
    c.nodes.push({ id: "t2", type: "text", text: "Budget: £20k", x: 0, y: 900, width: 100, height: 60 });
    expect(() => findCard(c, "Budget: £20k")).toThrow(/2 cards are called/);
  });

  test("new cards go in a row under the board, clear of what's there; a note already on it is left out", () => {
    const c = board();
    const { canvas, added } = addCards(c, [{ note: "Boards/Shed.md" }, { note: "boards/roof.md" }, { text: "One\ntwo" }, { url: "https://example.com" }, { group: "Later" }]);
    expect(added).toHaveLength(4);
    const made = added.map((id) => canvas.nodes.find((n) => n.id === id)!);
    expect(made.map((n) => n.type)).toEqual(["file", "text", "link", "group"]);
    expect(made[0]).toMatchObject({ file: "Boards/Shed.md", width: 400, height: 300, x: 0, y: 800 });
    for (const id of ["g", "r", "l", "t"]) expect(pos(canvas, id)).toEqual(pos(c, id)); // nothing there moved
    for (let i = 0; i < added.length; i++) {
      for (const id of ["g", "r", "l", "t"]) expect(apart(pos(canvas, added[i]!), pos(canvas, id))).toBe(true);
      for (let j = 0; j < i; j++) expect(apart(pos(canvas, added[i]!), pos(canvas, added[j]!))).toBe(true);
    }
    expect(canvas.nodes[0]!.type).toBe("group"); // a new group is drawn underneath
    expect(parseCanvas(serialiseCanvas(canvas))).toEqual(canvas);
    expect(() => addCards(c, [{ note: "Boards/Roof.md" }])).toThrow(/Already on this board/);
  });

  test("a text card can be a shape: kept in the file as `shape`, and said when the board is read", () => {
    const { canvas, added } = addCards({ nodes: [], edges: [], extra: {} }, [{ text: "Ready?", shape: "diamond" }, { text: "Start", shape: "ellipse" }, { text: "Plain", shape: "rectangle" }]);
    expect(added.map((id) => canvas.nodes.find((n) => n.id === id)!)).toMatchObject([
      { type: "text", text: "Ready?", shape: "diamond", width: 220, height: 160 },
      { type: "text", text: "Start", shape: "ellipse", width: 220, height: 120 },
      { type: "text", text: "Plain", width: 320 },
    ]);
    expect(canvas.nodes[2]!.shape).toBeUndefined(); // a rectangle is a plain card
    expect(boardInWords(canvas).cards.map((c) => c.shape ?? null)).toEqual(["diamond", "ellipse", null]);
    expect(parseCanvas(serialiseCanvas(canvas))).toEqual(canvas);
  });

  test("an empty board starts at the top left; five cards wrap to a second row", () => {
    const { canvas, added } = addCards({ nodes: [], edges: [], extra: {} }, [1, 2, 3, 4, 5].map((i) => ({ text: `Card ${i}` })));
    expect(pos(canvas, added[0]!)).toMatchObject({ x: 0, y: 0 });
    expect(pos(canvas, added[3]!).y).toBe(0);
    expect(pos(canvas, added[4]!)).toMatchObject({ x: 0 });
    expect(pos(canvas, added[4]!).y).toBeGreaterThan(pos(canvas, added[0]!).h);
  });

  test("beside a card: a column to its right; inside a group: laid out with the group's cards, and the frame fits", () => {
    const c = board();
    const beside = addCards(c, [{ text: "A" }, { text: "B" }], { near: "Budget: £20k" });
    const [a, b] = beside.added.map((id) => pos(beside.canvas, id));
    expect(a).toMatchObject({ x: 360, y: 600 });
    expect(b!.x).toBe(360);
    expect(b!.y).toBeGreaterThanOrEqual(a!.y + a!.h);

    const inside = addCards(c, [{ note: "Boards/Shed.md" }], { group: "Plans" });
    const g = pos(inside.canvas, "g");
    const cards = ["r", "l", inside.added[0]!].map((id) => pos(inside.canvas, id));
    for (const k of cards) expect(k.x >= g.x && k.y >= g.y && k.x + k.w <= g.x + g.w && k.y + k.h <= g.y + g.h).toBe(true);
    expect(apart(cards[0]!, cards[1]!) && apart(cards[1]!, cards[2]!) && apart(cards[0]!, cards[2]!)).toBe(true);
    expect(pos(inside.canvas, "t")).toEqual(pos(c, "t"));
    expect(() => addCards(c, [{ text: "x" }], { group: "Roof" })).toThrow(/No card “Roof”/); // a note isn't a group
  });

  test("arrows: by name or id, with a label, one or two heads; a repeat, a loop and an unknown card are refused", () => {
    const c = board();
    const { canvas, added, says } = connectCards(c, [
      { from: "Loft", to: "Budget: £20k", label: " costs " },
      { from: "t", to: "r", both_ways: true },
    ]);
    expect(says).toEqual(["Loft → costs → Budget: £20k", "Budget: £20k ↔ Roof"]);
    expect(canvas.edges.slice(1)).toEqual([
      { id: added[0]!, fromNode: "l", toNode: "t", label: "costs" },
      { id: added[1]!, fromNode: "t", toNode: "r", fromEnd: "arrow" },
    ]);
    expect(() => connectCards(c, [{ from: "Roof", to: "Loft", label: "comes before" }])).toThrow(/already that arrow: Roof → comes before → Loft/);
    expect(connectCards(c, [{ from: "Roof", to: "Loft", label: "is above" }]).added).toHaveLength(1); // another label is another arrow
    expect(() => connectCards(c, [{ from: "Roof", to: "r" }])).toThrow(/same one/);
    expect(() => connectCards(c, [{ from: "Roof", to: "Shed" }])).toThrow(/No card “Shed”/);
  });

  test("arranging: tidy moves overlapping cards apart; group lays a group out; mind map fans out along the arrows", () => {
    const c = board();
    c.nodes.push({ id: "o", type: "text", text: "Over", x: 50, y: 610, width: 320, height: 120 });
    const tidy = arrangeBoard(c, "tidy");
    expect(apart(pos(tidy.canvas, "t"), pos(tidy.canvas, "o"))).toBe(true);
    expect(tidy.moved).toBeGreaterThan(0);
    expect(tidy.canvas.edges).toEqual(c.edges);
    expect(tidy.canvas.nodes.map((n) => n.id).sort()).toEqual(c.nodes.map((n) => n.id).sort());

    const group = arrangeBoard(board(), "group", "Plans");
    expect(pos(group.canvas, "r").y).toBe(pos(group.canvas, "l").y);
    expect(pos(group.canvas, "g").w).toBeLessThan(1000); // the frame fits its two cards
    expect(() => arrangeBoard(board(), "group")).toThrow(/which group/);

    const map = arrangeBoard(board(), "mind_map", "Roof");
    expect(pos(map.canvas, "l").x).toBeGreaterThanOrEqual(pos(map.canvas, "r").x + 400);
    expect(pos(map.canvas, "t")).toEqual(pos(board(), "t")); // not joined to Roof: left where it was
    expect(() => arrangeBoard(board(), "mind_map", "Plans")).toThrow(/No card “Plans”/);
  });
});

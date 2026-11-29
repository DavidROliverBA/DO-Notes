import { expect, test } from "bun:test";
import { relatedCanvas } from "../src/relatedBoard";

const n = (id: number, title: string) => ({ id, path: `${title}.md`, title });

test("a note's related notes as a board: it in the middle, what it leads to on the right, what leads to it on the left", () => {
  const c = relatedCanvas(n(1, "Hub"), [n(2, "Rim"), n(3, "Spoke"), n(4, "Tyre"), n(5, "Valve")], [
    { from: 1, to: 3, label: "Depends on" },
    { from: 1, to: 2, label: null },
    { from: 4, to: 1, label: null },
    { from: 5, to: 1, label: null },
    { from: 1, to: 5, label: null }, // each links to the other
    { from: 9, to: 1, label: null }, // not on the board
  ]);
  const at = (file: string) => c.nodes.find((x) => x.file === file)!;
  expect(c.nodes.map((x) => x.file)).toEqual(["Hub.md", "Rim.md", "Spoke.md", "Valve.md", "Tyre.md"]);
  expect(at("Hub.md")).toMatchObject({ type: "file", x: 0, y: 0, width: 400, height: 300 });
  for (const f of ["Rim.md", "Spoke.md", "Valve.md"]) expect(at(f).x as number).toBe(560);
  expect(at("Tyre.md").x as number).toBe(-480);
  // A column is centred on the middle card, its cards clear of each other.
  const ys = ["Rim.md", "Spoke.md", "Valve.md"].map((f) => at(f).y as number);
  expect(ys).toEqual([-190, 50, 290]);
  expect(at("Tyre.md").y).toBe(50);
  expect(c.edges).toEqual([
    { id: "e0", fromNode: "n1", toNode: "n3", label: "Depends on" },
    { id: "e1", fromNode: "n1", toNode: "n2" },
    { id: "e2", fromNode: "n4", toNode: "n1" },
    { id: "e3", fromNode: "n1", toNode: "n5", fromEnd: "arrow" }, // one arrow, a head at each end
  ]);
});

test("many related notes wrap into columns of four", () => {
  const many = Array.from({ length: 9 }, (_, i) => n(i + 2, `Note ${i + 1}`));
  const c = relatedCanvas(n(1, "Hub"), many, many.map((m) => ({ from: 1, to: m.id, label: null })));
  const xs = [...new Set(c.nodes.slice(1).map((x) => x.x as number))];
  expect(xs).toEqual([560, 920, 1280]);
  expect(c.nodes.slice(1).filter((x) => x.x === 560)).toHaveLength(4);
});

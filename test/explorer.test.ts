import { describe, expect, test } from "bun:test";
import { buildExplorer, type ExplorerEdge } from "../src/explorer";
import { nestsHow, parseRelationships, relationshipKinds } from "../src/relationships";

const core = relationshipKinds([], []);
const notes = [
  { id: 1, title: "House", path: "House.md" },
  { id: 2, title: "Kitchen project", path: "Kitchen project.md" },
  { id: 3, title: "Tiles", path: "Tiles.md" },
  { id: 4, title: "Kitchen plan", path: "Kitchen plan.md" },
  { id: 5, title: "Budget 2027", path: "Budget 2027.md" },
  { id: 6, title: "Howdens", path: "Howdens.md" },
  { id: 7, title: "Suppliers", path: "Suppliers.md" },
  { id: 8, title: "Stray thought", path: "Stray thought.md" },
  { id: 9, title: "2026-11-02", path: "Daily/2026-11-02.md" },
  { id: 10, title: "Clipped page", path: "Inbox/Clipped page.md" },
  { id: 11, title: "Person", path: "Types/Person.md" },
];
const e = (source: number, target: number, label: string | null): ExplorerEdge => ({ source, target, label });

describe("the explorer (F42)", () => {
  test("the note that names the other sits under it, grouped by kind with Parts first", () => {
    const x = buildExplorer(notes, [e(2, 1, "part-of"), e(3, 2, "part-of"), e(4, 2, "part-of"), e(5, 2, "depends-on")], core);
    expect(x.roots).toEqual([1]);
    expect(x.children.get(1)).toEqual([{ name: "Parts", rel: "part-of", ids: [2] }]);
    expect(x.children.get(2)).toEqual([
      { name: "Parts", rel: "part-of", ids: [4, 3] },
      { name: "Depended on by", rel: "depends-on", ids: [5] },
    ]);
  });

  test("has-part nests the other way, so either half gives the same tree", () => {
    const one = buildExplorer(notes, [e(3, 2, "part-of")], core);
    const other = buildExplorer(notes, [e(2, 3, "has-part")], core);
    expect(other.children.get(2)).toEqual(one.children.get(2));
    expect(other.roots).toEqual([2]);
  });

  test("a kind written by its other name is read backwards", () => {
    // Howdens says it's the source of the tiles: the tiles are derived from Howdens, so under it.
    const x = buildExplorer(notes, [e(6, 3, "source-of")], core);
    expect(x.children.get(6)).toEqual([{ name: "Source of", rel: "derived-from", ids: [3] }]);
  });

  test("symmetric kinds and links in the text place nothing", () => {
    const x = buildExplorer(notes, [e(3, 6, "relates-to"), e(4, 5, null)], core);
    expect(x.roots).toEqual([]);
    expect(x.loose).toContain(3);
  });

  test("a note under two things shows under both, its part-of parent first", () => {
    const x = buildExplorer(notes, [e(3, 2, "part-of"), e(3, 6, "references")], core);
    expect(x.parents.get(3)).toEqual([2, 6]);
    expect(x.primary.get(3)).toBe(2);
    expect(x.children.get(6)?.[0]?.ids).toEqual([3]);
  });

  test("a property that isn't a kind still places, named by its key", () => {
    const x = buildExplorer(notes, [e(3, 7, "supplier")], core);
    expect(x.children.get(7)).toEqual([{ name: "Supplier", rel: "supplier", ids: [3] }]);
  });

  test("a ring of notes keeps a root", () => {
    const x = buildExplorer(notes, [e(2, 3, "part-of"), e(3, 2, "part-of")], core);
    expect(x.roots).toEqual([2]);
  });

  test("lenses: daily notes, the Inbox and loose notes; type definitions are never shown", () => {
    const x = buildExplorer(notes, [e(2, 1, "part-of"), e(11, 1, "part-of")], core);
    expect(x.daily).toEqual([9]);
    expect(x.inbox).toEqual([10]);
    expect(x.loose).toEqual([5, 6, 4, 8, 7, 3]);
    expect(x.children.get(1)?.[0]?.ids).toEqual([2]);
  });

  test("boards have a lens of their own and aren't loose notes (F43)", () => {
    const x = buildExplorer([...notes, { id: 12, title: "Ideas", path: "Ideas.canvas" }, { id: 13, title: "Plan", path: "Boards/Plan.canvas" }], [], core);
    expect(x.boards).toEqual([12, 13]);
    expect(x.loose).not.toContain(12);
    expect(x.loose).not.toContain(13);
  });

  test("the Relationships note can say how its kinds nest", () => {
    const own = parseRelationships("| Relationship | Other direction | Meaning | Nests |\n| --- | --- | --- | --- |\n| Owns | Owned by | Has it | reversed |\n| Sibling of | — | Same parents | |\n| Funds | Funded by | Pays for | no |\n");
    expect(own.map((k) => nestsHow(k))).toEqual(["reversed", "no", "no"]);
    const kinds = relationshipKinds(own, []);
    const x = buildExplorer(notes, [e(1, 2, "owns"), e(5, 2, "funds")], kinds);
    expect(x.children.get(1)).toEqual([{ name: "Owns", rel: "owns", ids: [2] }]);
    expect(x.children.has(2)).toBe(false);
  });
});

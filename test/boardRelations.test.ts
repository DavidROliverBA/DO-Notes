import { expect, test } from "bun:test";
import { arrowsFor } from "../web/lib/boardRelations";

const label = (p: string) => ({ "part-of": "Part of", "depends-on": "Depends on" })[p] ?? p;

test("a note's relationships and links with the notes on the board become arrows, each way", () => {
  const found = arrowsFor(
    1,
    {
      relations: [
        { property: "part-of", id: 2 },
        { property: "depends-on", id: 2 },
        { property: "part-of", id: 9 }, // not on the board
      ],
      outgoing: [{ id: 2 }, { id: 3 }, { id: null }],
      backlinks: [
        { id: 3, properties: [] },
        { id: 4, properties: ["attendees"] },
        { id: 9, properties: [] },
      ],
    },
    new Set([1, 2, 3, 4]),
    label,
  );
  expect(found).toEqual([
    { from: 1, to: 2, label: "Part of, Depends on" },
    { from: 1, to: 3, label: null },
    { from: 3, to: 1, label: null },
    { from: 4, to: 1, label: "attendees" },
  ]);
});

test("nothing for a note alone, or one that links to itself", () => {
  expect(arrowsFor(1, { relations: [{ property: "part-of", id: 1 }], outgoing: [{ id: 1 }], backlinks: [] }, new Set([1]), label)).toEqual([]);
});

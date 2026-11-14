import { describe, expect, test } from "bun:test";
import { planHubs } from "../src/hubs";

const notes = [
  { id: 1, path: "Home.md" },
  { id: 2, path: "Kitchen/Plan.md" },
  { id: 3, path: "Kitchen/Overview.md" },
  { id: 4, path: "Garden/Overview.md" },
  { id: 5, path: "Kitchen/Tiles/Tiles.md" },
  { id: 6, path: "Kitchen/Tiles/Grout.md" },
  { id: 7, path: "Types/Person.md" },
  { id: 8, path: "Daily/2026-11-02.md" },
  { id: 9, path: "Garden/index.md" },
  { id: 10, path: "Ideas/Ideas board.canvas" },
  { id: 11, path: "Inbox/Clipped.md" },
];

describe("folders to hub notes (F42 step 2)", () => {
  const plan = planHubs(notes, ["Empty"], true);

  test("each folder becomes a hub; a folder's own note (same name or index) is its hub", () => {
    expect(plan.hubs.map((h) => [h.folder, h.title, h.noteId, h.partOf])).toEqual([
      ["Empty", "Empty", null, null],
      ["Garden", "Garden", 9, null],
      ["Kitchen", "Kitchen", null, null],
      ["Kitchen/Tiles", "Tiles", 5, "Kitchen"],
    ]);
    expect(plan.hubs.every((h) => !h.path.includes("/"))).toBe(true);
  });

  test("every note in a folder goes under its hub, at the top level", () => {
    expect(plan.moves.map((m) => [m.from, m.to, m.partOf])).toEqual([
      ["Garden/Overview.md", "Overview (Garden).md", "Garden"],
      ["Kitchen/Overview.md", "Overview (Kitchen).md", "Kitchen"],
      ["Kitchen/Plan.md", "Plan.md", "Kitchen"],
      ["Kitchen/Tiles/Grout.md", "Grout.md", "Tiles"],
    ]);
  });

  test("titles made unique are listed, and the app's own places and boards stay as folders", () => {
    expect(plan.renamed).toEqual([
      { from: "Garden/index.md", to: "Garden.md" },
      { from: "Garden/Overview.md", to: "Overview (Garden).md" },
      { from: "Kitchen/Overview.md", to: "Overview (Kitchen).md" },
    ]);
    expect(plan.kept).toEqual(["Daily", "Ideas", "Inbox", "Types"]);
    expect(plan.moves.some((m) => /Types|Daily|Inbox|canvas/.test(m.from))).toBe(false);
  });

  test("a note that stays keeps its title; a hub that would clash takes its parent's name", () => {
    const p = planHubs([{ id: 1, path: "Tiles.md" }, { id: 2, path: "Kitchen/Tiles/Grout.md" }], [], true);
    expect(p.hubs.map((h) => h.title)).toEqual(["Kitchen", "Tiles (Kitchen)"]);
    expect(p.moves[0]).toMatchObject({ to: "Grout.md", partOf: "Tiles (Kitchen)" });
  });

  test("a collection that mirrors real files keeps every path, and links hubs by path", () => {
    const p = planHubs(notes, [], false);
    expect(p.moves.every((m) => m.to === m.from)).toBe(true);
    expect(p.hubs.find((h) => h.folder === "Garden")).toMatchObject({ path: "Garden/index.md", link: "Garden/index" });
    expect(p.hubs.find((h) => h.folder === "Kitchen")).toMatchObject({ path: "Kitchen/Kitchen.md", noteId: null });
    expect(p.moves.find((m) => m.from === "Garden/Overview.md")!.partOf).toBe("Garden/index");
    expect(p.renamed).toEqual([]);
  });
});

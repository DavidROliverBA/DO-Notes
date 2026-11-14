import { describe, expect, test } from "bun:test";
import { firstParents, foldersFromPartOf } from "../src/partOfTree";

const n = (id: number, path: string, partOf?: string) => ({ id, path, title: path.replace(/\.md$/, "").split("/").pop()!, content: partOf ? `---\npart-of: "[[${partOf}]]"\n---\n# x` : "# x" });

describe("folders rebuilt from part-of (F42 step 4)", () => {
  const notes = [n(1, "House.md"), n(2, "Kitchen.md", "House"), n(3, "Plan.md", "Kitchen"), n(4, "Loose.md"), n(5, "Types/Person.md", "House"), n(6, "A.md", "B"), n(7, "B.md", "A"), n(8, "Daily/2026-11-02.md")];
  test("first part-of, by title or path", () => {
    expect(firstParents(notes).get(3)).toBe(2);
    expect(firstParents([n(1, "Kitchen.md"), n(2, "Plan.md", "Kitchen")]).get(2)).toBe(1);
  });
  test("hubs become Folder/Folder.md, notes go in their chain, the rest stay", () => {
    const f = foldersFromPartOf(notes);
    expect(f.get(1)).toBe("House/House.md");
    expect(f.get(2)).toBe("House/Kitchen/Kitchen.md");
    expect(f.get(3)).toBe("House/Kitchen/Plan.md");
    expect(f.get(4)).toBe("Loose.md");
    expect(f.get(5)).toBe("Types/Person.md");
    expect(f.get(8)).toBe("Daily/2026-11-02.md");
    expect(new Set([f.get(6), f.get(7)]).size).toBe(2); // a ring stops where it repeats
  });
});

import { describe, expect, test } from "bun:test";
import { arranged, buildModel, CH, CW, dropTarget, free, HEAD, kidsOf, orderAt, PAD, route, strays, subtree, tops } from "../web/lib/mapLayout";

const titles: Record<number, string> = { 1: "House", 2: "Kitchen", 3: "Plan", 4: "Tiles", 5: "Garden", 6: "Stray", 7: "Loop A", 8: "Loop B" };
const t = (id: number) => titles[id]!;
const primary = new Map([
  [2, 1],
  [3, 2],
  [4, 2],
  [5, 1],
  [7, 8],
  [8, 7],
]);
const model = (saved = new Map<number, { ord: number | null; x: number | null; y: number | null }>()) => buildModel([1, 2, 3, 4, 5, 6, 7, 8], primary, saved, t);

describe("the map's layout (F42 step 3)", () => {
  test("boxes from first places; a ring is cut where it repeats; order falls back to titles", () => {
    const m = model();
    expect(tops(m)).toEqual([1, 7]);
    expect(kidsOf(m, 1)).toEqual([5, 2]); // Garden, Kitchen
    expect(kidsOf(m, 7)).toEqual([8]);
    expect(m.parent.get(7)).toBeNull();
    expect(strays(m)).toEqual([6]);
    expect([...subtree(m, 1)].sort()).toEqual([1, 2, 3, 4, 5]);
  });

  test("Arrange on: what a box holds sits inside it, in rows, and nothing overlaps", () => {
    const m = model(new Map([[3, { ord: 2, x: null, y: null }], [4, { ord: 1, x: null, y: null }]]));
    expect(kidsOf(m, 2)).toEqual([4, 3]); // a stored order wins
    const { R, strip } = arranged(m, false);
    const k = R.get(2)!;
    for (const id of [3, 4]) {
      const r = R.get(id)!;
      expect(r.x >= k.x + PAD && r.x + r.w <= k.x + k.w && r.y >= k.y + HEAD).toBe(true);
    }
    expect(R.get(4)!.x).toBeLessThan(R.get(3)!.x);
    const all = [...R.entries()].filter(([, r]) => !r.area);
    for (const [a, ra] of all) for (const [b, rb] of all) if (a < b) expect(ra.x + ra.w <= rb.x || rb.x + rb.w <= ra.x || ra.y + ra.h <= rb.y || rb.y + rb.h <= ra.y).toBe(true);
    expect(strip!.y).toBeGreaterThan(Math.max(...[...R.values()].filter((r) => r.area).map((r) => r.y + r.h)));
    expect(R.get(6)!.y).toBeGreaterThan(strip!.y);
  });

  test("Arrange off: notes stay where they were put, and a box grows round them", () => {
    const m = model(new Map([[3, { ord: null, x: 500, y: 400 }], [4, { ord: null, x: 900, y: 420 }]]));
    const { R } = free(m, false);
    expect(R.get(3)).toMatchObject({ x: 500, y: 400, w: CW, h: CH });
    const k = R.get(2)!;
    expect(k).toMatchObject({ x: 500 - PAD, y: 400 - PAD - HEAD, w: 400 + CW + 2 * PAD });
  });

  test("a drop goes in the deepest box under it, never into what's being dragged", () => {
    const m = model();
    const L = arranged(m, false);
    const k = L.R.get(2)!;
    expect(dropTarget(m, L, k.x + 5, k.y + 5, new Set())).toBe(2);
    expect(dropTarget(m, L, k.x + 5, k.y + 5, subtree(m, 2))).toBe(1);
    expect(dropTarget(m, L, L.strip!.x + 5, L.strip!.y + 5, new Set())).toBe("strip");
    expect(orderAt(L, kidsOf(m, 2), 4, k.x + 1, k.y + HEAD + PAD + 1)).toEqual([4, 3]);
  });

  test("lines join the sides with the wider gap, in three shapes", () => {
    const a = { x: 0, y: 0, w: 100, h: 50 };
    const b = { x: 300, y: 10, w: 100, h: 50 };
    expect(route(a, b, "straight").d).toBe("M100 25L300 35");
    expect(route(a, b, "curved").d.startsWith("M100 25C")).toBe(true);
    expect(route(a, b, "elbow").d).toContain("Q");
  });
});

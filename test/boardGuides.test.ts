import { describe, expect, test } from "bun:test";
import { alignTo } from "../web/lib/boardLayout";

describe("smart guides (F43)", () => {
  const other = { x: 500, y: 100, w: 200, h: 100 };

  test("a card near another's left edge and top lines up with both, with a line for each", () => {
    const a = alignTo({ x: 503, y: 96, w: 300, h: 80 }, [other], 6);
    expect([a.x, a.y]).toEqual([500, 100]);
    expect(a.guides).toEqual([
      { x: 500, from: 100, to: 200 },
      { y: 100, from: 500, to: 800 },
    ]);
  });

  test("middles line up too, and the nearest match wins", () => {
    // Its middle (x + 50) is 2 from the other's middle (600); its left is 5 from the other's left.
    const a = alignTo({ x: 548, y: 400, w: 100, h: 40 }, [other], 6);
    expect(a.x).toBe(550);
    expect(a.y).toBe(400);
    expect(a.guides).toEqual([{ x: 600, from: 100, to: 440 }]);
  });

  test("nothing within reach: the card stays where it was dragged, with no lines", () => {
    expect(alignTo({ x: 10, y: 900, w: 100, h: 40 }, [other], 6)).toEqual({ x: 10, y: 900, guides: [] });
  });
});

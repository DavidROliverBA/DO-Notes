// Review of saved articles (src/review.ts): when an article comes back, what its card shows, and
// how a quiz reply is read. No database needed.

import { expect, test } from "bun:test";
import { cardText, INTERVALS, next, parseQuiz } from "../src/review";

test("remembered brings it back later each time; again, tomorrow; the longest wait stays the longest", () => {
  let step = 0;
  const gaps: string[] = [];
  for (let i = 0; i < 9; i++) {
    const n = next(step, "remembered", "2026-11-13");
    gaps.push(n.due);
    step = n.step;
  }
  expect(gaps.slice(0, 4)).toEqual(["2026-11-14", "2026-11-16", "2026-11-20", "2026-11-27"]);
  expect(gaps.at(-1)).toBe("2027-07-11"); // 240 days, and no further
  expect(step).toBe(INTERVALS.length - 1);
  expect(next(5, "again", "2026-12-31")).toEqual({ step: 0, due: "2027-01-01" });
});

test("a card shows the note's summary and points, else the page's description", () => {
  const note = "---\ntype: Weblink\nsite: tiles.example\nsaved: 2026-01-05\ndescription: The page's own words.\n---\n# T\n\n## Summary\n\nTwo sentences here. And here.\n\n- One\n- Two\n\n#tiling\n\n*Summarised by Helper.*\n\n## Notes\n\nMine.\n";
  expect(cardText(note)).toEqual({ summary: "Two sentences here. And here.", points: ["One", "Two"], site: "tiles.example", saved: "2026-01-05" });
  expect(cardText("---\ndescription: Only this.\n---\n# T\n").summary).toBe("Only this.");
});

test("a quiz reply is read from its JSON, cleaned, and refused when it isn't one", () => {
  expect(parseQuiz('Here: {"questions": [{"q": "Why <b>seal</b>?", "a": "To stop water."}, {"q": "", "a": "x"}]}')).toEqual([{ q: "Why seal?", a: "To stop water." }]);
  expect(() => parseQuiz("no")).toThrow();
  expect(() => parseQuiz('{"questions": []}')).toThrow();
});

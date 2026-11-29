import { expect, test } from "bun:test";
import { cardProps } from "../web/lib/boardDetails";

test("a card shows a note's own properties, not its type, tags or look", () => {
  expect(cardProps({ type: "Person", tags: ["a"], icon: "🙂", role: "Builder", phone: 123, done: false })).toEqual([
    { name: "role", value: "Builder" },
    { name: "phone", value: "123" },
    { name: "done", value: "no" },
  ]);
});

test("links lose their brackets, lists are joined, and empty or nested values are left out", () => {
  expect(cardProps({ owner: "[[People/Ann|Ann]]", parts: ["[[Sink]]", "Tap"], empty: "", nested: { a: 1 }, none: null })).toEqual([
    { name: "owner", value: "Ann" },
    { name: "parts", value: "Sink, Tap" },
  ]);
});

test("at most four, and a long value is cut short", () => {
  const p = cardProps({ a: "1", b: "2", c: "3", d: "x".repeat(80), e: "5" });
  expect(p.map((x) => x.name)).toEqual(["a", "b", "c", "d"]);
  expect(p[3]!.value.length).toBe(60);
  expect(cardProps(null)).toEqual([]);
});

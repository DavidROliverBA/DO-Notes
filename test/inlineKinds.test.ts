import { expect, test } from "bun:test";
import { findInlineKinds, inlineRelations, kindsInLine, setLinkKind } from "../src/inlineKinds";

const to = (name: string) => (t: string) => t.toLowerCase() === name.toLowerCase();

test("a kind in a sentence, in either bracket", () => {
  expect(inlineRelations("The budget (supports:: [[Survey]]) and [depends-on:: [[Quote|the quote]]].")).toEqual({ supports: ["[[Survey]]"], "depends-on": ["[[Quote]]"] });
});

test("a kind on a line of its own, a list item, and several links", () => {
  const md = "supports:: [[Survey]], [[Quote]]\n\n- **Depends on**:: [[Roof]]\n> part-of:: [[House]]";
  expect(inlineRelations(md)).toEqual({ supports: ["[[Survey]]", "[[Quote]]"], "Depends on": ["[[Roof]]"], "part-of": ["[[House]]"] });
});

test("only a value that is all links counts", () => {
  expect(inlineRelations("rating:: 5\nsee:: [[A]] and more\n(due:: 2026-01-01)\nshows:: ![[Picture.png]]")).toEqual({});
});

test("properties, code and names that aren't relations are left out", () => {
  const md = "---\nsupports: \"[[Old]]\"\n---\n`(supports:: [[Code]])`\n\n```\nsupports:: [[Fenced]]\n```\ntype:: [[Thing]]\ntags:: [[X]]\n(supports:: [[Real]])";
  expect(inlineRelations(md)).toEqual({ supports: ["[[Real]]"] });
});

test("spellings of one kind gather under the first", () => {
  expect(inlineRelations("(Depends on:: [[A]])\n(depends-on:: [[B]])\n(depends-on:: [[A]])")).toEqual({ "Depends on": ["[[A]]", "[[B]]"] });
});

test("unmatched brackets aren't a kind", () => {
  expect(kindsInLine("(supports:: [[A]]]")).toEqual([]);
});

test("offsets point at the key and the links", () => {
  const md = "---\na: 1\n---\nSee (supports:: [[Survey]]).";
  const [k] = findInlineKinds(md);
  expect(md.slice(k!.from, k!.to)).toBe("(supports:: [[Survey]])");
  expect(md.slice(k!.keyFrom, k!.keyTo)).toBe("supports");
  expect(md.slice(k!.linksFrom, k!.linksTo)).toBe("[[Survey]]");
  expect(md.slice(k!.links[0]!.from, k!.links[0]!.to)).toBe("[[Survey]]");
});

test("give a plain link a kind", () => {
  expect(setLinkKind("See [[Survey]] and [[Survey]].", to("survey"), null, "supports")).toBe("See (supports:: [[Survey]]) and [[Survey]].");
  // An embed, code and the properties are passed over.
  expect(setLinkKind("---\nx: \"[[Survey]]\"\n---\n![[Survey]] `[[Survey]]` [[Survey|it]]", to("survey"), null, "supports")).toBe("---\nx: \"[[Survey]]\"\n---\n![[Survey]] `[[Survey]]` (supports:: [[Survey|it]])");
});

test("no link in the text: a line at the end, if a link is given", () => {
  expect(setLinkKind("Words.\n", to("survey"), null, "supports")).toBeNull();
  expect(setLinkKind("Words.\n", to("survey"), null, "supports", "[[Survey]]")).toBe("Words.\n\nsupports:: [[Survey]]\n");
  expect(setLinkKind("", to("survey"), null, "supports", "[[Survey]]")).toBe("supports:: [[Survey]]\n");
});

test("said already: nothing to do", () => {
  expect(setLinkKind("(supports:: [[Survey]]) and [[Survey]]", to("survey"), null, "supports", "[[Survey]]")).toBeNull();
});

test("change a kind", () => {
  expect(setLinkKind("See (supports:: [[Survey]]).", to("survey"), "supports", "contradicts")).toBe("See (contradicts:: [[Survey]]).");
  expect(setLinkKind("supports:: [[Survey]]", to("survey"), "Supports", "contradicts")).toBe("contradicts:: [[Survey]]");
});

test("take a kind off: the link stays", () => {
  expect(setLinkKind("See (supports:: [[Survey]]).", to("survey"), "supports", null)).toBe("See [[Survey]].");
  expect(setLinkKind("- supports:: [[Survey]]", to("survey"), "supports", null)).toBe("- [[Survey]]");
  expect(setLinkKind("See (supports:: [[Survey]], [[Quote]]).", to("survey"), "supports", null)).toBe("See (supports:: [[Quote]]) [[Survey]].");
  expect(setLinkKind("supports:: [[Survey]], [[Quote]]", to("quote"), "supports", null)).toBe("supports:: [[Survey]]\n[[Quote]]");
  expect(setLinkKind("See [[Survey]].", to("survey"), "supports", null)).toBeNull();
});

test("taking back an added line removes the line", () => {
  const added = setLinkKind("Words.\n", to("survey"), null, "supports", "[[Survey]]")!;
  expect(setLinkKind(added, to("survey"), "supports", null, undefined, true)).toBe("Words.\n");
  // In a sentence, or with more on the line, only the kind comes off.
  expect(setLinkKind("See (supports:: [[Survey]]).", to("survey"), "supports", null, undefined, true)).toBe("See [[Survey]].");
});

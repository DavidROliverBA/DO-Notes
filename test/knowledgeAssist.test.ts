// The knowledge fields (F44 step 3): where an agent's relationship goes, and a note's trust level. No database needed.

import { expect, test } from "bun:test";
import { withRelationship } from "../src/knowledgeAssist";
import { parseFrontmatter } from "../src/markdown";
import { contentHash, humanActor, modelActor, trustOf, verifications, withoutLastVerified, withVerified } from "../src/trust";

test("an agent's relationship goes on the link in the text when there is one, else a property", () => {
  const to = (name: string) => (t: string) => t.toLowerCase() === name;
  expect(withRelationship("See [[Survey]].\n", "supports", "[[Survey]]", to("survey"), undefined)).toBe("See (supports:: [[Survey]]).\n");
  expect(withRelationship("Words.\n", "supports", "[[Survey]]", to("survey"), undefined)).toBe("---\nsupports: \"[[Survey]]\"\n---\nWords.\n");
  expect(withRelationship("Words.\n", "supports", "[[Survey]]", to("survey"), true)).toBe("Words.\n\nsupports:: [[Survey]]\n");
  expect(withRelationship("See [[Survey]].\n", "supports", "[[Survey]]", to("survey"), false)).toBe("---\nsupports: \"[[Survey]]\"\n---\nSee [[Survey]].\n");
  // Another under the same kind joins it; one said already, in either form, changes nothing.
  expect(parseFrontmatter(withRelationship('---\nsupports: "[[Quote]]"\n---\nWords.\n', "supports", "[[Survey]]", to("survey"), false)!).data.supports).toEqual(["[[Quote]]", "[[Survey]]"]);
  expect(withRelationship('---\nSupports: "[[Survey]]"\n---\nSee [[Survey]].\n', "supports", "[[Survey]]", to("survey"), undefined)).toBeNull();
  expect(withRelationship("See (supports:: [[Survey]]).\n", "supports", "[[Survey]]", to("survey"), false)).toBeNull();
});

test("trust: unverified, checked by an assistant, reviewed by a person; changed when the text does", () => {
  const md = "---\ntype: Fact\n---\n# Boiler\n\nA 2019 combi.\n";
  expect(trustOf(md, null)).toEqual({ tier: "unverified", by: null, at: null, changed: false });
  const hash = contentHash(md);
  const checked = withVerified(md, modelActor("anthropic", "claude-haiku-5-5"), "2026-11-23T10:00:00Z");
  // Marking it doesn't change what it says.
  expect(contentHash(checked)).toBe(hash);
  // Nor does being given an id.
  expect(contentHash(md.replace("type: Fact", "id: boiler\ntype: Fact"))).toBe(hash);
  expect(trustOf(checked, hash)).toEqual({ tier: "machine-confirmed", by: "anthropic/claude-haiku-5-5", at: "2026-11-23T10:00:00Z", changed: false });
  const reviewed = withVerified(checked, humanActor({ id: 3, name: "Alice Example" }), "2026-11-23T11:00:00Z");
  expect(verifications(parseFrontmatter(reviewed).data)).toEqual([
    { by: "anthropic/claude-haiku-5-5", at: "2026-11-23T10:00:00Z" },
    { by: "human:alice-example", at: "2026-11-23T11:00:00Z" },
  ]);
  expect(trustOf(reviewed, hash)).toMatchObject({ tier: "human-reviewed", by: "human:alice-example", changed: false });
  // Changed since: no mark covers the new text, so it reads as unverified (OKF v0.3 §5.3).
  expect(trustOf(reviewed.replace("2019", "2021"), hash)).toMatchObject({ tier: "unverified", by: "human:alice-example", changed: true });
  expect(trustOf(reviewed.replace("type: Fact", "type: Fact\nstatus: draft"), hash).changed).toBe(true);
  // With no hash kept (typed by hand, or imported), it isn't called changed.
  expect(trustOf(reviewed.replace("2019", "2021"), null).changed).toBe(false);
  // A single map stands for a list of one; Undo takes the last event, then the property.
  expect(trustOf("---\nverified:\n  by: human:sam\n  at: 2026-01-01\n---\nX\n", null)).toMatchObject({ tier: "human-reviewed", by: "human:sam" });
  expect(withoutLastVerified(reviewed)).toBe(checked);
  expect(withoutLastVerified(checked)).toBe(md);
});

test("trust counts only current marks (OKF v0.3 §5.3)", () => {
  const md = "---\ntype: Fact\n---\nA 2019 combi.\n";
  const hash = contentHash(md);
  const both = withVerified(withVerified(md, "human:alice-example", "2026-11-01T09:00:00Z"), "anthropic/claude-haiku-5-5", "2026-11-23T10:00:00Z");
  // The text changed between the two marks: only the later one covers it.
  expect(trustOf(both, hash, "2026-11-23T10:00:00Z").tier).toBe("machine-confirmed");
  // Unchanged since the first mark: both count.
  expect(trustOf(both, hash, new Date("2026-11-01T09:00:00Z")).tier).toBe("human-reviewed");
  // A note's own `generated.at` (an imported bundle's) does the same.
  const imported = both.replace("type: Fact", 'type: Fact\ngenerated: { by: "tool/1", at: "2026-11-10T00:00:00Z" }');
  expect(trustOf(imported, null).tier).toBe("machine-confirmed");
  // An event with no `at` is ignored; a date-time with no offset is UTC, never local time.
  expect(trustOf("---\nverified:\n  by: human:sam\n---\nX\n", null).tier).toBe("unverified");
  const naive = '---\ngenerated: { by: "tool/1", at: "2026-01-01T10:00:00Z" }\nverified:\n  by: human:sam\n  at: "2026-01-01T10:30:00"\n---\nX\n';
  expect(trustOf(naive, null).tier).toBe("human-reviewed");
});

test("a model is named producer/version", () => {
  expect(modelActor("relaxai", "DeepSeek V3.1")).toBe("relaxai/DeepSeek-V3.1");
  expect(modelActor("compatible", "mistral/small-3")).toBe("mistral/small-3");
  expect(modelActor("agent", "  ")).toBe("agent/unknown");
  expect(humanActor({ id: 9, name: "!!!" })).toBe("human:user-9");
});

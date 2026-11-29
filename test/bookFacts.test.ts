// A chapter's facts (F45 step 2, src/bookFacts.ts): which facts a Chapter type gives, what an
// offered value is cleaned to, and which facts a second filling-in may overwrite. Pure.

import { describe, expect, test } from "bun:test";
import { applyFacts, type Candidate, cleanFacts, type Fact, factsOf, sameValue, stateOf, textHash } from "../src/bookFacts";
import { PACKS } from "../src/bookPacks";

const chapter = (genre: "fiction" | "nonfiction") => PACKS[genre].types.find((t) => t.name === "Chapter")!.shape;
const cast: Record<string, Candidate[]> = {
  character: [
    { id: 1, title: "Jonty", aliases: [], about: "" },
    { id: 2, title: "Tam", aliases: ["Tamsin"], about: "" },
  ],
};

describe("a chapter's facts", () => {
  test("come from the Chapter type: the description, then its own properties, never the other knowledge fields", () => {
    expect(factsOf(chapter("fiction")).map((f) => `${f.name}:${f.kind}${f.many ? "*" : ""}`)).toEqual(["description:text", "pov:relation", "when:text", "where:relation*", "characters:relation*", "threads:relation*"]);
    expect(factsOf(chapter("nonfiction")).map((f) => f.name)).toEqual(["description", "claim", "concepts", "arguments"]);
    // A property the author added is a fact too; numbers, dates and tick boxes are left to them.
    expect(factsOf({ properties: [{ name: "mood", kind: "select", options: ["Light", "Dark"] }, { name: "words", kind: "number" }, { name: "done", kind: "checkbox" }, { name: "status", kind: "select", options: ["draft"] }] }).map((f) => f.name)).toEqual(["description", "mood"]);
    expect(factsOf(undefined)).toEqual([{ name: "description", kind: "text" }]);
  });

  test("an offered value is cleaned: a note by number or name, a choice by name, text to a plain line", () => {
    const facts: Fact[] = [...factsOf(chapter("fiction")), { name: "mood", kind: "select", options: ["Light", "Dark"] }, { name: "motifs", kind: "list" }];
    const out = cleanFacts(
      { Description: "She <b>runs</b>.\nThen [[stops]].", pov: "tamsin", characters: [2, "[[Jonty]]", "TAM", "Old [Mara]", 7, null, { x: 1 }], where: [], threads: null, mood: "dark", motifs: ["water", "water", " [light](http://x) "], other: "dropped" },
      facts,
      cast,
    );
    expect(out).toEqual({ description: "She runs. Then stops.", pov: "[[Tam]]", characters: ["[[Tam]]", "[[Jonty]]", "[[Old Mara]]"], where: null, threads: null, mood: "Dark", motifs: ["water", "light"] });
    expect("when" in out).toBe(false); // not offered: left alone
    expect(cleanFacts({ mood: "Stormy" }, facts, cast)).toEqual({}); // not one of the choices: nothing is written
    expect(cleanFacts({ pov: ["Tam", "Jonty"] }, facts, cast)).toEqual({ pov: "[[Tam]]" }); // one only
  });

  test("a fact is written when it's empty or still as it was filled in; one the person changed is kept", () => {
    const facts = factsOf(chapter("fiction"));
    const md = "---\ntype: Chapter\nwhen: At dawn\n---\n# One\n\nText.\n";
    const first = applyFacts(md, facts, { description: "It begins.", when: "At dusk", characters: ["[[Tam]]"], threads: null }, undefined);
    expect(first.written).toEqual(["description", "characters"]);
    expect(first.kept).toEqual(["when"]);
    expect(first.after).toBe('---\ntype: Chapter\nwhen: At dawn\ndescription: It begins.\ncharacters:\n  - "[[Tam]]"\n---\n# One\n\nText.\n');
    expect(first.wrote).toEqual({ description: "It begins.", characters: ["[[Tam]]"], threads: null });
    // The person changes the description; the cast is as it was filled in, so it may change.
    const edited = first.after.replace("It begins.", "My own words.");
    const second = applyFacts(edited, facts, { description: "It begins again.", characters: ["[[Jonty]]"], threads: ["[[The signal]]"] }, first.wrote);
    expect(second.kept).toEqual(["description"]);
    expect(second.written).toEqual(["characters", "threads"]);
    expect(second.after).toContain("description: My own words.");
    expect(second.after).toContain('characters:\n  - "[[Jonty]]"');
    expect(second.wrote).toEqual({ characters: ["[[Jonty]]"], threads: ["[[The signal]]"] });
    // Found nothing this time: what was filled in before is taken away, what the person wrote stays.
    const third = applyFacts(second.after, facts, { characters: null, when: null }, second.wrote);
    expect(third.written).toEqual(["characters"]);
    expect(third.kept).toEqual(["when"]);
    expect(third.after).not.toContain("characters:");
    // The same again changes nothing.
    expect(applyFacts(first.after, facts, { description: "It begins." }, first.wrote)).toMatchObject({ written: [], kept: [], after: first.after });
  });

  test("one link and a list of one are the same value; the text's hash ignores properties", () => {
    expect(sameValue("[[Tam]]", ["[[Tam]]"])).toBe(true);
    expect(sameValue(null, [])).toBe(true);
    expect(sameValue(["a", "b"], ["b", "a"])).toBe(false);
    const a = "---\ntype: Chapter\n---\n# One\n\nText.\n";
    const b = "---\ntype: Chapter\ndescription: Something.\n---\n# One\n\nText.\n\n";
    expect(textHash(a)).toBe(textHash(b));
    expect(textHash(a)).not.toBe(textHash(a.replace("Text.", "Other.")));
    expect(stateOf(null, a)).toBe("none");
    expect(stateOf({ hash: textHash(a), at: "", by: "", wrote: {} }, b)).toBe("current");
    expect(stateOf({ hash: textHash(a), at: "", by: "", wrote: {} }, b.replace("Text.", "More."))).toBe("stale");
  });
});

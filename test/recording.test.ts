// A Kokoro recording (F47) is named in the note's `recording` property, which plays it.
import { describe, expect, test } from "bun:test";
import { withRecording } from "../web/lib/frontmatter";
import { audioLink } from "../web/lib/render";

const LINK = "Listen/My note.m4a";

describe("withRecording", () => {
  test("adds the property to a note's properties", () => {
    expect(withRecording("---\nstatus: draft\n---\nText.\n", LINK)).toBe('---\nstatus: draft\nrecording: "[[Listen/My note.m4a]]"\n---\nText.\n');
  });
  test("gives a note without properties some", () => {
    expect(withRecording("Text.\n", LINK)).toBe('---\nrecording: "[[Listen/My note.m4a]]"\n---\nText.\n');
  });
  test("recording again changes nothing", () => {
    const once = withRecording("---\nstatus: draft\n---\nText.\n", LINK);
    expect(withRecording(once, LINK)).toBe(once);
  });
  test("an earlier recording's player at the top of the text moves into the properties", () => {
    expect(withRecording("---\nstatus: draft\n---\n![[Listen/My note.m4a]]\n\nText.\n", LINK)).toBe('---\nstatus: draft\nrecording: "[[Listen/My note.m4a]]"\n---\nText.\n');
  });
  test("a player put elsewhere in the text by hand stays", () => {
    const text = "---\nstatus: draft\n---\nText.\n\n![[Listen/My note.m4a]]\n";
    expect(withRecording(text, LINK)).toContain("Text.\n\n![[Listen/My note.m4a]]\n");
  });
});

describe("audioLink", () => {
  test("one link to an audio file", () => {
    expect(audioLink("[[Listen/My note.m4a]]")).toBe(LINK);
    expect(audioLink("[[a.mp3|Interview]]")).toBe("a.mp3");
  });
  test("anything else isn't", () => {
    for (const v of ["[[Some note]]", "Listen/My note.m4a", "[[a.m4a]] and [[b.m4a]]", ["[[a.m4a]]"], 3, null]) expect(audioLink(v)).toBeNull();
  });
});

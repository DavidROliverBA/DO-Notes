import { describe, expect, test } from "bun:test";
import { pieces, wav } from "../agent-helper/do-notes-speak";

describe("the Kokoro speaker (F47)", () => {
  test("a long sentence is read in pieces Kokoro takes whole: at a comma, else a space", () => {
    expect(pieces("Short.")).toEqual(["Short."]);
    const long = `${"word ".repeat(40).trim()}, ${"more ".repeat(40).trim()}, ${"end ".repeat(20).trim()}.`;
    const p = pieces(long);
    expect(p.every((x) => x.length <= 300)).toBe(true);
    expect(p[0]!.endsWith(",")).toBe(true);
    expect(p.join(" ")).toBe(long);
    const noCommas = "a".repeat(10) + " " + "b ".repeat(200).trim();
    expect(pieces(noCommas).every((x) => x.length <= 300)).toBe(true);
  });

  test("audio as 16-bit mono WAV at 24 kHz", () => {
    const w = wav([new Float32Array([0, 1, -1]), new Float32Array([0.5])]);
    const v = new DataView(w.buffer);
    expect(new TextDecoder().decode(w.subarray(0, 4))).toBe("RIFF");
    expect(v.getUint32(24, true)).toBe(24000);
    expect(v.getUint32(40, true)).toBe(8);
    expect([v.getInt16(44, true), v.getInt16(46, true), v.getInt16(48, true)]).toEqual([0, 32767, -32767]);
  });
});

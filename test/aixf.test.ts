// AI-XF (F9): ids, the canonical form and the mapping between relations and typed links.

import { describe, expect, test } from "bun:test";
import { ID_RE, idFor, isUntitled, kebabId } from "../src/aixfId";

describe("ids", () => {
  test("lowercase words joined by -, accents and symbols dropped", () => {
    expect(kebabId("Kitchen extension")).toBe("kitchen-extension");
    expect(kebabId("Café table & chairs")).toBe("cafe-table-and-chairs");
    expect(kebabId("  2026-10-31 Roof: quote #2!  ")).toBe("2026-10-31-roof-quote-2");
    expect(kebabId("Unicode — naïve façade")).toBe("unicode-naive-facade");
    for (const t of ["Kitchen extension", "日本の庭", "Café", "a/b\\c", "--x--"]) expect(idFor(t, new Set())).toMatch(ID_RE);
  });

  test("taken ids get -2, -3; a title with no Latin letters gets a stable hash", () => {
    expect(idFor("Plan", new Set(["plan"]))).toBe("plan-2");
    expect(idFor("Plan", new Set(["plan", "plan-2"]))).toBe("plan-3");
    expect(idFor("日本の庭", new Set())).toMatch(/^note-[0-9a-f]{6}$/);
    expect(idFor("日本の庭", new Set())).toBe(idFor("日本の庭", new Set()));
    expect(idFor("日本の庭", new Set())).not.toBe(idFor("مرحبا", new Set()));
  });

  test("Untitled notes wait to be named", () => {
    expect(isUntitled("Untitled")).toBe(true);
    expect(isUntitled("Untitled 3")).toBe(true);
    expect(isUntitled("Untitled thoughts")).toBe(false);
  });
});

describe("OKF v0.3 paths", () => {
  test("a bundle path goes out percent-encoded, brackets too (OKF v0.3 §6)", async () => {
    const { encodePath } = await import("../src/aixf");
    expect(encodePath("../People/Sam Okafor.md")).toBe("../People/Sam%20Okafor.md");
    expect(encodePath("Edge cases/Unicode — naïve façade.md")).toBe("Edge%20cases/Unicode%20%E2%80%94%20na%C3%AFve%20fa%C3%A7ade.md");
    expect(encodePath("Plan (old).md")).toBe("Plan%20%28old%29.md");
    expect(decodeURIComponent(encodePath("a b/c (d).md").split("/")[1]!)).toBe("c (d).md");
  });

  test("a bundle coming in: `/` and encoded paths resolve, and superseded_by becomes a [[link]]", async () => {
    const { readBundle } = await import("../src/aixfImport");
    const { parseFrontmatter } = await import("../src/markdown");
    const u8 = (s: string) => new TextEncoder().encode(s);
    const items = [
      { path: "index.md", data: u8('---\nokf_version: "0.3"\n---\n\n* [New](New%20plan.md)\n') },
      { path: "New plan.md", data: u8("---\ntype: Note\nid: new-plan\n---\nNew.\n") },
      { path: "Old/Plan.md", data: u8("---\ntype: Note\nid: plan\nstatus: deprecated\nsuperseded_by: ../New%20plan.md\nlinks:\n  - rel: depends-on\n    to: /New%20plan.md\n---\nOld.\n") },
    ];
    const b = readBundle(items, "");
    const out = b.convert("Old/Plan.md", new TextDecoder().decode(items[2]!.data));
    const fm = parseFrontmatter(out).data as Record<string, unknown>;
    expect(fm.superseded_by).toBe("[[New plan]]");
    expect(fm["depends-on"]).toBe("[[New plan]]");
    expect(b.report.unresolved).toBe(0);
  });
});

// Day One import (F24 release 2, src/dayone.ts): turning its entries into journal entries.
// The e2e test imports a whole export; these check the text, the times and the zip reading.

import { describe, expect, test } from "bun:test";
import { strToU8, zipSync } from "fflate";
import { entryMarkdown, fromJourney, localWhen, readExport } from "../src/dayone";

describe("Day One entries", () => {
  test("titles turn bold, escapes go, tags follow, attachments embed or drop", () => {
    const text = "# Church Norton\nWalked 3\\.5 miles \\- lovely\\! Mr\\. Smith\\'s dog\\_name\n\n\n![](dayone-moment://AB12)\n![](dayone-moment:/video/CD34)\n";
    expect(entryMarkdown({ uuid: "1", creationDate: "", text, tags: ["Sunday Lunch", "walks"] }, new Map([["AB12", "attachments/Day One/x.jpeg"]]))).toBe(
      "**Church Norton**\nWalked 3.5 miles - lovely! Mr. Smith\\'s dog_name\n\n![[attachments/Day One/x.jpeg]]\n\n#Sunday-Lunch #walks",
    );
    expect(entryMarkdown({ uuid: "2", creationDate: "", text: "\n" })).toBe("");
    expect(entryMarkdown({ uuid: "3", creationDate: "", text: "", tags: ["x"] })).toBe(""); // tags alone aren't an entry
  });

  test("the time is where the entry was written", () => {
    expect(localWhen("2019-07-14T23:30:00Z", "Europe/London")).toEqual({ day: "2019-07-15", time: "00:30" });
    expect(localWhen("2019-07-14T23:30:00Z", "America/Los_Angeles")).toEqual({ day: "2019-07-14", time: "16:30" });
    expect(localWhen("2019-01-14T09:05:00Z", "Not/AZone")).toEqual({ day: "2019-01-14", time: "09:05" }); // the server's zone (London, winter)
    expect(localWhen("nonsense")).toBeNull();
  });

  test("a zip of journals: every journal's entries, media matched by md5, junk refused", () => {
    const md5 = "0123456789abcdef0123456789abcdef";
    const zip = zipSync({
      "Journal.json": strToU8(JSON.stringify({ metadata: { version: "1.0" }, entries: [{ uuid: "a", creationDate: "2020-01-01T10:00:00Z", text: "One ![](dayone-moment://P1)", photos: [{ identifier: "P1", md5, type: "jpeg" }] }] })),
      "Travel.json": strToU8(JSON.stringify({ entries: [{ uuid: "b", creationDate: "2020-01-02T10:00:00Z", text: "Two" }] })),
      [`photos/${md5}.jpeg`]: new Uint8Array([1, 2, 3]),
    });
    const r = readExport("export.zip", zip);
    expect(r.entries.map((e) => e.uuid).sort()).toEqual(["a", "b"]);
    expect(r.files.get("P1")?.name).toBe(`${md5}.jpeg`);
    expect(() => readExport("x.zip", new Uint8Array([1, 2, 3]))).toThrow("isn't a zip");
    expect(() => readExport("x.zip", zipSync({ "notes.md": strToU8("# hi") }))).toThrow("No Day One or Journey entries");
  });
});

describe("Journey entries", () => {
  test("HTML becomes Markdown, photos follow the text, the time is in its own zone", () => {
    const e = fromJourney({ id: "j1", date_journal: Date.UTC(2021, 5, 1, 22, 15), timezone: "Europe/London", text: "<p>Walked to the <b>beach</b>.</p><ul><li>Sun</li><li>#sea</li></ul><script>x()</script>", tags: ["Walks"], photos: ["1622585700000-ab_cd.jpg"] });
    expect(e.creationDate).toBe("2021-06-01T22:15:00.000Z");
    expect(localWhen(e.creationDate, e.timeZone)).toEqual({ day: "2021-06-01", time: "23:15" });
    const md = entryMarkdown(e, new Map([["journey-1622585700000-ab-cd", "attachments/Journey/1622585700000-ab_cd.jpg"]]));
    expect(md).toBe("Walked to the **beach**.\n\n- Sun\n- #sea\n\n![[attachments/Journey/1622585700000-ab_cd.jpg]]\n\n#Walks");
    // Older entries are Markdown already, and an entry with no time zone uses the server's.
    expect(fromJourney({ date_journal: 0, text: "Plain *words*" })).toMatchObject({ text: "Plain *words*", timeZone: undefined });
  });

  test("a zip of Journey entries, each with its photos beside it", () => {
    const zip = zipSync({
      "1622585700000-3fd2.json": strToU8(JSON.stringify({ id: "1622585700000-3fd2", date_journal: 1622585700000, timezone: "Europe/London", text: "<p>One</p>", photos: ["p1.jpg", "missing.jpg"], tags: [] })),
      "1622672100000-9ab1.json": strToU8(JSON.stringify({ id: "1622672100000-9ab1", date_journal: 1622672100000, timezone: "", text: "Two" })),
      "p1.jpg": new Uint8Array([1, 2, 3]),
    });
    const r = readExport("journey-export.zip", zip);
    expect(r.source).toBe("Journey");
    expect(r.entries.map((e) => e.uuid).sort()).toEqual(["1622585700000-3fd2", "1622672100000-9ab1"]);
    expect(r.files.get("journey-p1")?.name).toBe("p1.jpg");
    expect(r.files.has("journey-missing")).toBe(false);
    expect(readExport("export.zip", zipSync({ "J.json": strToU8(JSON.stringify({ entries: [{ uuid: "a", creationDate: "2020-01-01T10:00:00Z", text: "x" }] })) })).source).toBe("Day One");
  });
});

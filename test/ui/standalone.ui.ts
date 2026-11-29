// The standalone HTML file (standalone/): builds it, serves it, and drives it in Chrome against a
// folder in the browser's private file system (standing in for a folder picked from disk), then
// with files picked the way Safari and Firefox open them. Needs no database.
// Run: bun test --timeout 30000 ./test/ui/standalone.ui.ts

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer, { type Browser, type KeyInput, type Page } from "puppeteer-core";
import { CHROME_ARGS, chromePath } from "./chrome";
import { MOD } from "./keys";

const ROOT = join(import.meta.dir, "..", "..");
const PORT = 3480;
let browser: Browser;
let server: ReturnType<typeof Bun.serve>;
let page: Page;

const FILES: Record<string, string> = {
  "Welcome.md": "# Welcome\n\nSee [[Projects/Plan]] and [[Ideas]]. #start\n\n![[attachments/dot.svg]]\n",
  "Projects/Plan.md": "---\nstatus: active\n---\n# Plan\n\n- [ ] first step\n\nBack to [[Welcome]].\n",
  "Diagram.md": "# Diagram\n\n```mermaid\nflowchart LR\n  A[Start] --> B[Welcome]\n  class B internal-link\n```\n\n```mermaid\nnot a diagram\n```\n\nAfter.\n",
  "Board.md": '# Board\n\nOpen: `$= dv.pages("").where(p => p.status == "active").length`\n\n```dataview\nTABLE status AS "Status"\nFROM "Projects"\n```\n\n```dataview\nTASK FROM "Projects"\n```\n',
  "Log.md": '# Log\n\n```dataview\nCALENDAR date FROM "Logbook"\n```\n',
  "Logbook/Kickoff.md": "---\ndate: 2026-03-03\n---\nStarted.\n",
  "Logbook/Review.md": "---\ndate: 2026-03-10\n---\nReviewed.\n",
  "Script.md": '# Script\n\n```dataviewjs\nconst ps = dv.pages(\'"Logbook"\').sort((p) => p.date);\ndv.table(["Note", "Day"], ps.map((p) => [p.file.link, p.date.toFormat("d LLL")]));\ndv.taskList(dv.pages(\'"Projects"\').file.tasks);\nlet net = "open";\ntry { await fetch("https://example.com/"); } catch (e) { net = "blocked"; }\nlet cookie = "readable";\ntry { document.cookie; } catch (e) { cookie = "blocked"; }\nlet top = "reachable";\ntry { parent.document.title; } catch (e) { top = "blocked"; }\ndv.paragraph(`network ${net}, cookies ${cookie}, app ${top}`);\n```\n',
  "Chores.md": "# Chores\n\n- [ ] water the beans 📅 2026-11-01\n",
  "Templates/Meeting.md": "# {{title}}\n\nNotes from {{date}}.\n",
  "attachments/dot.svg": '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><circle cx="5" cy="5" r="5"/></svg>',
};

beforeAll(async () => {
  const build = Bun.spawnSync(["bun", join(ROOT, "standalone", "build.ts")]);
  if (build.exitCode !== 0) throw new Error(build.stderr.toString());
  const html = Bun.file(join(ROOT, "standalone", "dist", "commonplace.html"));
  server = Bun.serve({ port: PORT, fetch: () => new Response(html, { headers: { "Content-Type": "text/html" } }) });
  browser = await puppeteer.launch({ executablePath: chromePath(), headless: true, args: CHROME_ARGS });
});
afterAll(async () => {
  await browser?.close();
  server?.stop(true);
});

/** Fill the private file system with FILES and make the folder picker return it. */
async function freshFolder(p: Page, files: Record<string, string> = FILES) {
  await p.evaluate(async (files) => {
    const root = await navigator.storage.getDirectory();
    for await (const name of (root as any).keys()) await root.removeEntry(name, { recursive: true });
    for (const [path, text] of Object.entries(files)) {
      const parts = path.split("/");
      let d = root;
      for (const part of parts.slice(0, -1)) d = await d.getDirectoryHandle(part, { create: true });
      const w = await (await d.getFileHandle(parts.at(-1)!, { create: true })).createWritable();
      await w.write(text);
      await w.close();
    }
    (window as any).showDirectoryPicker = async () => root;
  }, files);
}

const readFile = (p: Page, path: string) =>
  p.evaluate(async (path) => {
    const parts = path.split("/");
    let d = await navigator.storage.getDirectory();
    for (const part of parts.slice(0, -1)) d = await d.getDirectoryHandle(part);
    return (await (await d.getFileHandle(parts.at(-1)!)).getFile()).text();
  }, path);

/** Wait for `check` to hold, asking again every 100 ms (up to 5 s). */
async function until(check: () => Promise<boolean>) {
  for (let i = 0; i < 50; i++) {
    if (await check()) return;
    await Bun.sleep(100);
  }
  throw new Error("Timed out waiting");
}

const press = async (p: Page, key: KeyInput) => {
  await p.keyboard.down(MOD);
  await p.keyboard.press(key);
  await p.keyboard.up(MOD);
};

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const clickText = (p: Page, selector: string, text: string) =>
  p.evaluate(
    (selector, text) => {
      const el = [...document.querySelectorAll<HTMLElement>(selector)].find((e) => e.textContent?.trim().includes(text));
      if (!el) throw new Error(`No ${selector} with ${text}`);
      el.click();
    },
    selector,
    text,
  );

describe("standalone, with a folder", () => {
  beforeAll(async () => {
    page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(`http://localhost:${PORT}/`);
    await page.waitForSelector(".login-card");
    await freshFolder(page);
    await clickText(page, ".login-card button", "Open a folder");
    await page.waitForSelector(".sidebar .tree-row.note");
  });

  test("lists the notes and opens one", async () => {
    // The last changed note opens, with its folder.
    const rows = await page.$$eval(".tree-row", (r) => r.map((x) => x.textContent?.trim()));
    expect(rows).toContain("Projects");
    expect(rows).toContain("Welcome");
    await clickText(page, ".tree-row.note", "Welcome");
    await page.waitForSelector(".note-title");
    expect(await page.$eval(".note-title", (e) => e.textContent)).toBe("Welcome");
  });

  test("Live Preview shows the image from the folder", async () => {
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>(".cm-content img")].some((i) => i.src.startsWith("blob:") && i.naturalWidth > 0));
  });

  test("a wikilink opens its note, and backlinks show", async () => {
    await page.click(".cm-lp-link[data-target='Projects/Plan']");
    await page.waitForFunction(() => document.querySelector(".note-title")?.textContent === "Plan");
    const backlinks = await page.$$eval(".right-panel .link-list button", (b) => b.map((x) => x.textContent));
    expect(backlinks).toContain("Welcome");
  });

  test("typing is written to the file", async () => {
    await page.click(".cm-content");
    await page.keyboard.down(MOD);
    await page.keyboard.press("End");
    await page.keyboard.up(MOD);
    await page.keyboard.type("\nAdded line.");
    await page.waitForFunction(() => document.querySelector(".standalone-foot")?.textContent?.includes("Saved to the folder"));
    expect(await readFile(page, "Projects/Plan.md")).toContain("Added line.");
  });

  test("an unresolved link makes the note in the same folder", async () => {
    await clickText(page, ".tree-row.note", "Welcome");
    await page.waitForFunction(() => document.querySelector(".note-title")?.textContent === "Welcome");
    await page.click(".cm-lp-link[data-target='Ideas']");
    await page.waitForFunction(() => document.querySelector(".note-title")?.textContent === "Ideas");
    expect(await readFile(page, "Ideas.md")).toBe("");
  });

  test("reading view renders, and a task ticks in the file", async () => {
    await clickText(page, ".tree-row.note", "Plan");
    await page.waitForFunction(() => document.querySelector(".note-title")?.textContent === "Plan");
    await page.click("button[aria-label='Reading view']");
    await page.waitForSelector(".preview input.task");
    await page.click(".preview input.task");
    await page.waitForFunction(() => document.querySelector(".standalone-foot")?.textContent?.includes("Saved to the folder"));
    await page.waitForFunction(() => (document.querySelector(".preview input.task") as HTMLInputElement | null)?.checked);
    expect(await readFile(page, "Projects/Plan.md")).toContain("- [x] first step");
    await page.click("button[aria-label='Live preview']");
  });

  test("search finds text and tags", async () => {
    await clickText(page, ".tabs button", "Search");
    await page.type(".search-panel input", "#start");
    await page.waitForSelector(".search-results a");
    expect(await page.$$eval(".search-results .hit-title", (h) => h.map((x) => x.textContent))).toEqual(["Welcome"]);
    await clickText(page, ".tabs button", "Files");
  });

  test("rename moves the file", async () => {
    await page.click(".title-button");
    await page.waitForSelector(".title-input");
    await page.$eval(".title-input", (i) => ((i as HTMLInputElement).value = ""));
    await page.type(".title-input", "Roadmap");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector(".note-title")?.textContent === "Roadmap");
    expect(await readFile(page, "Projects/Roadmap.md")).toContain("# Plan");
    expect(await readFile(page, "Projects/Plan.md").catch(() => "gone")).toBe("gone");
    // The link in Welcome follows it, as in the app.
    await page.waitForFunction(() => document.querySelector(".toast")?.textContent?.includes("Updated the links in 1 note"));
    await until(async () => (await readFile(page, "Welcome.md")).includes("See [[Roadmap]] and"));
  });

  test("a rename that only changes case keeps the file", async () => {
    await page.click(".title-button");
    await page.waitForSelector(".title-input");
    await page.$eval(".title-input", (i) => ((i as HTMLInputElement).value = ""));
    await page.type(".title-input", "roadmap");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector(".note-title")?.textContent === "roadmap");
    expect(await readFile(page, "Projects/roadmap.md")).toContain("# Plan");
  });

  test("a mermaid block draws as a diagram, in Live Preview and reading view", async () => {
    await clickText(page, ".tree-row.note", "Diagram");
    await page.waitForFunction(() => document.querySelector(".note-title")?.textContent === "Diagram");
    const drawn = (sel: string) =>
      page.waitForFunction((sel) => !!document.querySelector(sel)?.shadowRoot?.querySelector("svg .node"), { timeout: 15000 }, sel);
    await drawn(".cm-content .mermaid-diagram");
    // A diagram that doesn't parse says so, with its source.
    await page.waitForFunction(() => document.querySelector(".cm-content .mermaid-diagram.mermaid-failed")?.shadowRoot?.querySelector(".error")?.textContent?.includes("Diagram error"));
    await page.click("button[aria-label='Reading view']");
    await drawn(".preview .mermaid-diagram");
    // `class B internal-link`: the node opens its note.
    await page.evaluate(() => {
      const node = [...document.querySelector(".preview .mermaid-diagram")!.shadowRoot!.querySelectorAll<SVGElement>(".node.internal-link")].find((n) => n.textContent?.includes("Welcome"))!;
      node.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
    });
    await page.waitForFunction(() => document.querySelector(".note-title")?.textContent === "Welcome");
    await page.click("button[aria-label='Live preview']");
  });

  test("Dataview: a table, an inline count, a task ticked from the results, and a link", async () => {
    await clickText(page, ".tree-row.note", "Board");
    await page.waitForFunction(() => document.querySelector(".note-title")?.textContent === "Board");
    await page.waitForFunction(() => document.querySelector(".cm-content .dataview-block table td")?.textContent === "roadmap" || document.querySelector(".cm-content .dataview-block table td")?.textContent === "Roadmap", { timeout: 5000 });
    expect(await page.$$eval(".cm-content .dataview-block table th", (t) => t.map((x) => x.textContent))).toEqual(["File 1", "Status"]);
    expect(await page.$eval(".cm-content .dataview-inline", (e) => e.textContent)).toBe("1");
    // The task is in Projects/roadmap.md (renamed and ticked above): unticking it here unticks it there.
    expect(await page.$eval(".cm-content input.dv-task", (b) => (b as HTMLInputElement).checked)).toBe(true);
    await page.click(".cm-content input.dv-task");
    await page.waitForFunction(() => document.querySelector(".standalone-foot")?.textContent?.includes("Saved to the folder"));
    expect(await readFile(page, "Projects/roadmap.md")).toContain("- [ ] first step");
    await page.waitForFunction(() => (document.querySelector(".cm-content input.dv-task") as HTMLInputElement | null)?.checked === false);
    await page.click(".cm-content .dataview-block table a.internal-link");
    await page.waitForFunction(() => document.querySelector(".note-title")?.textContent?.toLowerCase() === "roadmap");
  });

  test("Dataview CALENDAR: opens at the month with notes, moves between months, and lists a day's notes", async () => {
    await clickText(page, ".tree-row.note", "Log");
    await page.waitForFunction(() => document.querySelector(".note-title")?.textContent === "Log");
    const title = () => page.$eval(".cm-content .dv-cal-title", (e) => e.textContent);
    await page.waitForSelector(".cm-content .dv-calendar");
    expect(await title()).toBe("March 2026 2");
    expect(await page.$$eval(".cm-content .dv-cal-list li", (l) => l.map((x) => x.textContent))).toEqual(["Kickoff", "Review"]);
    await page.click('.cm-content [data-dv-day="2026-03-10"]');
    await page.waitForFunction(() => document.querySelectorAll(".cm-content .dv-cal-list li").length === 1);
    expect(await page.$eval(".cm-content .dv-cal-list", (e) => e.textContent)).toBe("Tuesday 10 March 2026Review");
    await page.click('.cm-content [aria-label="Next month"]');
    await page.waitForFunction(() => document.querySelector(".cm-content .dv-cal-title")?.textContent === "April 2026 0");
    expect(await page.$eval(".cm-content .dv-calendar .dv-empty", (e) => e.textContent)).toBe("Nothing in April 2026.");
    await page.click('.cm-content [aria-label="Previous month"]');
    await page.waitForFunction(() => document.querySelector(".cm-content .dv-cal-title")?.textContent === "March 2026 2");
    await page.click(".cm-content .dv-cal-list a.internal-link");
    await page.waitForFunction(() => document.querySelector(".note-title")?.textContent === "Kickoff");
  });

  test("dataviewjs runs sandboxed: draws, ticks a task, opens a note, and can't reach the network or the app", async () => {
    await clickText(page, ".tree-row.note", "Script");
    await page.waitForFunction(() => document.querySelector(".note-title")?.textContent === "Script");
    const handle = await page.waitForSelector(".cm-content iframe.dv-frame");
    expect(await handle!.evaluate((f) => f.getAttribute("sandbox"))).toBe("allow-scripts");
    const frame = (await handle!.contentFrame())!;
    await frame.waitForFunction(() => document.body.textContent?.includes("network"), { timeout: 8000 });
    expect(await frame.$$eval("table tbody tr", (r) => r.map((x) => x.textContent))).toEqual(["Kickoff3 Mar", "Review10 Mar"]);
    expect(await frame.$eval("#root", (e) => e.textContent)).toContain("network blocked, cookies blocked, app blocked");
    // The frame grows to what it drew.
    expect(await handle!.evaluate((f) => f.getBoundingClientRect().height)).toBeGreaterThan(150);
    // Its task box ticks the task in its note, through the app.
    const before = await readFile(page, "Projects/roadmap.md");
    await frame.click("input.dv-task");
    await page.waitForFunction(() => document.querySelector(".standalone-foot")?.textContent?.includes("Saved to the folder"));
    await page.waitForFunction(async (b) => {
      const d = await (await navigator.storage.getDirectory()).getDirectoryHandle("Projects");
      return (await (await d.getFileHandle("roadmap.md")).getFile()).text().then((t) => t !== b);
    }, {}, before);
    expect((await readFile(page, "Projects/roadmap.md")).includes("- [x] first step")).toBe(!before.includes("- [x] first step"));
    const again = (await (await page.waitForSelector(".cm-content iframe.dv-frame"))!.contentFrame())!;
    await again.waitForSelector("table a.internal-link");
    await again.click("table a.internal-link");
    await page.waitForFunction(() => document.querySelector(".note-title")?.textContent === "Kickoff");
  });

  test("Help shows the standalone pages, with their pictures inside the file", async () => {
    await page.click('.sidebar [aria-label="Help"]');
    await page.waitForSelector(".help-page h1");
    const topics = await page.$$eval(".help-nav button", (b) => b.map((x) => x.textContent));
    expect(topics).toEqual(["Help", "Writing notes", "Links and embeds", "Organising notes", "Finding things", "Queries and diagrams", "The standalone file", "Keyboard shortcuts"]);
    // A link to a page only the app's help has is plain words here.
    expect(await page.$$eval(".help-page a.internal-link", (a) => a.map((x) => x.getAttribute("data-target")))).not.toContain("getting-started.md");
    await clickText(page, ".help-nav button", "The standalone file");
    await page.waitForFunction(() => {
      const imgs = [...document.querySelectorAll<HTMLImageElement>(".help-page img")];
      return imgs.length === 2 && imgs.every((i) => i.src.startsWith("data:image/webp") && i.complete && i.naturalWidth > 0);
    });
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector(".help"));
  });

  test("the Mac app's Help menu opens the help here too", async () => {
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("cp-help", { detail: "standalone" })));
    await page.waitForFunction(() => document.querySelector(".help-page h1")?.textContent === "The standalone file");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector(".help"));
  });

  test("⌘O opens a note by name", async () => {
    await page.keyboard.down(MOD);
    await page.keyboard.press("o");
    await page.keyboard.up(MOD);
    await page.waitForSelector(".switcher input");
    await page.type(".switcher input", "welc");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector(".note-title")?.textContent === "Welcome");
  });

  test("the app's editor: the / menu and the formatting bar", async () => {
    await clickText(page, ".tree-row.note", "Chores");
    await page.waitForFunction(() => document.querySelector(".note-title")?.textContent === "Chores");
    await page.click(".cm-content");
    await press(page, "ArrowDown");
    await page.keyboard.type("\n/head");
    await page.waitForFunction(() => document.querySelector(".cm-tooltip-autocomplete")?.textContent?.includes("Heading 1"));
    await Bun.sleep(150); // CodeMirror takes Enter for the menu a moment after it opens
    await page.keyboard.press("Enter");
    await page.keyboard.type("Garden");
    await until(async () => (await readFile(page, "Chores.md")).endsWith("\n# Garden"));
    for (let i = 0; i < 6; i++) await page.keyboard.down("Shift"), await page.keyboard.press("ArrowLeft"), await page.keyboard.up("Shift");
    await page.waitForSelector(".cm-format-bar", { visible: true });
    // Nothing from the server: no assistants after @.
    await page.keyboard.press("End");
    await page.keyboard.type("\n@");
    await Bun.sleep(300);
    expect(await page.$(".cm-tooltip-autocomplete")).toBeNull();
    await page.keyboard.press("Backspace");
  });

  test("⌘K offers what works here, and makes today's note", async () => {
    await press(page, "k");
    await page.waitForSelector(".palette input");
    // Server features aren't offered.
    const titles = await page.$$eval(".palette .palette-title", (t) => t.map((x) => x.textContent));
    expect(titles).toContain("New board");
    expect(titles).not.toContain("Graph view"); // the graph view has gone
    expect(titles).toContain("Bold");
    for (const t of ["Version history", "Settings", "Ask AI in the side panel", "Journal", "New journal entry", "Move to Trash", "Take the tour"]) expect(titles).not.toContain(t);
    await page.type(".palette input", "today's note");
    await page.waitForFunction(() => document.querySelector(".palette li.on .palette-title")?.textContent === "Today's note");
    await page.keyboard.press("Enter");
    const day = today();
    await page.waitForFunction((d) => document.querySelector(".note-title")?.textContent === d, {}, day);
    expect(await readFile(page, `Daily/${day}.md`)).toMatch(/^# \w+day /);
    expect(await page.$(".day-nav")).not.toBeNull();
  });

  test("a note from a template", async () => {
    await press(page, "k");
    await page.waitForSelector(".palette input");
    await page.type(".palette input", "new note from template");
    await page.waitForFunction(() => document.querySelector(".palette li.on .palette-title")?.textContent === "New note from template");
    await page.keyboard.press("Enter");
    await page.waitForSelector(".choose-list");
    await clickText(page, ".choose-list li", "Meeting");
    await page.waitForSelector(".modal input[type=text], .modal input:not([type])");
    await page.keyboard.down(MOD);
    await page.keyboard.press("a");
    await page.keyboard.up(MOD);
    await page.keyboard.type("Standup");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector(".note-title")?.textContent === "Standup");
    expect(await readFile(page, "Standup.md")).toBe(`# Standup\n\nNotes from ${today()}.\n`);
  });

  test("a bookmark and a saved search in the file panel", async () => {
    await page.waitForSelector(".note-actions button[aria-label='More']"); // the title shows before the note's buttons
    await page.click(".note-actions button[aria-label='More']");
    await clickText(page, ".menu .menu-item", "Bookmark");
    await page.waitForFunction(() => [...document.querySelectorAll(".shortcuts .type-row")].some((b) => b.textContent === "Standup"));
    await clickText(page, ".tabs button", "Search");
    // Empty the box (it still has the last search), as React sees typing.
    await page.$eval(".search-panel input", (i) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(i, "");
      i.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await page.type(".search-panel input", "beans");
    await page.click(".search-save");
    await clickText(page, ".tabs button", "Files");
    await page.waitForFunction(() => document.querySelector(".saved-search")?.textContent?.includes("beans"));
    // Kept in this browser, by the folder's name and the note's path.
    const kept = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith("cp-standalone-bookmarks") || k.startsWith("cp-standalone-searches"))));
    expect(Object.values(kept)).toEqual(expect.arrayContaining(['["Standup.md"]', '["beans"]']));
  });

  test("Tasks lists the folder's tasks, and ticking one writes its file", async () => {
    await clickText(page, ".shortcuts .type-row", "Tasks");
    await page.waitForFunction(() => [...document.querySelectorAll(".tasks-page .task-text")].some((t) => t.textContent === "water the beans"));
    await page.click(".tasks-page input[aria-label^='water the beans']");
    await until(async () => (await readFile(page, "Chores.md")).includes("- [x] water the beans"));
  });
});

describe("standalone, with several folders", () => {
  test("opens two folders, switches between them, remembers them, and closes one", async () => {
    const p = await browser.newPage();
    await p.setViewport({ width: 1280, height: 800 });
    await p.goto(`http://localhost:${PORT}/`);
    await p.waitForSelector(".login-card");
    await p.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      for await (const name of (root as any).keys()) await root.removeEntry(name, { recursive: true });
      const write = async (d: FileSystemDirectoryHandle, name: string, text: string) => {
        const w = await (await d.getFileHandle(name, { create: true })).createWritable();
        await w.write(text);
        await w.close();
      };
      const garden = await root.getDirectoryHandle("Garden", { create: true });
      const work = await root.getDirectoryHandle("Work", { create: true });
      await write(garden, "Beans.md", "# Beans\n\nSee [[Plan]].\n");
      await write(garden, "Plan.md", "# Garden plan\n");
      await write(work, "Plan.md", "# Work plan\n");
      await write(work, "Budget.md", "# Budget\n\nSee [[Plan]].\n");
      const queue = [garden, work];
      (window as any).showDirectoryPicker = async () => queue.shift();
    });
    const tree = () => p.$$eval(".tree-row.note", (r) => r.map((x) => x.textContent?.trim()).sort());
    await clickText(p, ".login-card button", "Open a folder");
    await p.waitForSelector(".tree-row.note");
    expect(await tree()).toEqual(["Beans", "Plan"]);

    // Open another: the welcome screen, with a way back, then the second folder.
    await p.select("select[aria-label='Collection']", "add");
    await p.waitForSelector(".login-card");
    // The folders opened before are listed a moment after the card shows.
    await p.waitForFunction(() => [...document.querySelectorAll(".login-card button")].some((b) => b.textContent?.trim() === "Go to Garden"));
    expect(await p.$$eval(".login-card button", (b) => b.map((x) => x.textContent?.trim()))).toEqual(expect.arrayContaining(["Go to Garden", "Open another folder", "Back to Garden"]));
    await clickText(p, ".login-card button", "Open another folder");
    await p.waitForFunction(() => (document.querySelector("select[aria-label='Collection']") as HTMLSelectElement | null)?.selectedOptions[0]?.textContent === "Work");
    expect(await tree()).toEqual(["Budget", "Plan"]);
    expect(await p.$$eval("select[aria-label='Collection'] option", (o) => o.map((x) => x.textContent))).toEqual(["Garden", "Work", "Open another folder…", "Close Work"]);

    // A link finds the note in its own folder.
    await clickText(p, ".tree-row.note", "Budget");
    await p.click(".cm-lp-link[data-target='Plan']");
    await p.waitForFunction(() => document.querySelector(".cm-content")?.textContent?.includes("Work plan"));

    // Back to Garden, at the note it was on, and typing there writes Garden's file.
    const gardenId = await p.$eval("select[aria-label='Collection'] option", (o) => (o as HTMLOptionElement).value);
    await p.select("select[aria-label='Collection']", gardenId);
    await p.waitForFunction(() => [...document.querySelectorAll(".tree-row.note")].some((r) => r.textContent === "Beans"));
    await clickText(p, ".tree-row.note", "Beans");
    await p.click(".cm-content");
    await press(p, "ArrowDown");
    await p.keyboard.type("Sown.");
    const readIn = (folder: string, name: string) =>
      p.evaluate(
        async (folder, name) => (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle(folder)).getFileHandle(name)).getFile()).text(),
        folder,
        name,
      );
    await until(async () => (await readIn("Garden", "Beans.md")).includes("Sown."));
    expect(await readIn("Work", "Budget.md")).not.toContain("Sown.");

    // Both are remembered for next time.
    await p.reload();
    await p.waitForSelector(".login-card");
    // The last opened first (the folder the tests above opened is on the list too, after them).
    await p.waitForSelector(".standalone-folders li");
    expect((await p.$$eval(".standalone-folders li button:first-child", (b) => b.map((x) => x.textContent?.trim()))).slice(0, 2)).toEqual(["Reopen Work", "Reopen Garden"]);
    await clickText(p, ".standalone-folders button", "Reopen Work");
    await p.waitForSelector(".tree-row.note");
    expect(await tree()).toEqual(["Budget", "Plan"]);

    // Closing the only open folder goes back to the welcome screen.
    await p.select("select[aria-label='Collection']", "close");
    await p.waitForSelector(".login-card");
    await p.close();
  }, 30000);
});

describe("standalone, with picked files", () => {
  test("edits stay in the tab and download as a zip", async () => {
    const p = await browser.newPage();
    await p.setViewport({ width: 1280, height: 800 });
    await p.goto(`http://localhost:${PORT}/`);
    await p.waitForSelector(".login-card");
    const input = (await p.$("input[type=file][accept]"))!;
    const dir = mkdtempSync(join(tmpdir(), "cp-standalone-"));
    const note = join(dir, "standalone-note.md");
    await Bun.write(note, "# Picked\n\nText.\n");
    try {
      await input.uploadFile(note);
      await p.waitForSelector(".note-title");
      expect(await p.$eval(".note-title", (e) => e.textContent)).toBe("standalone-note");
      await p.click(".cm-content");
      await p.keyboard.type("More. ");
      await p.waitForFunction(() => document.querySelector(".standalone-foot")?.textContent?.includes("1 changed"));
      // Catch the download instead of saving it: its name, and the zip's first bytes.
      await p.evaluate(() => {
        HTMLAnchorElement.prototype.click = function () {
          (window as any).downloaded = fetch(this.href)
            .then((r) => r.arrayBuffer())
            .then((b) => ({ name: this.download, magic: [...new Uint8Array(b).slice(0, 2)] }));
        };
      });
      await p.click(".standalone-foot button");
      expect(await p.evaluate(() => (window as any).downloaded)).toEqual({ name: "Files changes.zip", magic: [0x50, 0x4b] });
      await p.waitForFunction(() => document.querySelector(".standalone-foot")?.textContent?.includes("No unsaved changes"));
    } finally {
      await Bun.file(note).delete();
      await p.close();
    }
  });
});

describe("standalone, by relationships", () => {
  test("the explorer (F42): notes under what they're part of; a new note under one, and a note dragged under another, are written to their files", async () => {
    const p = await browser.newPage();
    try {
      await p.setViewport({ width: 1280, height: 800 });
      await p.goto(`http://localhost:${PORT}/`);
      await p.waitForSelector(".login-card");
      await freshFolder(p, {
        "House.md": "# House\n",
        "Kitchen.md": '---\npart-of: "[[House]]"\n---\n# Kitchen\n',
        "Tiles.md": '---\npart-of: "[[Kitchen]]"\n---\n# Tiles\n',
        "Stray.md": "# Stray\n",
      });
      await clickText(p, ".login-card button", "Open a folder");
      await p.waitForSelector(".sidebar .tree-row.note");
      await clickText(p, ".tree-switch button", "Relationships");
      await p.waitForSelector(".explorer .x-row");
      const rows = () => p.$$eval(".explorer:first-of-type .x-row .x-link", (r) => r.map((x) => x.textContent?.trim()));
      expect(await rows()).toEqual(["House"]);
      await p.click('.x-toggle[aria-label="Open House"]');
      await p.waitForSelector('.x-toggle[aria-label="Open Kitchen"]');
      await p.click('.x-toggle[aria-label="Open Kitchen"]');
      await until(async () => JSON.stringify(await rows()) === JSON.stringify(["House", "Kitchen", "Tiles"]));
      // A new note under Kitchen starts with its part-of written.
      await p.click('button[aria-label="New note under Kitchen"]');
      await until(async () => (await readFile(p, "Untitled.md").catch(() => "")).includes('part-of: "[[Kitchen]]"'));
      // Stray is in nothing yet: dragged onto House, its file says so.
      await p.evaluate(() => [...document.querySelectorAll<HTMLElement>(".explorer .tree-toggle")].find((b) => b.textContent?.includes("Loose notes"))!.click());
      const centre = async (label: string) => {
        const h = await p.evaluateHandle((label) => [...document.querySelectorAll<HTMLElement>(".explorer .x-row")].find((r) => r.querySelector(".x-link")?.textContent?.trim() === label)!, label);
        const b = (await h.asElement()!.boundingBox())!;
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      };
      await until(async () => (await p.$$eval(".explorer .x-link", (r) => r.map((x) => x.textContent?.trim()))).includes("Stray"));
      const from = await centre("Stray");
      const to = await centre("House");
      await p.mouse.move(from.x, from.y);
      await p.mouse.down();
      for (let i = 1; i <= 10; i++) await p.mouse.move(from.x + ((to.x - from.x) * i) / 10, from.y + ((to.y - from.y) * i) / 10);
      await p.mouse.up();
      await until(async () => (await readFile(p, "Stray.md")).includes("part-of:") && (await readFile(p, "Stray.md")).includes("[[House]]"));
      // The choice is remembered, and Folders is one click back.
      expect(await p.evaluate(() => localStorage.getItem("cp-standalone-view"))).toBe("relationships");
      await clickText(p, ".tree-switch button", "Folders");
      await p.waitForSelector(".sidebar .tree .tree-row.note");
    } finally {
      await p.evaluate(() => localStorage.removeItem("cp-standalone-view")).catch(() => {});
      await p.close();
    }
  });
});

describe("standalone, with a large folder", () => {
  // A large vault: 3,500 notes in 870 folders with 7 links each. Typing once re-ran every
  // backlink lookup over the whole list (7.6 s a key); now it must keep up with typing.
  test("opens quickly and keeps up with typing", async () => {
    const p = await browser.newPage();
    await p.setViewport({ width: 1280, height: 800 });
    await p.goto(`http://localhost:${PORT}/`);
    await p.waitForSelector(".login-card");
    await p.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      for await (const name of (root as any).keys()) await root.removeEntry(name, { recursive: true });
      const N = 3500;
      const dirs: FileSystemDirectoryHandle[] = [];
      for (let i = 0; i < 870; i++) dirs.push(await (i < 30 ? root : dirs[i % 30]!).getDirectoryHandle(`Folder ${i}`, { create: true }));
      const filler = "Lorem ipsum dolor sit amet, consectetur adipiscing elit. ".repeat(140);
      const jobs: Promise<void>[] = [];
      for (let i = 0; i < N; i++) {
        const links = Array.from({ length: 7 }, (_, k) => `[[Note ${(i * 7 + k * 131) % N}]]`).join(" ");
        const text = `---\ntags: [work]\n---\n# Note ${i}\n\n${links}\n\n${filler}\n`;
        jobs.push((async () => {
          const w = await (await dirs[i % 870]!.getFileHandle(`Note ${i}.md`, { create: true })).createWritable();
          await w.write(text);
          await w.close();
        })());
        if (jobs.length > 200) await Promise.all(jobs.splice(0));
      }
      await Promise.all(jobs);
      (window as any).showDirectoryPicker = async () => root;
    });
    const start = Date.now();
    await clickText(p, ".login-card button", "Open a folder");
    await p.waitForSelector(".cm-content");
    // GitHub's runners are shared and now and then half as fast (5.2 s seen for what takes 2 s
    // here), so the budget there is looser. Typing, below, is the regression this guards.
    expect(Date.now() - start).toBeLessThan(process.env.CI ? 10_000 : 5000);
    await p.click(".cm-content");
    const times = await p.evaluate(async () => {
      const out: number[] = [];
      for (let i = 0; i < 15; i++) {
        const s = performance.now();
        document.execCommand("insertText", false, "a");
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
        out.push(performance.now() - s);
      }
      return out.sort((a, b) => a - b);
    });
    expect(times[7]!).toBeLessThan(100);
    await p.close();
  }, 60000);
});

describe("standalone, keeping up with the folder", () => {
  test("a file added, changed or removed by something else shows without opening the folder again", async () => {
    const p = await browser.newPage();
    await p.setViewport({ width: 1280, height: 800 });
    await p.goto(`http://localhost:${PORT}/`);
    await p.waitForSelector(".login-card");
    await freshFolder(p);
    await clickText(p, ".login-card button", "Open a folder");
    await p.waitForSelector(".sidebar .tree-row.note");
    await clickText(p, ".tree-row.note", "Chores");
    await p.waitForFunction(() => document.querySelector(".note-title")?.textContent === "Chores");
    const write = (path: string, text: string | null) =>
      p.evaluate(
        async (path, text) => {
          const parts = path.split("/");
          let d = await navigator.storage.getDirectory();
          for (const part of parts.slice(0, -1)) d = await d.getDirectoryHandle(part, { create: true });
          if (text === null) return d.removeEntry(parts.at(-1)!);
          const w = await (await d.getFileHandle(parts.at(-1)!, { create: true })).createWritable();
          await w.write(text);
          await w.close();
        },
        path,
        text,
      );
    const rows = () => p.$$eval(".tree-row.note", (r) => r.map((x) => x.textContent?.trim()));
    // Another app adds a note, changes the open one and removes a third; the window comes back.
    await Bun.sleep(20);
    await write("Arrived.md", "# Arrived\n\nFrom elsewhere. #fresh\n");
    await write("Chores.md", "# Chores\n\n- [ ] water the beans 📅 2026-11-01\n- [ ] feed the cat\n");
    await write("Log.md", null);
    await p.evaluate(() => window.dispatchEvent(new Event("focus")));
    await until(async () => (await rows()).includes("Arrived"));
    expect(await rows()).not.toContain("Log");
    // The open note shows the new line, in the same editor.
    await p.waitForFunction(() => document.querySelector(".cm-content")?.textContent?.includes("feed the cat"));
    // A note moved to another folder is the same note, not one removed and one added.
    await clickText(p, ".tree-row.note", "Arrived");
    await p.waitForFunction(() => document.querySelector(".note-title")?.textContent === "Arrived");
    await write("Arrived.md", null);
    await write("Projects/Arrived.md", "# Arrived\n\nFrom elsewhere. #fresh\n");
    await p.evaluate(() => window.dispatchEvent(new Event("focus")));
    await p.waitForFunction(() => document.querySelector(".note-path, .breadcrumb, .note-header")?.textContent?.includes("Projects"));
    expect(await p.$eval(".note-title", (e) => e.textContent)).toBe("Arrived");
    // Typing here while the file changes elsewhere: different lines, so both are kept.
    await clickText(p, ".tree-row.note", "Chores");
    await p.waitForFunction(() => document.querySelector(".cm-content")?.textContent?.includes("feed the cat"));
    await p.click(".cm-content");
    await p.keyboard.down(MOD);
    await p.keyboard.press("End");
    await p.keyboard.up(MOD);
    await p.keyboard.type("\n- [ ] typed here");
    await write("Chores.md", "# Chores for the week\n\n- [ ] water the beans 📅 2026-11-01\n- [ ] feed the cat\n");
    await p.evaluate(() => window.dispatchEvent(new Event("focus")));
    await until(async () => {
      const t = await readFile(p, "Chores.md");
      return t.includes("Chores for the week") && t.includes("typed here");
    });
    await p.close();
  });

  test("in the app: a folder on the device opens through the app, saves through it, and follows it", async () => {
    const p = await browser.newPage();
    await p.setViewport({ width: 390, height: 780, isMobile: true, hasTouch: true });
    // The app's side of standalone/nativeFolders.ts, with a folder kept in the page.
    await p.evaluateOnNewDocument(() => {
      const files = new Map<string, { text: string; modified: number }>([
        ["Inbox.md", { text: "# Inbox\n\nOne thing.\n", modified: 1000 }],
        ["People/Sam.md", { text: "# Sam\n\nSee [[Inbox]].\n", modified: 1000 }],
        [".obsidian/app.json", { text: "{}", modified: 1000 }],
      ]);
      let clock = 2000;
      const calls: string[] = [];
      const w = window as any;
      w.fake = {
        files,
        calls,
        put: (path: string, text: string | null) => {
          if (text === null) files.delete(path);
          else files.set(path, { text, modified: ++clock });
          window.dispatchEvent(new CustomEvent("cp-folder-changed", { detail: "f1" }));
        },
      };
      w.webkit = {
        messageHandlers: {
          cpFolders: {
            postMessage: async (m: any) => {
              calls.push(m.op);
              if (m.op === "list") return localStorage.getItem("fake-picked") ? [{ id: "f1", name: "Notes" }] : [];
              if (m.op === "pick") return localStorage.setItem("fake-picked", "1"), { id: "f1", name: "Notes" };
              if (m.op === "tree") return [...files].filter(([path]) => !path.startsWith(".")).map(([path, f]) => ({ path, modified: f.modified, size: f.text.length }));
              if (m.op === "read") {
                const f = files.get(m.path);
                if (!f) throw "No such file";
                return { text: f.text, modified: f.modified };
              }
              if (m.op === "write") {
                files.set(m.path, { text: m.text ?? "", modified: ++clock });
                return { modified: clock };
              }
              if (m.op === "remove") return void files.delete(m.path);
              return null;
            },
          },
        },
      };
    });
    await p.goto(`http://localhost:${PORT}/`);
    await p.waitForSelector(".login-card");
    expect(await p.$eval(".login-card", (e) => e.textContent)).toContain("Back to your library");
    await clickText(p, ".login-card button", "Open a folder");
    await p.waitForSelector(".note-title");
    expect(await p.evaluate(() => (window as any).fake.calls.includes("watch"))).toBe(true);
    // Typing goes to the file through the app.
    await p.waitForFunction(() => document.querySelector(".note-title")?.textContent === "Sam" || document.querySelector(".note-title")?.textContent === "Inbox");
    const title = await p.$eval(".note-title", (e) => e.textContent);
    const path = title === "Sam" ? "People/Sam.md" : "Inbox.md";
    await p.tap(".cm-content");
    await p.keyboard.type("Typed. ");
    await until(() => p.evaluate((path) => (window as any).fake.files.get(path).text.includes("Typed. "), path));
    // The app says the folder changed: the new note is in the list, the open one takes the change.
    await p.evaluate(() => (window as any).fake.put("Fresh.md", "# Fresh\n"));
    await p.evaluate((path) => (window as any).fake.put(path, (window as any).fake.files.get(path).text + "\nAppended elsewhere.\n"), path);
    await p.waitForFunction(() => document.querySelector(".cm-content")?.textContent?.includes("Appended elsewhere."));
    await p.evaluate(() => document.querySelector<HTMLElement>(".note-header .icon-btn")?.click());
    await until(async () => (await p.$$eval(".tree-row.note", (r) => r.map((x) => x.textContent?.trim()))).includes("Fresh"));
    // Started again, the folder opens by itself.
    await p.reload();
    await p.waitForSelector(".note-title");
    expect(await p.evaluate(() => (window as any).fake.calls.includes("pick"))).toBe(false);
    await p.close();
  });
});

describe("standalone, boards (F43 step 7)", () => {
  const BOARD = JSON.stringify({
    nodes: [
      { id: "w", type: "file", file: "Welcome.md", x: 0, y: 0, width: 360, height: 220 },
      { id: "t", type: "text", text: "Ask about the roof", x: 420, y: 0, width: 260, height: 120 },
    ],
    edges: [{ id: "e", fromNode: "t", toNode: "w", label: "about" }],
  });
  let p: Page;
  beforeAll(async () => {
    p = await browser.newPage();
    await p.setViewport({ width: 1280, height: 800 });
    await p.goto(`http://localhost:${PORT}/`);
    await p.waitForSelector(".login-card");
    await freshFolder(p, { "Welcome.md": "# Welcome\n\nHello from the folder.\n", "Plans/Sketch.canvas": BOARD });
    await clickText(p, ".login-card button", "Open a folder");
    await p.waitForSelector(".sidebar .tree-row.note");
  });
  afterAll(() => p?.close());

  test("a .canvas in the folder opens as a board: its cards, a note's text on its card, its arrow", async () => {
    await p.waitForFunction(() => [...document.querySelectorAll(".sidebar .tree-row")].some((r) => r.textContent?.trim() === "Sketch"));
    await clickText(p, ".sidebar .tree-row", "Sketch");
    await p.waitForSelector(".board .react-flow__node");
    await until(async () => (await p.$$(".board .react-flow__node")).length === 2);
    await p.waitForFunction(() => document.querySelector(".board-note .board-body")?.textContent?.includes("Hello from the folder."));
    expect(await p.$eval(".board-text .board-body", (e) => e.textContent)).toContain("Ask about the roof");
    expect((await p.$$(".board .react-flow__edge")).length).toBe(1);
    expect(await readFile(p, "Plans/Sketch.canvas")).toBe(BOARD); // opening it changes nothing
  });

  test("a card written on the board is saved to the file as JSON Canvas, the rest kept", async () => {
    const pane = (await (await p.$(".board .react-flow__pane"))!.boundingBox())!;
    await p.mouse.click(pane.x + 80, pane.y + pane.height - 120, { count: 2 });
    await p.waitForSelector(".board-text-edit");
    await p.keyboard.type("Measure the loft");
    await p.mouse.click(pane.x + 40, pane.y + pane.height - 20);
    await until(async () => (await readFile(p, "Plans/Sketch.canvas")).includes("Measure the loft"));
    const saved = JSON.parse(await readFile(p, "Plans/Sketch.canvas"));
    expect(saved.nodes).toHaveLength(3);
    expect(saved.nodes.find((n: { id: string }) => n.id === "w")).toMatchObject({ type: "file", file: "Welcome.md", x: 0, y: 0 });
    expect(saved.edges).toMatchObject([{ fromNode: "t", toNode: "w", label: "about" }]);
  });

  test("a note card's title opens the note; the note's backlinks list the board", async () => {
    await p.click(".board-note .board-note-open");
    await p.waitForSelector(".cm-content");
    expect(await p.$eval(".cm-content", (e) => e.textContent)).toContain("Hello from the folder.");
    await p.waitForFunction(() => [...document.querySelectorAll(".right-panel, .panel-right, aside")].some((e) => e.textContent?.includes("Sketch")));
  });

  test("⌘K → New board makes an empty .canvas and opens it", async () => {
    await press(p, "k");
    await p.waitForSelector(".palette input");
    await p.keyboard.type("New board");
    await Bun.sleep(150);
    await p.keyboard.press("Enter");
    await p.waitForSelector("[data-dialog-input]");
    await p.keyboard.down(MOD);
    await p.keyboard.press("a");
    await p.keyboard.up(MOD);
    await p.keyboard.type("Garden");
    await p.keyboard.press("Enter");
    await p.waitForSelector(".board .board-empty");
    await until(async () => (await readFile(p, "Garden.canvas").catch(() => "")).includes('"nodes"'));
    expect(JSON.parse(await readFile(p, "Garden.canvas"))).toEqual({ nodes: [], edges: [] });
  });
});

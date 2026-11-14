// The note's ⋯ menu (web/lib/commands.ts: NOTE_MENU, shapeMenu, noteMenu): commands that don't
// apply are left out, empty groups go, a group of one becomes that item, and lines only sit
// between items. Pure functions over the command list, no database needed.

import { expect, test } from "bun:test";
import { COMMANDS, type Command, NOTE_MENU, type NoteActions, type NoteMenuEntry, noteMenu, noteMenuItems, provide, SEP, shapeMenu } from "../web/lib/commands";

const cmd = (id: string): Command => ({ id, title: id, group: "Note", when: () => true, run: () => {} });
const only = (...ids: string[]) => (id: string) => (ids.includes(id) ? cmd(id) : null);

/** The menu as text: ids, "-" for lines, "Group[…]" for groups. */
const show = (entries: NoteMenuEntry[]): string[] => entries.map((e) => ("separator" in e ? "-" : "group" in e ? `${e.group}[${show(e.items).join(" ")}]` : e.command.id));

const spec = ["a", "b", SEP, { group: "G", icon: "plus", items: ["g1", "g2", SEP, "g3"] }, { group: "H", icon: "send", items: ["h1", "h2"] }, SEP, "z"];

test("everything that applies shows, groups as submenus, in order", () => {
  expect(show(shapeMenu(spec, only("a", "b", "g1", "g2", "g3", "h1", "h2", "z")))).toEqual(["a", "b", "-", "G[g1 g2 - g3]", "H[h1 h2]", "-", "z"]);
});

test("a group with nothing that applies is dropped, and one with a single item becomes that item", () => {
  expect(show(shapeMenu(spec, only("a", "g3", "h1", "h2", "z")))).toEqual(["a", "-", "g3", "H[h1 h2]", "-", "z"]);
  expect(show(shapeMenu(spec, only("a", "z")))).toEqual(["a", "-", "z"]);
});

test("lines are never first, last or doubled, inside groups too", () => {
  expect(show(shapeMenu(spec, only("z")))).toEqual(["z"]);
  expect(show(shapeMenu(spec, only("a")))).toEqual(["a"]);
  expect(show(shapeMenu(spec, only("g1", "g3", "z")))).toEqual(["G[g1 - g3]", "-", "z"]);
  expect(show(shapeMenu(spec, only("g2", "g3")))).toEqual(["G[g2 - g3]"]);
  expect(show(shapeMenu(spec, only("g3", "h1")))).toEqual(["g3", "h1"]); // two groups of one
  expect(show(shapeMenu([SEP, SEP, "a", SEP, SEP, "b", SEP], only("a", "b")))).toEqual(["a", "-", "b"]);
  expect(show(shapeMenu([{ group: "G", icon: "plus", items: [SEP, "g1", SEP] }], only("g1")))).toEqual(["g1"]);
});

test("the ⋯ menu names only real commands, and every command marked noteMenu is in it", () => {
  const ids = NOTE_MENU.flatMap((s) => (typeof s === "string" ? [s] : s.items)).filter((id) => id !== SEP);
  for (const id of ids) expect(COMMANDS.some((c) => c.id === id)).toBe(true);
  for (const c of COMMANDS.filter((c) => c.noteMenu)) expect(ids).toContain(c.id);
});

const note = (more: Partial<NoteActions> = {}): NoteActions =>
  ({
    readOnly: false,
    mode: "edit",
    narrow: false,
    editor: null,
    downloadHref: "/x.md",
    aixfId: null,
    canSend: false,
    bookmarked: false,
    vaultId: 1,
    look: { icon: null, cover: null, width: null },
    ...more,
  }) as NoteActions;

test("a plain note: its groups, and Move to Trash last after a line", () => {
  provide("app", null);
  provide("note", note());
  const top = show(noteMenu());
  expect(top.at(-1)).toBe("note.trash");
  expect(top.at(-2)).toBe("-");
  expect(top[0]).toBe("note.bookmark"); // no view switches on a laptop, and no line first
  expect(top.some((t) => t.startsWith("Floe["))).toBe(false); // not a Floe note
  expect(top).toContain("Organise[note.rename note.move]");
  expect(top).toContain("Share & export[note.download - note.copylink]");
  provide("note", null);
});

test("a Floe note gets the Floe submenu; a narrow window gets the view switches first", () => {
  provide("app", null);
  provide("note", note({ narrow: true, floe: { update() {}, open: () => {} }, floeDiagrams() {} }));
  const top = show(noteMenu());
  expect(top).toContain("Floe[note.floe-update note.floe-diagrams note.floe-open]");
  expect(top.indexOf("-")).toBeGreaterThan(0);
  expect(top.slice(0, top.indexOf("-"))).toContain("view.focus");
  // As <Menu> items: a group is a submenu row, a line a separator.
  const items = noteMenuItems();
  expect(items.find((i) => i.label === "Floe")?.submenu?.map((i) => i.label)).toEqual(["Update from Floe", "Update Floe diagrams", "Open in Floe"]);
  expect(items.some((i) => i.separator)).toBe(true);
  provide("note", null);
});

test("a viewer's note: no empty groups and no stray lines", () => {
  provide("app", null);
  provide("note", note({ readOnly: true }));
  const top = show(noteMenu());
  expect(top[0]).not.toBe("-");
  expect(top.at(-1)).not.toBe("-");
  expect(top.join(" ")).not.toContain("- -");
  expect(top).not.toContain("note.trash");
  provide("note", null);
});

test("every command has its own id", () => {
  // Lists key their rows by id: two commands with one id leave stale rows in the ⌘K list, and
  // the highlight can land on one (the standalone template test hung on it).
  const ids = COMMANDS.map((c) => c.id);
  expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
});

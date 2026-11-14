// Placing a note (F42): moving is saying. Putting a note under another writes `part-of:
// [[Other]]` in it (replacing the part-of it had, or beside it with ⌥ / "also"); taking it out
// clears its part-of. An ordinary property change, so it's in history, syncs, and has Undo.

import { kebabId } from "../../src/aixfId";
import { chooseDialog, toast, toastError } from "../ui/overlays";
import { api, type Note, type NoteSummary } from "./api";
import { linkFor, pointsAt } from "./relations";

const asList = (v: unknown) => (Array.isArray(v) ? v : v === undefined || v === null || v === "" ? [] : [v]).map(String);

/** Put `child` under `parent` (null: take it out of everything it's part of). With `also`, keep
 *  its other places. Returns the Undo, or false when nothing changed. */
export async function placeNote(vaultId: number, all: NoteSummary[], child: NoteSummary, parent: NoteSummary | null, also = false): Promise<false | (() => Promise<void>)> {
  const fm = (await api<Note & { frontmatter?: Record<string, unknown> }>(`/vaults/${vaultId}/notes/${child.id}`)).frontmatter ?? {};
  const key = Object.keys(fm).find((k) => kebabId(k) === "part-of") ?? "part-of";
  const before = fm[key] ?? null;
  let list = asList(before);
  if (!parent) list = [];
  else if (!list.some((l) => pointsAt(l, parent))) list = also ? [...list, linkFor(parent, all)] : [linkFor(parent, all)];
  else if (!also) list = list.filter((l) => pointsAt(l, parent)); // under it already: drop the others
  const after = list.length === 0 ? null : list.length === 1 ? list[0]! : list;
  if (JSON.stringify(after) === JSON.stringify(before)) return false;
  await api(`/vaults/${vaultId}/notes/${child.id}/properties`, { method: "PATCH", body: { set: { [key]: after } } });
  return async () => void (await api(`/vaults/${vaultId}/notes/${child.id}/properties`, { method: "PATCH", body: { set: { [key]: before } } }));
}

/** Place with a toast that says what happened and can undo it. */
export async function placeWithUndo(vaultId: number, all: NoteSummary[], child: NoteSummary, parent: NoteSummary | null, also = false, onChanged?: () => void): Promise<void> {
  try {
    const undo = await placeNote(vaultId, all, child, parent, also);
    if (!undo) return;
    onChanged?.();
    const said = !parent ? `Took “${child.title}” out` : also ? `“${child.title}” is also under “${parent.title}”` : `“${child.title}” is now under “${parent.title}”`;
    toast(said, { undo: async () => (await undo(), onChanged?.()) });
  } catch (e) {
    toastError(e);
  }
}

/** ⌘K → Place under…: pick the note to put this one under. */
export async function placeUnderPicker(vaultId: number, all: NoteSummary[], child: NoteSummary, onChanged?: () => void): Promise<void> {
  const options = all
    .filter((n) => n.id !== child.id && !/^Types\//i.test(n.path) && /\.md$/i.test(n.path))
    .sort((a, b) => a.title.localeCompare(b.title))
    .map((n) => ({ value: String(n.id), label: n.title, hint: n.type ?? undefined }));
  const picked = await chooseDialog({ title: `Place “${child.title}” under…`, options, placeholder: "Find a note…", empty: "No note by that name" });
  const parent = picked ? all.find((n) => String(n.id) === picked) : null;
  if (parent) await placeWithUndo(vaultId, all, child, parent, false, onChanged);
}


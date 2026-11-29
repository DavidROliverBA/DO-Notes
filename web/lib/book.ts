// A book's boards (F45 step 4; the server side is src/bookBoards.ts): draw one, or bring it up
// to date, and open it.

import { BOOK_SKILLS, type BookJob } from "../../src/bookPacks";
import { api } from "./api";
import { navigate, noteUrl } from "./router";
import { toast, toastError } from "../ui/overlays";

export type BookBoard = "cast" | "threads";

export async function drawBookBoard(vaultId: number, which: BookBoard, then?: () => void): Promise<void> {
  try {
    const r = await api<{ id: number; name: string; made: boolean; cards: number; left: number }>(`/vaults/${vaultId}/book/boards/${which}`, { body: {} });
    navigate(noteUrl(vaultId, r.id));
    then?.();
    toast(`${r.name}: ${r.made ? "drawn" : "brought up to date"}${r.left ? `, with the first ${r.cards} (${r.left} more left off)` : ""}`);
  } catch (e) {
    toastError(e);
  }
}

/** What the assistant is asked for one of the book's three jobs (F45 step 5): by the name of the
 *  skill in the collection's pack, so each book's own version of the skill is what runs. */
export function bookRequest(job: BookJob, chapter: string | null): string {
  const skill = `the “${BOOK_SKILLS[job]}” skill`;
  if (job === "draft") return chapter ? `Use ${skill}: carry on “${chapter}” from where it stops.` : `Use ${skill}. Ask me which chapter to carry on.`;
  if (job === "critique") return chapter ? `Use ${skill} on “${chapter}”.` : `Use ${skill}. Ask me which chapter.`;
  return chapter ? `Use ${skill} on “${chapter}”.` : `Use ${skill} on the whole book, from the outline.`;
}


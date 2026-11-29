// A note's knowledge fields and trust (F44 step 3). Filling in the fields, suggesting
// relationships and checking a note against its sources are jobs handed to the agent in the side
// panel (web/lib/agentAsk.ts), which does them with DO Notes's tools. Marking a note as verified
// from the app is the person's own word; an agent marks one itself, with mark_verified.

import { useSyncExternalStore } from "react";
import { askAgent, REQUESTS } from "./agentAsk";
import { api, type Trust } from "./api";
import { toast, toastError } from "../ui/overlays";

const trusts = new Map<number, Trust>();
const trustListeners = new Set<() => void>();
export function setTrust(noteId: number, t: Trust | undefined) {
  if (t) trusts.set(noteId, t);
  else trusts.delete(noteId);
  trustListeners.forEach((f) => f());
}
export const useTrust = (noteId: number) =>
  useSyncExternalStore(
    (f) => (trustListeners.add(f), () => void trustListeners.delete(f)),
    () => trusts.get(noteId),
  );
export const refreshTrust = (vaultId: number, noteId: number) =>
  api<Trust>(`/vaults/${vaultId}/notes/${noteId}/verified`).then(
    (t) => setTrust(noteId, t),
    () => {},
  );

/** ⋯ → Fill in knowledge fields. */
export const fillFields = (title: string) => askAgent(REQUESTS.fillFields(title));
/** ⋯ → Suggest relationships. */
export const suggestRelationships = (title: string) => askAgent(REQUESTS.suggestRelationships(title));
/** ⋯ → Check against sources. */
export const checkSources = (title: string) => askAgent(REQUESTS.checkSources(title));

/** Mark as verified, by you. */
export async function markVerified(vaultId: number, noteId: number) {
  try {
    const r = await api<{ trust: Trust }>(`/vaults/${vaultId}/notes/${noteId}/verified`, { body: {} });
    setTrust(noteId, r.trust);
    toast("Marked as verified by you", { undo: () => unmarkVerified(vaultId, noteId, true) });
  } catch (err) {
    toastError(err);
  }
}

export async function unmarkVerified(vaultId: number, noteId: number, quiet = false) {
  try {
    const r = await api<{ trust: Trust }>(`/vaults/${vaultId}/notes/${noteId}/verified`, { method: "DELETE" });
    setTrust(noteId, r.trust);
    if (!quiet) toast("The last verification is taken back");
  } catch (err) {
    toastError(err);
  }
}

/** A trust level in words. */
export function trustWords(t: Trust): { label: string; hint: string } {
  const who = t.by?.startsWith("human:") ? t.by.slice(6) : (t.by ?? "");
  const when = t.at ? ` on ${t.at.slice(0, 10)}` : "";
  if (t.changed) return { label: "Changed since verified", hint: `Last verified by ${who}${when}; the note has changed since. Mark it again once it's checked.` };
  if (t.tier === "human-reviewed") return { label: "Reviewed", hint: `Verified by a person. Last: ${who}${when}.` };
  // Marked, but every mark is older than the note's last change (an imported note's `generated`).
  if (t.tier === "unverified") return { label: "Changed since verified", hint: `Last verified by ${who}${when}, before the note last changed. Mark it again once it's checked.` };
  return { label: "Checked by an agent", hint: `Verified by ${who}${when}. No person has reviewed it.` };
}

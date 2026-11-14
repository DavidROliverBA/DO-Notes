// ⋯ → Summarise article (the server side is src/summaries.ts): one of your assistants reads a
// Weblink note's saved article and writes a Summary above your Notes. It uses the assistant chosen
// in Settings → Account → Saved articles, else asks which (when there's more than one).

import { api } from "./api";
import { chooseDialog, confirmDialog, toast, toastError } from "../ui/overlays";

interface AssistantRow {
  id: number;
  name: string;
  provider: string;
  model: string;
}

export async function summariseArticle(vaultId: number, noteId: number, hasSummary: boolean) {
  try {
    const list = (await api<AssistantRow[]>("/me/assistants")).filter((a) => a.provider !== "apple");
    if (!list.length) return toast("Add an AI assistant in Settings → AI assistants first, then summarise.");
    const { assistantId } = await api<{ assistantId: number | null }>("/me/summaries");
    let id = list.find((a) => a.id === assistantId)?.id ?? (list.length === 1 ? list[0]!.id : null);
    if (id === null) {
      const picked = await chooseDialog({
        title: "Summarise with…",
        message: "Only the saved article is sent, not your notes on it.",
        options: list.map((a) => ({ value: String(a.id), label: a.name, hint: a.model, icon: "sparkle" })),
      });
      if (!picked) return;
      id = Number(picked);
    }
    if (hasSummary && !(await confirmDialog({ title: "Replace the summary?", message: "A new summary takes the place of the one there now. History keeps the old one.", action: "Summarise again" }))) return;
    toast("Summarising the article…");
    const r = await api<{ assistant: string }>(`/vaults/${vaultId}/notes/${noteId}/summarise`, { body: { assistantId: id } });
    toast(`Summarised by ${r.assistant}`);
  } catch (err) {
    toastError(err);
  }
}

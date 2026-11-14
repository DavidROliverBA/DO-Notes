// Bring in cards from Recall (the server side is src/recallImport.ts): counted first and asked,
// then brought in on the server in the background; this page reports how it went while it's open.

import { api } from "./api";
import { confirmDialog, toast, toastError } from "../ui/overlays";

interface Plan {
  cards: number;
  already: number;
  oldest: string | null;
  newest: string | null;
}
interface Status {
  running: boolean;
  total: number;
  imported: number;
  skipped: number;
  failed: number;
  error: string | null;
}

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;

export async function importFromRecall(vault: { id: number; name: string }): Promise<void> {
  try {
    const plan = await api<Plan>(`/vaults/${vault.id}/recall-import`);
    if (!plan.cards) return toast(plan.already ? `Everything in Recall is already in ${vault.name}` : "There are no cards in Recall to bring in");
    const message = [
      `Each card becomes a Weblink note in ${vault.name}'s Weblinks folder, with its source, the day you saved it, its tags, your notes and Recall's summaries, and the article or transcript.`,
      plan.oldest && plan.newest ? `They were saved between ${plan.oldest} and ${plan.newest}.` : "",
      plan.already ? `${count(plan.already, "card is", "cards are")} already here and will be left out.` : "",
      plan.cards > 200 ? "It runs on the server, one card at a time, so a large library takes a while; you can carry on, and run it again later to pick up where it stopped or bring in new cards." : "",
    ];
    if (!(await confirmDialog({ title: `Bring in ${count(plan.cards, "card")} from Recall?`, message: message.filter(Boolean).join(" "), action: "Bring them in" }))) return;
    await api<Status>(`/vaults/${vault.id}/recall-import`, { body: {} });
    toast(`Bringing in ${count(plan.cards, "card")} from Recall…`);
    void follow();
  } catch (err) {
    toastError(err);
  }
}

/** Say how it's going every so often, and when it's done. */
async function follow() {
  let told = 0;
  for (;;) {
    await new Promise((r) => setTimeout(r, 3000));
    let s: Status;
    try {
      s = await api<Status>("/me/recall-import");
    } catch {
      return;
    }
    if (!s.running) {
      const failed = s.failed ? `; ${count(s.failed, "card")} couldn't be read` : "";
      if (s.error) toast(`Recall import stopped after ${count(s.imported, "card")}: ${s.error}`, { tone: "error" });
      else toast(`Brought in ${count(s.imported, "card")} from Recall${failed}`);
      return;
    }
    if (s.imported - told >= 100) {
      told = s.imported;
      toast(`Recall: ${s.imported.toLocaleString("en-GB")} of ${s.total.toLocaleString("en-GB")} brought in`);
    }
  }
}

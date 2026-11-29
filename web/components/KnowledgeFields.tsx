// Settings → This collection: give the collection's types the knowledge fields (F44,
// src/knowledge.ts). Shows what each type would gain first; Undo for 30 days.

import { useEffect, useState } from "react";
import { api, type Vault } from "../lib/api";
import { Modal } from "../ui/Modal";
import { toast, toastError } from "../ui/overlays";

interface Plan {
  types: { name: string; noteId: number; notes: number; add: string[]; kept: string[] }[];
  done: string[];
}
interface Point {
  id: number;
  kind: string;
  until: string;
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export function KnowledgeFields({ vault, onChanged }: { vault: Vault; onChanged: () => void }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [point, setPoint] = useState<Point | null>(null);
  const load = () => {
    api<Plan>(`/vaults/${vault.id}/knowledge-fields`).then(setPlan, () => setPlan(null));
    api<Point[]>(`/vaults/${vault.id}/restore-points`).then((ps) => setPoint(ps.find((p) => p.kind === "knowledge") ?? null), () => setPoint(null));
  };
  useEffect(load, [vault.id]);

  async function undo(id: number) {
    try {
      const r = await api<{ types: number; keptEdits: string[] }>(`/vaults/${vault.id}/restore-points/${id}/undo`, { method: "POST", body: {} });
      toast(`The fields are off ${r.types} type${r.types === 1 ? "" : "s"}${r.keptEdits.length ? `. Changed since, so left: ${r.keptEdits.join(", ")}` : ""}`);
      load();
      onChanged();
    } catch (e) {
      toastError(e);
    }
  }
  async function add() {
    setBusy(true);
    try {
      const r = await api<{ restorePoint: number | null; types: number; fields: number }>(`/vaults/${vault.id}/knowledge-fields`, { method: "POST", body: {} });
      setShow(false);
      toast(`${r.types} type${r.types === 1 ? " has" : "s have"} the knowledge fields`, r.restorePoint ? { undo: () => void undo(r.restorePoint!) } : undefined);
      load();
      onChanged();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  }

  if (!plan || (!plan.types.length && !plan.done.length && !point)) return null;
  return (
    <section className="settings-section knowledge-fields">
      <h3>Knowledge fields</h3>
      <p className="muted">
        Every type can carry the fields OKF and AI-XF read: a one-line <b>description</b>, a <b>status</b> (draft, stable or deprecated), its <b>sources</b>, a date it goes <b>stale after</b>, and its <b>provenance</b> (how sure, and what kind of knowledge). New types have them.
      </p>
      {plan.types.length > 0 ? (
        <button onClick={() => setShow(true)}>Add them to {plan.types.length === 1 ? "one type" : `${plan.types.length} types`}…</button>
      ) : (
        <p className="muted small">Every type here has them.</p>
      )}
      {point && (
        <div className="row wrap">
          <button onClick={() => void undo(point.id)}>Take the fields back off</button>
          <span className="muted small">Until {day(point.until)}. What notes say in them stays.</span>
        </div>
      )}
      {show && (
        <Modal title="Add the knowledge fields to types" onClose={() => setShow(false)} size="wide">
          <div className="hubs-preview">
            <ul>
              {plan.types.map((t) => (
                <li key={t.noteId}>
                  <b>{t.name}</b> gains {t.add.join(", ")}
                  <span className="muted">
                    {" "}
                    ({t.notes} note{t.notes === 1 ? "" : "s"}){t.kept.length > 0 && `. It keeps its own ${t.kept.join(" and ")}`}
                  </span>
                </li>
              ))}
            </ul>
            <p className="muted small">Only the types change. A note of the type then offers the fields, empty, in its properties; nothing is written into a note until someone fills one in. You can take the fields back off for 30 days.</p>
          </div>
          <div className="dialog-actions">
            <button onClick={() => setShow(false)}>Cancel</button>
            <button className="primary" disabled={busy} onClick={() => void add()}>
              {busy ? "Adding…" : `Add to ${plan.types.length} type${plan.types.length === 1 ? "" : "s"}`}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}

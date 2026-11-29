// Settings → This collection → Folders and relationships (F42 step 2, src/hubs.ts): turn folders
// into hub notes, after a preview that lists every hub, move and rename; then, for 30 days, put
// the folders back. And (F43 step 6, src/boxBoards.ts) turn boxes into boards, now that boards
// are the visual surface again: a preview, then a board for each box, and Undo for 30 days.
// A collection whose boards were turned into boxes while the map was here can still put them
// back until that Undo runs out. Owners only.

import { useEffect, useState } from "react";
import { api, type Vault } from "../lib/api";
import { Modal } from "../ui/Modal";
import { toast, toastError } from "../ui/overlays";

interface Plan {
  hubs: { folder: string; title: string; noteId: number | null; partOf: string | null }[];
  moves: { from: string; to: string; partOf: string }[];
  renamed: { from: string; to: string }[];
  kept: string[];
  flatten: boolean;
}
interface BoardsPreview {
  boards: { box: string; path: string; notes: number; groups: number; arrows: number }[];
  have: number;
}
interface Point {
  id: number;
  kind: string;
  created_at: string;
  until: string;
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const name = (path: string) => path.replace(/\.md$/i, "");

export function FolderHubs({ vault, onChanged }: { vault: Vault; onChanged: () => void }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  const [point, setPoint] = useState<Point | null>(null);
  const [boardsPoint, setBoardsPoint] = useState<Point | null>(null);
  const [madePoint, setMadePoint] = useState<Point | null>(null);
  const [boards, setBoards] = useState<BoardsPreview | null>(null);
  const [showBoards, setShowBoards] = useState(false);
  const loadPoint = () =>
    api<Point[]>(`/vaults/${vault.id}/restore-points`)
      .then((ps) => (setPoint(ps.find((p) => p.kind === "hubs") ?? null), setBoardsPoint(ps.find((p) => p.kind === "boards") ?? null), setMadePoint(ps.find((p) => p.kind === "boxboards") ?? null)))
      .catch(() => setPoint(null));
  const loadBoards = () =>
    api<BoardsPreview>(`/vaults/${vault.id}/boxes-to-boards`)
      .then(setBoards)
      .catch(() => setBoards(null));
  useEffect(() => void (loadPoint(), loadBoards()), [vault.id, vault.relationships]);

  async function convertBoards() {
    setBusy(true);
    try {
      const r = await api<{ restorePoint: number; boards: number }>(`/vaults/${vault.id}/boxes-to-boards`, { method: "POST", body: {} });
      setShowBoards(false);
      onChanged();
      void loadBoards();
      void loadPoint();
      toast(`${r.boards} new board${r.boards === 1 ? "" : "s"}, under Boards in the file panel`, { undo: () => undo(r.restorePoint, "made") });
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  }

  async function preview() {
    try {
      setPlan(await api<Plan>(`/vaults/${vault.id}/hubs`));
    } catch (e) {
      toastError(e);
    }
  }

  async function undo(id: number, isBoards: boolean | "made" = false) {
    try {
      const r = await api<{ restored?: number; keptEdits: string[]; notMoved?: string[]; boards?: number }>(`/vaults/${vault.id}/restore-points/${id}/undo`, { method: "POST", body: {} });
      if (isBoards === "made") {
        onChanged();
        void loadBoards();
        void loadPoint();
        return toast(`${r.boards} board${r.boards === 1 ? " has" : "s have"} gone to Trash. The notes are as they were.`);
      }
      if (isBoards) {
        onChanged();
        void loadBoards();
        void loadPoint();
        return toast(`The boards are back.${r.keptEdits?.length ? ` ${r.keptEdits.length} edited note${r.keptEdits.length === 1 ? " keeps its" : "s keep their"} edits.` : ""}`);
      }
      localStorage.setItem(`cp:tree:${vault.id}`, "folders");
      onChanged();
      const kept = r.keptEdits.length ? ` ${r.keptEdits.length === 1 ? `“${r.keptEdits[0]}” was` : `${r.keptEdits.length} notes were`} edited since: the edits are kept.` : "";
      const stuck = r.notMoved?.length ? ` ${r.notMoved.length} couldn't go back to their folder, because another note is there now.` : "";
      toast(`The folders are back.${kept}${stuck}`);
    } catch (e) {
      toastError(e);
    }
  }

  async function convert() {
    setBusy(true);
    try {
      const r = await api<{ restorePoint: number; hubs: number; moved: number }>(`/vaults/${vault.id}/hubs`, { method: "POST", body: {} });
      setPlan(null);
      localStorage.setItem(`cp:tree:${vault.id}`, "relationships");
      onChanged();
      toast(`${r.hubs} folder${r.hubs === 1 ? " is" : "s are"} now hub notes, and ${r.moved} note${r.moved === 1 ? " says" : "s say"} what they're part of`, { undo: () => undo(r.restorePoint) });
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="settings-section">
      <h3>Folders and relationships</h3>
      {vault.relationships ? (
        <>
          <p className="muted">This collection places notes by their relationships: its folders became hub notes, and each note says what it's part of.</p>
          {point && (
            <div className="row wrap">
              <button onClick={() => void undo(point.id)}>Put the folders back</button>
              <span className="muted small">
                Until {day(point.until)}. Notes edited since keep their edits.
              </span>
            </div>
          )}
        </>
      ) : (
        <>
          <p className="muted">Turn each folder into a hub note that its notes are part of, so a note can belong to more than one thing. You see everything it will change first, and can undo it for 30 days.</p>
          <button onClick={() => void preview()}>Use relationships instead of folders…</button>
        </>
      )}
      {(boards?.boards.length ?? 0) > 0 && (
        <div className="boxes-to-boards">
          <p className="muted">
            Boards have taken the map's place. Make a board for each box (a note that others are part of): what's in it becomes cards, a box inside it a group, and the relationships between them arrows. The notes themselves don't change.
          </p>
          <button onClick={() => setShowBoards(true)}>Turn boxes into boards…</button>
        </div>
      )}
      {madePoint && (
        <div className="row wrap">
          <button onClick={() => void undo(madePoint.id, "made")}>Take the new boards away</button>
          <span className="muted small">Until {day(madePoint.until)}. They go to Trash.</span>
        </div>
      )}
      {boardsPoint && (
        <div className="row wrap">
          <button onClick={() => void undo(boardsPoint.id, true)}>Put the boards back</button>
          <span className="muted small">Until {day(boardsPoint.until)}. From when boards were turned into boxes on the map.</span>
        </div>
      )}
      {showBoards && boards && (
        <Modal title="Turn boxes into boards" onClose={() => setShowBoards(false)} size="wide">
          <div className="hubs-preview">
            <ul>
              {boards.boards.map((b) => (
                <li key={b.path}>
                  <b>{b.box}</b> gets the board <b>{b.path.replace(/\.canvas$/i, "")}</b>:{" "}
                  <span className="muted">
                    {[`${b.notes} note${b.notes === 1 ? "" : "s"} as cards`, b.groups && `${b.groups} box${b.groups === 1 ? "" : "es"} inside it as group${b.groups === 1 ? "" : "s"}`, b.arrows && `${b.arrows} relationship${b.arrows === 1 ? "" : "s"} as arrow${b.arrows === 1 ? "" : "s"}`]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </li>
              ))}
            </ul>
            {boards.have > 0 && (
              <p className="muted small">
                {boards.have} box{boards.have === 1 ? " has" : "es have"} a board of that name already, and {boards.have === 1 ? "is" : "are"} left alone.
              </p>
            )}
            <p className="muted small">Nothing is taken away: every note keeps what it's part of. Take the new boards away undoes it for 30 days.</p>
          </div>
          <div className="dialog-actions">
            <button onClick={() => setShowBoards(false)}>Cancel</button>
            <button className="primary" disabled={busy} onClick={() => void convertBoards()}>
              {busy ? "Making…" : `Make ${boards.boards.length} board${boards.boards.length === 1 ? "" : "s"}`}
            </button>
          </div>
        </Modal>
      )}
      {plan && (
        <Modal title="Use relationships instead of folders" onClose={() => setPlan(null)} size="wide">
          {plan.hubs.length === 0 ? (
            <p>There are no folders to turn into hub notes.</p>
          ) : (
            <div className="hubs-preview">
              <p>
                <b>{plan.hubs.length}</b> folder{plan.hubs.length === 1 ? "" : "s"} become hub notes, and <b>{plan.moves.length}</b> note{plan.moves.length === 1 ? "" : "s"} {plan.flatten ? "move to the top level and say" : "say"} what they're part of.
                {!plan.flatten && " This collection mirrors real files, so every file stays where it is."}
              </p>
              <h4>Hub notes</h4>
              <ul>
                {plan.hubs.map((h) => (
                  <li key={h.folder}>
                    <b>{h.title}</b> <span className="muted">from {h.folder}/{h.noteId ? ", its own note" : ", a new note"}{h.partOf ? `, part of ${h.partOf}` : ""}</span>
                  </li>
                ))}
              </ul>
              {plan.renamed.length > 0 && (
                <>
                  <h4>Renamed, so each name is unique without folders</h4>
                  <ul>
                    {plan.renamed.map((r) => (
                      <li key={r.from}>
                        {name(r.from)} → <b>{name(r.to)}</b>
                      </li>
                    ))}
                  </ul>
                  <p className="muted small">Links to them are changed to match.</p>
                </>
              )}
              {plan.kept.length > 0 && <p className="muted small">Kept as folders: {plan.kept.join(", ")} (the app's own places, and folders of boards).</p>}
            </div>
          )}
          <div className="dialog-actions">
            <button onClick={() => setPlan(null)}>Cancel</button>
            {plan.hubs.length > 0 && (
              <button className="primary" disabled={busy} onClick={() => void convert()}>
                {busy ? "Converting…" : `Convert ${plan.hubs.length} folder${plan.hubs.length === 1 ? "" : "s"}`}
              </button>
            )}
          </div>
        </Modal>
      )}
    </section>
  );
}

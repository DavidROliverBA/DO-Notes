// Settings → This collection → Book (F45, src/book.ts): set the collection up for writing a
// book, fiction or non-fiction. Shows what its pack would add first; run again, it adds only
// what's missing. Once it's a book: give the notes in a folder a type (its chapters, its
// characters), which is how a manuscript that was here already becomes the book's.

import { useEffect, useState } from "react";
import { type Book, CHAPTER, type Genre, GENRES, PACKS } from "../../src/bookPacks";
import { api, type Vault } from "../lib/api";
import { confirmDialog, toast, toastError } from "../ui/overlays";

interface Plan {
  types: string[];
  kinds: string[];
  notes: string[];
  assistant: string[];
}
interface Status {
  book: Book | null;
  plans: Record<Genre, Plan>;
  chapters: number;
}


const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
const list = (items: string[]) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

/** What a plan would add, as sentences; none when there's nothing to add. */
function adds(p: Plan): string[] {
  return [
    p.types.length ? `The ${p.types.length === 1 ? "type" : "types"} ${list(p.types)}.` : "",
    p.kinds.length ? `${plural(p.kinds.length, "kind")} of relationship: ${list(p.kinds)}.` : "",
    p.notes.length ? `The ${p.notes.length === 1 ? "note" : "notes"} ${list(p.notes.map((n) => `“${n.replace(/\.md$/i, "")}”`))}.` : "",
    p.assistant.length ? `For AI agents: ${list(p.assistant)}.` : "",
  ].filter(Boolean);
}

export function BookSetup({ vault, onChanged }: { vault: Vault; onChanged: () => void }) {
  const isOwner = vault.role === "owner";
  const canWrite = vault.role !== "viewer";
  const [s, setS] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [folders, setFolders] = useState<string[]>([]);
  const [folder, setFolder] = useState("");
  const [type, setType] = useState(CHAPTER);

  useEffect(() => {
    setS(null);
    api<Status>(`/vaults/${vault.id}/book`).then(setS, () => setS(null));
    api<string[]>(`/vaults/${vault.id}/folders`).then(setFolders, () => setFolders([]));
  }, [vault.id]);

  async function setUp(genre: Genre) {
    setBusy(true);
    try {
      setS(await api<Status>(`/vaults/${vault.id}/book`, { method: "PUT", body: { genre } }));
      toast(`This collection is set up as a ${PACKS[genre].name.toLowerCase()} book`);
      onChanged();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    if (!(await confirmDialog({ title: "Stop treating this collection as a book?", message: "Its notes, types and kinds of relationship all stay. Only the book's own tools go.", action: "Stop" }))) return;
    try {
      setS(await api<Status>(`/vaults/${vault.id}/book`, { method: "DELETE" }));
      onChanged();
    } catch (e) {
      toastError(e);
    }
  }

  async function mark() {
    const at = `/vaults/${vault.id}/book/mark`;
    try {
      const p = await api<{ type: string; folder: string; count: number; already: number; others: number }>(`${at}?folder=${encodeURIComponent(folder)}&type=${encodeURIComponent(type)}`);
      const left = [p.already ? `${plural(p.already, "note")} ${p.already === 1 ? "is" : "are"} one already` : "", p.others ? `${plural(p.others, "note")} of another type ${p.others === 1 ? "is" : "are"} left as ${p.others === 1 ? "it is" : "they are"}` : ""].filter(Boolean).join("; ");
      if (!p.count) return toast(`Nothing to change in “${p.folder}”${left ? `: ${left}` : ""}`);
      if (!(await confirmDialog({ title: `Make ${plural(p.count, "note")} in “${p.folder}” a ${p.type}?`, message: `Each gets the type in its properties; its text isn't touched.${left ? ` ${left[0]!.toUpperCase()}${left.slice(1)}.` : ""}`, action: `Make ${p.count === 1 ? "it" : "them"} a ${p.type}` }))) return;
      setBusy(true);
      const r = await api<{ type: string; ids: number[] }>(at, { body: { folder, type } });
      toast(`${plural(r.ids.length, "note")} in “${p.folder}” ${r.ids.length === 1 ? "is" : "are"} now a ${r.type}`, {
        undo: async () => {
          try {
            await api(at, { method: "DELETE", body: { ids: r.ids, type: r.type } });
            setS(await api<Status>(`/vaults/${vault.id}/book`));
            onChanged();
          } catch (e) {
            toastError(e);
          }
        },
      });
      setS(await api<Status>(`/vaults/${vault.id}/book`));
      onChanged();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  }

  if (!s || (!s.book && !isOwner)) return null;
  const pack = s.book ? PACKS[s.book.genre] : null;
  const missing = pack ? adds(s.plans[pack.genre]) : [];
  return (
    <section className="settings-section book-setup">
      <h3>Book</h3>
      {!pack ? (
        <>
          <p className="muted">
            Set this collection up for writing a book. It adds a few types, kinds of relationship and notes for your AI agent, all of them ordinary notes you can change. Anything already here is left as it is, and nothing is removed.
          </p>
          <ul className="starter-sets">
            {GENRES.map((g) => (
              <li key={g}>
                <div className="starter-set-head">
                  <b>{PACKS[g].name}</b> <span className="muted">{PACKS[g].about}</span>
                </div>
                <ul className="book-adds muted small">
                  {adds(s.plans[g]).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                <button disabled={busy} onClick={() => void setUp(g)}>
                  Set up as a {PACKS[g].name.toLowerCase()} book
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p className="muted">
            This collection is a <b>{pack.name.toLowerCase()} book</b>, with {s.chapters ? plural(s.chapters, "chapter") : "no chapters yet"}. A chapter is a note of the type {CHAPTER}; what it records is that type's properties, so change them there.
          </p>
          {isOwner && missing.length > 0 && (
            <div className="assistant-setup-item">
              <p className="muted small">Some of the {pack.name.toLowerCase()} pack isn't here: {missing.join(" ")}</p>
              <button disabled={busy} onClick={() => void setUp(pack.genre)}>
                Add what's missing
              </button>
            </div>
          )}
          {canWrite && (
            <div className="assistant-setup-item">
              <p>
                <b>Give a folder's notes a type.</b> <span className="muted">For a manuscript that's here already: every note in the folder with no type becomes a {type}.</span>
              </p>
              <div className="row wrap">
                <input list="book-folders" value={folder} placeholder="Book 1/Manuscript" aria-label="The folder" onChange={(e) => setFolder(e.target.value)} onKeyDown={(e) => e.key === "Enter" && folder.trim() && void mark()} />
                <datalist id="book-folders">
                  {folders.map((f) => (
                    <option key={f} value={f} />
                  ))}
                </datalist>
                <select value={type} aria-label="The type" onChange={(e) => setType(e.target.value)}>
                  {pack.types.map((t) => (
                    <option key={t.name}>{t.name}</option>
                  ))}
                </select>
                <button disabled={busy || !folder.trim()} onClick={() => void mark()}>
                  Give them the type…
                </button>
              </div>
            </div>
          )}
          {isOwner && (
            <button className="quiet" disabled={busy} onClick={() => void stop()}>
              Stop treating this as a book
            </button>
          )}
        </>
      )}
    </section>
  );
}

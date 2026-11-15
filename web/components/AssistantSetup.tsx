// Settings → This collection → AI assistant: what the assistants are given in this collection
// (src/assistantSetup.ts). A note of instructions they follow, a note of memory they add to, a
// folder of skills, and reading whole folders at once. Owners choose; everyone else sees what's on.

import { useEffect, useState } from "react";
import { api, type Vault } from "../lib/api";
import { navigate, noteUrl } from "../lib/router";
import { toast, toastError } from "../ui/overlays";

interface Setup {
  instructions: string | null;
  memory: string | null;
  skills: string | null;
  readFolders: boolean;
}
interface Status {
  setup: Setup;
  defaults: { instructions: string; memory: string; skills: string };
  instructions: { id: number; chars: number; cut: boolean } | null;
  memory: { id: number; lines: number } | null;
  skills: { name: string; path: string; description: string }[];
  size: { notes: number; chars: number; reads: number };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
/** About four characters to a token: "about 12,000 tokens", "under 1,000 tokens". */
const tokens = (chars: number) => (chars < 4000 ? "under 1,000 tokens" : `about ${(Math.round(chars / 4 / 1000) * 1000).toLocaleString("en-GB")} tokens`);

export function AssistantSetup({ vault, onClose }: { vault: Vault; onClose: () => void }) {
  const isOwner = vault.role === "owner";
  const [s, setS] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<{ instructions: string; memory: string; skills: string }>({ instructions: "", memory: "", skills: "" });

  const take = (st: Status) => {
    setS(st);
    setDraft({ instructions: st.setup.instructions ?? st.defaults.instructions, memory: st.setup.memory ?? st.defaults.memory, skills: st.setup.skills ?? st.defaults.skills });
  };
  useEffect(() => {
    setS(null);
    api<Status>(`/vaults/${vault.id}/assistant`).then(take).catch(toastError);
  }, [vault.id]);

  async function save(change: Partial<Setup>, done: string) {
    setBusy(true);
    try {
      take(await api<Status>(`/vaults/${vault.id}/assistant`, { method: "PUT", body: change }));
      toast(done);
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  }
  const open = (id: number) => {
    onClose();
    navigate(noteUrl(vault.id, id));
  };

  if (!s) return null;
  const on = s.setup;
  if (!isOwner && !on.instructions && !on.memory && !on.skills && !on.readFolders) return null;

  /** One of the three places: a tick, where it is, and what's there. */
  const place = (key: "instructions" | "memory" | "skills", label: string, what: string, found: React.ReactNode, openId?: number) => (
    <div className="assistant-setup-item">
      <label className="check">
        <input
          type="checkbox"
          checked={!!on[key]}
          disabled={!isOwner || busy}
          onChange={(e) => void save({ [key]: e.currentTarget.checked ? draft[key] || s.defaults[key] : null }, e.currentTarget.checked ? `${label}: on` : `${label}: off`)}
        />
        <span>
          <b>{label}.</b> {what}
        </span>
      </label>
      {on[key] && (
        <div className="row wrap assistant-setup-where">
          <input
            value={draft[key]}
            aria-label={key === "skills" ? "The skills folder" : `The ${key} note`}
            disabled={!isOwner || busy}
            onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && draft[key].trim() && void save({ [key]: draft[key] }, "Saved")}
          />
          {isOwner && draft[key].trim() && draft[key].trim() !== on[key] && (
            <button disabled={busy} onClick={() => void save({ [key]: draft[key] }, "Saved")}>
              {key === "skills" ? "Use this folder" : "Use this note"}
            </button>
          )}
          {openId !== undefined && <button onClick={() => open(openId)}>Open</button>}
        </div>
      )}
      {on[key] && <p className="muted small">{found}</p>}
    </div>
  );

  return (
    <section className="settings-section assistant-setup">
      <h3>AI assistant</h3>
      <p className="muted">
        What your AI assistants are given in this collection, kept as notes in it. {isOwner ? "Everyone's assistants here use them, so anyone who can edit those notes can change what the assistants do." : "The collection's owners choose these."}
      </p>
      {place(
        "instructions",
        "Instructions",
        "A note the assistant reads at the start of every conversation here, and follows: what the collection is, how to write, what to do and not do.",
        s.instructions ? (s.instructions.chars ? `${plural(s.instructions.chars, "character")}${s.instructions.cut ? ": more than the assistant is given, so the end is left out" : ""}.` : "The note is empty, so there's nothing to follow yet.") : "That note isn't there.",
        s.instructions?.id,
      )}
      {place(
        "memory",
        "Memory",
        "A note the assistant adds a dated line to when you tell it something worth keeping, and reads at the start of every conversation.",
        s.memory ? `${plural(s.memory.lines, "line")} so far. Change or delete them in the note.` : "Nothing yet: the note is made when there's something to remember.",
        s.memory?.id,
      )}
      {place(
        "skills",
        "Skills",
        "A folder where each note is a job done your way (its title is the skill's name). The assistant loads one when a request matches it, or when you name it.",
        s.skills.length ? `${plural(s.skills.length, "skill")}: ${s.skills.map((k) => k.name).join(", ")}.` : "No notes in that folder yet.",
      )}
      <div className="assistant-setup-item">
        <label className="check">
          <input type="checkbox" checked={on.readFolders} disabled={!isOwner || busy} onChange={(e) => void save({ readFolders: e.currentTarget.checked }, e.currentTarget.checked ? "Reading whole folders: on" : "Reading whole folders: off")} />
          <span>
            <b>Read whole folders.</b> Lets the assistant read every note in a folder, or the whole collection, in one go and in order: for a book, or everything on a project.
          </span>
        </label>
        {on.readFolders && (
          <p className="muted small">
            This collection is {plural(s.size.notes, "note")}, {tokens(s.size.chars)}: {s.size.reads === 1 ? "one read" : `${s.size.reads} reads`} to take in all of it. That counts towards the assistant's daily limit each time, and a model can
            only hold so much, so ask for one folder where that's enough.
          </p>
        )}
      </div>
    </section>
  );
}

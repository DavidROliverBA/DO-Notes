// Check this collection (F44 step 4; the server side is src/collectionCheck.ts): the notes whose
// knowledge fields say something needs looking at, in seven lists. Each line opens its note. An
// editor can hand a list to the assistant in the side panel, which gets it with its
// check_collection tool and works through it a few notes at a time.

import { useEffect, useState } from "react";
import { api, type NoteSummary, type Vault } from "../lib/api";
import { navigate, noteUrl } from "../lib/router";
import { formatDate } from "../lib/templates";
import { typeNamed } from "../lib/types";
import { Icon } from "../ui/Icon";
import { PanelToggle } from "../ui/PanelToggle";
import { toastError } from "../ui/overlays";

type CheckKey = "stale" | "changed" | "unknown" | "deprecated" | "contradicts" | "undescribed" | "unverified";
interface CheckNote {
  id: number;
  path: string;
  title: string;
  type: string | null;
}
interface CheckLine extends CheckNote {
  date?: string;
  by?: string;
  others?: CheckNote[];
}
interface Check {
  day: string;
  checked: number;
  sections: { key: CheckKey; count: number; lines: CheckLine[] }[];
}

/** Each list's heading, what it means, and what the assistant is asked to do with it. */
const LISTS: Record<CheckKey, { title: string; about: string; ask: string }> = {
  stale: {
    title: "Past their stale-after date",
    about: "These said when to look at them again, and that day has come.",
    ask: "For each: read the note, say whether what it says still looks right and what would need checking, and suggest a new stale_after date only if the note gives a reason for one.",
  },
  changed: {
    title: "Changed since verified",
    about: "Their text or properties have changed since they were last marked as verified.",
    ask: "For each: read the note and the sources it names, and say whether they still bear it out. Mark it as verified only if they do; otherwise tell me what's wrong.",
  },
  unknown: {
    title: "Verified somewhere else",
    about: "These arrived already marked as verified (an import, say), so a change since can't be told. Mark one as verified here and it's watched from then on.",
    ask: "For each: read the note and the sources it names, and say whether they bear it out. Mark it as verified only if they do; otherwise tell me what's wrong.",
  },
  deprecated: {
    title: "Deprecated, but still linked to",
    about: "Their status is deprecated, and notes that aren't deprecated still link to them.",
    ask: "For each: read the note and the notes that link to it, and say for each link whether it should point at something newer (what supersedes the note, if it says) or stay as it is.",
  },
  contradicts: {
    title: "Contradictions",
    about: "One note of each pair says it contradicts the other.",
    ask: "For each pair: read both notes, say exactly where they disagree, and which of them its sources support, if either.",
  },
  undescribed: {
    title: "No description",
    about: "Notes with no one-line description. Daily notes are left out.",
    ask: "For each: read the note and fill in a one-sentence description with set_knowledge_fields.",
  },
  unverified: {
    title: "Never verified",
    about: "Nobody, and no assistant, has marked these as verified. Daily notes are left out.",
    ask: "For each: read the note and the sources it names. Where the sources bear it out, mark it as verified; where it names none, or they don't, tell me.",
  },
};

/** What the assistant is asked for one list. */
export const checkRequest = (key: CheckKey) =>
  `Work through the “${LISTS[key].title}” list from this collection's check, a few notes at a time. Get the list with check_collection (only: "${key}"). ${LISTS[key].ask} Start with the first five, then ask me whether to go on.`;

const SHOWN = 10;
const day = (d: string) => formatDate(new Date(d.length === 10 ? `${d}T12:00:00` : d), "D MMM YYYY");
const who = (by: string) => (by.startsWith("human:") ? by.slice(6) : by);

interface Props {
  vault: Vault;
  notes: NoteSummary[];
  leftOpen: boolean;
  onToggleLeft: () => void;
  rightOpen: boolean;
  onToggleRight: () => void;
  onNavigate: () => void;
  /** Hand a request to the assistant in the side panel. */
  onAsk: (text: string) => void;
}

export function CheckPage(p: Props) {
  const [check, setCheck] = useState<Check | null>(null);
  const [all, setAll] = useState<Set<CheckKey>>(new Set());
  const canWrite = p.vault.role !== "viewer";

  // Reload whenever a note changes anywhere in the collection.
  useEffect(() => {
    api<Check>(`/vaults/${p.vault.id}/knowledge-check`).then(setCheck, toastError);
  }, [p.vault.id, p.notes]);

  const open = (id: number) => {
    navigate(noteUrl(p.vault.id, id));
    p.onNavigate();
  };
  const noteLink = (n: CheckNote) => (
    <button className="link" onClick={() => open(n.id)}>
      {n.type && <Icon name={typeNamed(n.type)?.icon ?? "shapes"} size={14} />} {n.title}
    </button>
  );
  const found = (check?.sections ?? []).filter((s) => s.count > 0);

  return (
    <div className="tasks-page check-page">
      <header className="note-header">
        <PanelToggle side="left" open={p.leftOpen} onToggle={p.onToggleLeft} />
        <h1 className="note-title type-title">
          <Icon name="flag" /> Check <span className="count">{check ? `${check.checked} ${check.checked === 1 ? "note" : "notes"}` : ""}</span>
        </h1>
        <div className="note-actions">
          <PanelToggle side="right" open={p.rightOpen} onToggle={p.onToggleRight} />
        </div>
      </header>
      <div className="type-body">
        {check === null ? (
          <div className="loading-bar" />
        ) : found.length === 0 ? (
          <p className="muted">
            {check.checked === 0
              ? "No notes to check yet."
              : "Nothing needs looking at: every note has a description and has been verified, none is stale or changed, and no two contradict each other."}
          </p>
        ) : (
          <>
            <p className="muted small check-about">What this collection's notes say about themselves, in their knowledge fields. Choose a note to open it.</p>
            {found.map((s) => {
              const lines = all.has(s.key) ? s.lines : s.lines.slice(0, SHOWN);
              return (
                <section key={s.key} className="type-group check-group" data-check={s.key}>
                  <h3>
                    {LISTS[s.key].title} <span className="count">{s.count}</span>
                  </h3>
                  <p className="muted small">{LISTS[s.key].about}</p>
                  <ul className="task-list check-list">
                    {lines.map((l) => (
                      <li key={`${l.id}:${l.others?.[0]?.id ?? ""}`}>
                        <span className="task-text">
                          {noteLink(l)}
                          {s.key === "contradicts" && l.others?.[0] && <> contradicts {noteLink(l.others[0])}</>}
                          {s.key === "deprecated" && l.others && (
                            <span className="check-others">
                              {" "}
                              linked from{" "}
                              {l.others.slice(0, 3).map((o, i) => (
                                <span key={o.id}>
                                  {i > 0 && ", "}
                                  {noteLink(o)}
                                </span>
                              ))}
                              {l.others.length > 3 && ` and ${l.others.length - 3} more`}
                            </span>
                          )}
                        </span>
                        {s.key === "stale" && l.date && <span className="due overdue">{day(l.date)}</span>}
                        {(s.key === "changed" || s.key === "unknown") && l.by && (
                          <span className="due">
                            {who(l.by)}
                            {l.date ? `, ${day(l.date)}` : ""}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                  <div className="row wrap check-actions">
                    {s.count > lines.length && !all.has(s.key) && (
                      <button className="quiet" onClick={() => setAll(new Set([...all, s.key]))}>
                        Show {s.lines.length < s.count ? `the first ${s.lines.length}` : `all ${s.count}`}
                      </button>
                    )}
                    {all.has(s.key) && s.lines.length < s.count && <span className="muted small">The first {s.lines.length} of {s.count}.</span>}
                    {canWrite && (
                      <button className="quiet" onClick={() => p.onAsk(checkRequest(s.key))} data-ask={s.key}>
                        <Icon name="sparkle" size={14} /> Ask your agent to work through these
                      </button>
                    )}
                  </div>
                </section>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}

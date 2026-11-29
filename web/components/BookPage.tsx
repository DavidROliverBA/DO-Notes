// The Book page (F45 step 2; the server side is src/bookFacts.ts): a book's chapters in order,
// with what each records (its facts, kept as its properties) and whether those are up to date
// with its text. An editor hands filling them in to the agent in the side panel, a chapter at a
// time or every chapter that needs it, and makes notes for names the chapters use that have none.

import { useEffect, useState } from "react";
import { type Book, PACKS } from "../../src/bookPacks";
import { api, type NoteSummary, type Vault } from "../lib/api";
import { askAgent, REQUESTS } from "../lib/agentAsk";
import { drawBookBoard } from "../lib/book";
import { navigate, noteUrl } from "../lib/router";
import { Icon } from "../ui/Icon";
import { PanelToggle } from "../ui/PanelToggle";
import { toast, toastError } from "../ui/overlays";

type State = "none" | "current" | "stale";
interface Fact {
  name: string;
  kind: "text" | "select" | "relation" | "list";
  type?: string;
}
interface Chapter {
  id: number;
  path: string;
  title: string;
  book: string;
  words: number;
  state: State;
  facts: Record<string, string | string[] | null>;
  filled: string[];
  at: string | null;
  by: string | null;
}
interface Chapters {
  book: Book | null;
  hasType: boolean;
  facts: Fact[];
  chapters: Chapter[];
  missing: { type: string; name: string; chapters: number }[];
}

const STATE: Record<State, string> = { none: "Not filled in", stale: "Text changed since", current: "Up to date" };
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
/** A fact's value in words: links as their names. */
const said = (v: string | string[] | null) =>
  (Array.isArray(v) ? v : v === null ? [] : [v])
    .map((x) => x.replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g, (_m, t: string, alias?: string) => alias || t.split("/").pop()!))
    .join(", ");

interface Props {
  vault: Vault;
  notes: NoteSummary[];
  leftOpen: boolean;
  onToggleLeft: () => void;
  rightOpen: boolean;
  onToggleRight: () => void;
  onNavigate: () => void;
}

export function BookPage(p: Props) {
  const [data, setData] = useState<Chapters | null>(null);
  const canWrite = p.vault.role !== "viewer";
  const at = `/vaults/${p.vault.id}/book`;

  const load = () => api<Chapters>(`${at}/chapters`).then(setData, toastError);
  // Reload whenever a note changes anywhere in the collection.
  useEffect(() => void load(), [p.vault.id, p.notes]);

  const open = (id: number) => {
    navigate(noteUrl(p.vault.id, id));
    p.onNavigate();
  };

  /** The agent does the reading itself, a chapter at a time, and reports in the side panel. */
  function fill(list: Chapter[]) {
    if (!list.length) return;
    askAgent(REQUESTS.chapterFacts(list.map((c) => c.title), list.length > 1 && list.length === todo.length));
  }

  async function make(type: string, names: string[]) {
    try {
      const r = await api<{ made: { id: number }[] }>(`${at}/missing`, { body: { type, names } });
      toast(r.made.length ? `Made ${plural(r.made.length, `${type} note`)}` : "Those have notes already");
      void load();
    } catch (e) {
      toastError(e);
    }
  }

  const chapters = data?.chapters ?? [];
  const todo = chapters.filter((c) => c.state !== "current" && c.words > 0);
  const books = [...new Set(chapters.map((c) => c.book))];
  const others = (data?.facts ?? []).filter((f) => f.name !== "description");
  const missingTypes = [...new Set((data?.missing ?? []).map((m) => m.type))];

  return (
    <div className="tasks-page book-page">
      <header className="note-header">
        <PanelToggle side="left" open={p.leftOpen} onToggle={p.onToggleLeft} />
        <h1 className="note-title type-title">
          <Icon name="book" /> Book <span className="count">{data ? plural(chapters.length, "chapter") : ""}</span>
        </h1>
        <div className="note-actions">
          {data?.book && canWrite && (
            <>
              <button className="quiet book-board" title={PACKS[data.book.genre].cast.about} onClick={() => void drawBookBoard(p.vault.id, "cast", p.onNavigate)}>
                <Icon name="shapes" size={16} /> {PACKS[data.book.genre].cast.board}
              </button>
              <button className="quiet book-board" title={PACKS[data.book.genre].threads.about} onClick={() => void drawBookBoard(p.vault.id, "threads", p.onNavigate)}>
                <Icon name="shapes" size={16} /> {PACKS[data.book.genre].threads.board}
              </button>
            </>
          )}
          <PanelToggle side="right" open={p.rightOpen} onToggle={p.onToggleRight} />
        </div>
      </header>
      <div className="type-body">
        {data === null ? (
          <div className="loading-bar" />
        ) : chapters.length === 0 ? (
          <p className="muted">
            {data.hasType
              ? "No chapters yet. A chapter is a note of the type Chapter: make one, or give a folder's notes the type in Settings → This collection → Book."
              : "This collection isn't set up as a book yet. Its owner does that in Settings → This collection → Book."}
          </p>
        ) : (
          <>
            <p className="muted small check-about">
              What each chapter says, kept as its properties. Your agent fills them in from the chapter's text; anything you write or change yourself is yours, and is never overwritten.
            </p>
            {canWrite && (
              <div className="row wrap book-run" aria-live="polite">
                {todo.length ? (
                  <button className="primary" onClick={() => fill(todo)}>
                    <Icon name="sparkle" size={16} /> Fill in {todo.length === chapters.length ? (todo.length === 1 ? "the chapter" : `all ${todo.length} chapters`) : plural(todo.length, "chapter")}
                  </button>
                ) : (
                  <span className="muted small">Every chapter's facts are up to date with its text.</span>
                )}
              </div>
            )}
            {data.missing.length > 0 && (
              <section className="type-group book-missing">
                <h3>
                  Named in chapters, with no note yet <span className="count">{data.missing.length}</span>
                </h3>
                {missingTypes.map((type) => {
                  const names = data.missing.filter((m) => m.type === type);
                  return (
                    <div key={type} className="row wrap">
                      <span>
                        <b>{type}:</b> {names.map((m) => `${m.name}${m.chapters > 1 ? ` (${m.chapters})` : ""}`).join(", ")}
                      </span>
                      {canWrite && (
                        <button className="quiet" onClick={() => void make(type, names.map((m) => m.name))}>
                          Make {names.length === 1 ? "its note" : `these ${names.length} notes`}
                        </button>
                      )}
                    </div>
                  );
                })}
              </section>
            )}
            {books.map((b) => (
              <section key={b} className="type-group book-group">
                {(books.length > 1 || b) && <h3>{b || "Not in a folder"}</h3>}
                <ul className="task-list book-chapters">
                  {chapters
                    .filter((c) => c.book === b)
                    .map((c) => (
                      <li key={c.id} data-state={c.state}>
                        <div className="book-chapter-head">
                          <button className="link" onClick={() => open(c.id)}>
                            {c.title}
                          </button>
                          <span className="book-state" data-state={c.state} title={c.at ? `Filled in ${new Date(c.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}${c.by ? ` by ${c.by}` : ""}` : undefined}>
                            {STATE[c.state]}
                          </span>
                          <span className="muted small">{plural(c.words, "word")}</span>
                          {canWrite && c.words > 0 && (
                            <button className="quiet" onClick={() => fill([c])} aria-label={`Fill in the facts of ${c.title}`}>
                              {c.state === "none" ? "Fill in" : "Fill in again"}
                            </button>
                          )}
                        </div>
                        {c.facts.description && <p className="book-summary">{said(c.facts.description)}</p>}
                        {others.some((f) => c.facts[f.name]) && (
                          <dl className="book-facts">
                            {others
                              .filter((f) => c.facts[f.name])
                              .map((f) => (
                                <div key={f.name}>
                                  <dt>{f.name}</dt>
                                  <dd>{said(c.facts[f.name]!)}</dd>
                                </div>
                              ))}
                          </dl>
                        )}
                      </li>
                    ))}
                </ul>
              </section>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

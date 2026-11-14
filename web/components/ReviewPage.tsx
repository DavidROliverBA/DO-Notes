// Review of saved articles (src/review.ts): the Weblinks with a saved article that are due today,
// one at a time, with their summary and key points. Remembered brings one back later each time,
// Again tomorrow, Stop never; Quiz me asks your assistant for questions to answer in your head.

import { useEffect, useState } from "react";
import { api, type Vault } from "../lib/api";
import { navigate, noteUrl } from "../lib/router";
import { Icon } from "../ui/Icon";
import { PanelToggle } from "../ui/PanelToggle";
import { toast, toastError } from "../ui/overlays";

interface Card {
  noteId: number;
  path: string;
  title: string;
  site: string;
  saved: string | null;
  summary: string;
  points: string[];
  step: number;
  isNew: boolean;
}
interface Due {
  cards: Card[];
  due: number;
  newToday: number;
  inReview: number;
  waiting: number;
}
type Answer = "remembered" | "again" | "stop";

const INTERVALS = [1, 3, 7, 14, 30, 60, 120, 240];
const days = (n: number) => (n === 1 ? "tomorrow" : n < 14 ? `in ${n} days` : n < 60 ? `in ${Math.round(n / 7)} weeks` : `in ${Math.round(n / 30)} months`);

interface Props {
  vault: Vault;
  leftOpen: boolean;
  onToggleLeft: () => void;
  rightOpen: boolean;
  onToggleRight: () => void;
  onNavigate: () => void;
}

export function ReviewPage(p: Props) {
  const [state, setState] = useState<Due | null>(null);
  const [at, setAt] = useState(0);
  const [quiz, setQuiz] = useState<{ q: string; a: string }[] | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () =>
    api<Due>(`/vaults/${p.vault.id}/review`).then(
      (d) => (setState(d), setAt(0), setQuiz(null)),
      (e) => (toastError(e), setState({ cards: [], due: 0, newToday: 0, inReview: 0, waiting: 0 })),
    );
  useEffect(() => void load(), [p.vault.id]);

  const card = state?.cards[at];
  const answer = async (a: Answer) => {
    if (!card || busy) return;
    setBusy(true);
    try {
      await api(`/vaults/${p.vault.id}/review/${card.noteId}`, { body: { answer: a } });
      if (a === "stop") toast(`“${card.title}” won't come up for review again`);
      setQuiz(null);
      setAt((i) => i + 1);
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };
  const askQuiz = async () => {
    if (!card || busy) return;
    setBusy(true);
    try {
      setQuiz((await api<{ questions: { q: string; a: string }[] }>(`/vaults/${p.vault.id}/review/${card.noteId}/quiz`, { body: {} })).questions);
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };
  const open = () => {
    if (!card) return;
    navigate(noteUrl(p.vault.id, card.noteId));
    p.onNavigate();
  };

  return (
    <div className="tasks-page review-page">
      <header className="note-header">
        <PanelToggle side="left" open={p.leftOpen} onToggle={p.onToggleLeft} />
        <h1 className="note-title type-title">
          <Icon name="history" /> Review
        </h1>
        <div className="note-actions">
          <PanelToggle side="right" open={p.rightOpen} onToggle={p.onToggleRight} />
        </div>
      </header>
      <div className="type-body review-body">
        {state === null ? (
          <div className="loading-bar" />
        ) : !card ? (
          <div className="review-done">
            <h2>{state.cards.length ? "That's today's review done" : "Nothing to review today"}</h2>
            <p className="muted">
              Articles you save come back here to remind you of them: tomorrow, then in three days, a week, two weeks, a month and longer, each time you remember one. Up to ten new ones join each day.
              {state.inReview ? ` ${state.inReview.toLocaleString("en-GB")} in review.` : ""}
              {state.waiting ? ` ${state.waiting.toLocaleString("en-GB")} still to join.` : ""}
            </p>
          </div>
        ) : (
          <article className="review-card" aria-label={`Review: ${card.title}`}>
            <p className="review-count muted">
              {at + 1} of {state.cards.length}
              {card.isNew ? " · new" : ""}
              {card.site ? ` · ${card.site}` : ""}
              {card.saved ? ` · saved ${card.saved}` : ""}
            </p>
            <h2>
              <button className="link" onClick={open}>
                {card.title}
              </button>
            </h2>
            {card.summary ? <p>{card.summary}</p> : <p className="muted">No summary yet: open the note and choose ⋯ → Add → Summarise article, or read it again.</p>}
            {card.points.length > 0 && (
              <ul>
                {card.points.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            )}
            {quiz && (
              <ol className="review-quiz">
                {quiz.map((x, i) => (
                  <li key={i}>
                    <details>
                      <summary>{x.q}</summary>
                      <p>{x.a}</p>
                    </details>
                  </li>
                ))}
              </ol>
            )}
            <div className="review-actions">
              <button className="quiet" onClick={() => void askQuiz()} disabled={busy || !!quiz}>
                <Icon name="sparkle" size={16} /> Quiz me
              </button>
              <button className="quiet" onClick={open}>
                <Icon name="file" size={16} /> Open
              </button>
              <span className="spacer" />
              <button className="quiet" onClick={() => void answer("stop")} disabled={busy} title="Don't bring this one back">
                Stop
              </button>
              <button onClick={() => void answer("again")} disabled={busy} title="See it again tomorrow">
                Again
              </button>
              <button className="primary" onClick={() => void answer("remembered")} disabled={busy} title={`See it again ${days(INTERVALS[Math.min(card.step, INTERVALS.length - 1)]!)}`}>
                Remembered
              </button>
            </div>
          </article>
        )}
      </div>
    </div>
  );
}

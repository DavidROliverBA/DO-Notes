// A conversation with an agent on this Mac, on screen (F46 step 2; web/lib/acp.ts holds it).
// The same shape as the built-in assistant's chat (AiChat.tsx), drawn from what the agent sends
// over ACP: its reply as it arrives, its thinking folded away, each tool as a quiet line with
// its state, its plan, and its questions ("may I do this?") with the choices it offers.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { NoteSummary } from "../lib/api";
import type { AgentSession, Item } from "../lib/acp";
import { renderMarkdown } from "../lib/render";
import { Icon } from "../ui/Icon";

interface Props {
  session: AgentSession;
  vaultId: number;
  notes: NoteSummary[];
  notePath?: string;
  onOpenLink: (target: string) => void;
  /** The agent picker. */
  header?: React.ReactNode;
  onKeep?: () => void;
  onDiscard?: () => void;
}

const TOOL_ICON: Record<string, string> = { read: "file", edit: "edit", delete: "trash", move: "folder", search: "search", execute: "play", think: "lightbulb", fetch: "globe" };
const STATE_WORD: Record<string, string> = { pending: "waiting", in_progress: "working", completed: "", failed: "failed", cancelled: "stopped" };
/** The order a person expects the choices in: yes before no, once before always. */
const ORDER = ["allow_once", "allow_always", "reject_once", "reject_always"];

export function AgentChat(p: Props) {
  const s = p.session;
  useSyncExternalStore(s.subscribe, s.snapshot);
  const [draft, setDraft] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useEffect(() => {
    const el = list.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  });

  const html = (md: string) => renderMarkdown(md, p.vaultId, p.notes, p.notePath);
  const onClick = (e: React.MouseEvent) => {
    const link = (e.target as HTMLElement).closest("a.internal-link") as HTMLAnchorElement | null;
    if (link) {
      e.preventDefault();
      p.onOpenLink(link.dataset.target!);
    }
  };
  const send = () => {
    const t = draft.trim();
    if (!t || s.status !== "ready") return;
    setDraft("");
    stick.current = true;
    void s.send(t);
  };
  // What the agent offers after "/", while the message is only a command's start.
  const offered = draft.startsWith("/") && !/\s/.test(draft) ? s.commands.filter((c) => `/${c.name}`.startsWith(draft)).slice(0, 6) : [];
  const usage = s.usage;
  const cost = usage?.cost ? new Intl.NumberFormat("en-GB", { style: "currency", currency: usage.cost.currency }).format(usage.cost.amount) : "";
  const full = usage && usage.size ? Math.round((usage.used / usage.size) * 100) : null;

  return (
    <div className="ai-chat agent-chat" data-status={s.status} onClick={onClick}>
      <header className="ai-chat-head">
        <div className="ai-chat-title">{p.header}</div>
        {(cost || full !== null) && (
          <span className="ai-cost" title={`${cost ? `The agent says this conversation has cost ${cost}. ` : ""}${full !== null ? `Its context is ${full}% full.` : ""}`}>
            {cost || `${full}% full`}
          </span>
        )}
        {p.onKeep && (
          <button className="icon-btn" onClick={p.onKeep} disabled={s.empty || s.busy} aria-label="Save as a note" title="Save as a note">
            <Icon name="check-plain" />
          </button>
        )}
        {p.onDiscard && (
          <button className="icon-btn" onClick={p.onDiscard} aria-label="Discard and start a new conversation" title="Discard and start a new conversation">
            <Icon name="new-chat" />
          </button>
        )}
      </header>
      {s.options.length > 0 && (
        <div className="agent-options">
          {s.options.map((o) => (
            <label key={o.id}>
              <span className="muted small">{o.name}</span>
              <select value={o.value} aria-label={o.name} disabled={s.busy} onChange={(e) => void s.setOption(o.id, e.target.value)}>
                {o.choices.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}
      <div
        className="ai-messages"
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
        aria-live="polite"
      >
        {s.status === "starting" && <p className="muted ai-hint">Starting {s.agentName} on this Mac…</p>}
        {s.empty && s.status === "ready" && (
          <p className="muted ai-hint">
            {s.title} is running on this Mac, as you. Ask it to find, write or tidy; it asks before a change it isn't sure you want.
          </p>
        )}
        {s.items.map((i, n) => (
          <ItemView key={n} item={i} html={html} />
        ))}
        {s.status === "busy" && !s.asking && (
          <div className="ai-thinking" aria-label="Working">
            <span />
            <span />
            <span />
          </div>
        )}
        {s.asking && (
          <div className="ai-pending">
            <div className="ai-change agent-ask" role="group" aria-label="The agent is asking">
              <div className="ai-change-head">
                <Icon name="flag" size={16} />
                <b>{s.asking.title}</b>
              </div>
              <p className="muted ai-change-note">{s.title} is asking before it does this.</p>
              <div className="dialog-actions">
                {[...s.asking.options]
                  .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))
                  .reverse()
                  .map((o) => (
                    <button key={o.optionId} className={o.kind === "allow_once" ? "primary" : ""} data-kind={o.kind} onClick={() => s.decide(o.optionId)}>
                      {o.name}
                    </button>
                  ))}
              </div>
            </div>
          </div>
        )}
      </div>
      {offered.length > 0 && (
        <ul className="agent-commands" aria-label="The agent's commands">
          {offered.map((c) => (
            <li key={c.name}>
              <button type="button" onClick={() => setDraft(`/${c.name} `)}>
                <b>/{c.name}</b> <span className="muted">{c.description}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="ai-input"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          value={draft}
          autoFocus
          rows={1}
          disabled={s.status === "ended"}
          placeholder={s.status === "ended" ? "This conversation has ended" : `Ask ${s.title}…`}
          aria-label={`Message ${s.title}`}
          onChange={(e) => {
            setDraft(e.target.value);
            const t = e.currentTarget;
            t.style.height = "auto";
            t.style.height = `${Math.min(t.scrollHeight, 160)}px`;
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            } else if (e.key === "Escape" && s.status === "busy") {
              e.preventDefault();
              s.stop();
            }
          }}
        />
        {s.status === "busy" ? (
          <button type="button" className="icon-btn" onClick={() => s.stop()} aria-label="Stop">
            <Icon name="stop" />
          </button>
        ) : (
          <button type="submit" className="icon-btn send" disabled={!draft.trim() || s.status !== "ready"} aria-label="Send">
            <Icon name="send" />
          </button>
        )}
      </form>
    </div>
  );
}

function ItemView({ item, html }: { item: Item; html: (md: string) => string }) {
  if (item.kind === "you") return <div className="ai-msg ai-you">{item.text}</div>;
  if (item.kind === "reply") return <div className="ai-msg ai-reply markdown" dangerouslySetInnerHTML={{ __html: html(item.text) }} />;
  if (item.kind === "thought")
    return (
      <details className="agent-thought">
        <summary>Thinking</summary>
        <div className="muted small">{item.text}</div>
      </details>
    );
  if (item.kind === "tool") {
    const bad = item.status === "failed" || item.status === "cancelled";
    const word = STATE_WORD[item.status] ?? "";
    return (
      <div className={`ai-tool agent-tool${bad ? " failed" : ""}`} data-status={item.status}>
        <Icon name={bad ? "x" : item.status === "completed" ? "check-plain" : (TOOL_ICON[item.toolKind] ?? "sparkle")} size={14} /> {item.title}
        {word && <span className="muted"> · {word}</span>}
      </div>
    );
  }
  if (item.kind === "plan")
    return (
      <ol className="agent-plan" aria-label="The agent's plan">
        {item.entries.map((e, i) => (
          <li key={i} data-status={e.status}>
            {e.content}
          </li>
        ))}
      </ol>
    );
  return item.tone === "error" ? (
    <p className="ai-error" role="alert">
      {item.text}
    </p>
  ) : (
    <p className="notice ai-notice">{item.text}</p>
  );
}

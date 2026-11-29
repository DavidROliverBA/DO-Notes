// The agent tab of the side panel (⌘J): one conversation with an agent on this Mac (F46), which
// follows you from note to note. ✓ saves it as a note in AI/, ✗ throws it away. The conversation
// lives in this module, so it survives the panel closing and changing notes.
//
// DO Notes calls no AI itself. The agent is a program you run (Claude, or any other that speaks
// the Agent Client Protocol), started by the helper on this Mac (web/lib/agentHelper.ts) and
// given DO Notes's tools for the collection you're in. Where there's no helper (another browser,
// the iPhone), the tab says how to use DO Notes from an agent's own app, and a request a button
// would have sent is offered to copy.

import { useEffect, useSyncExternalStore } from "react";
import { normalisePath } from "../../src/markdown";
import { AgentSession } from "../lib/acp";
import { connectHelper, type HelperAgent, helperIsThere, isPaired } from "../lib/agentHelper";
import { panel } from "../lib/aiPanel";
import { api, type Note, type NoteSummary } from "../lib/api";
import { navigate, noteUrl } from "../lib/router";
import { openSettings } from "../lib/settings";
import { formatDate } from "../lib/templates";
import { toast, toastError } from "../ui/overlays";
import { AgentChat } from "./AgentChat";

let agent: AgentSession | null = null;
let seq = 0;
const listeners = new Set<() => void>();
const changed = () => {
  seq++;
  listeners.forEach((f) => f());
};
const setAgent = (a: AgentSession | null) => {
  if (agent && agent !== a) agent.close();
  agent = a;
  panel.agent = a !== null;
  changed();
};

/** The agents the helper on this Mac names; null until asked, [] when there's none to use. */
let helperAgents: HelperAgent[] | null = null;
/** Why there are none: no helper answers, or this browser isn't paired with it. */
let helperState: "absent" | "unpaired" | "paired" = "absent";
let askingHelper = false;
function loadHelperAgents(again = false) {
  if (askingHelper || (helperAgents !== null && !again)) return;
  askingHelper = true;
  (async () => {
    if (!isPaired()) {
      helperState = (await helperIsThere()) ? "unpaired" : "absent";
      helperAgents = [];
      return;
    }
    try {
      const h = await connectHelper();
      helperAgents = h.agents;
      helperState = "paired";
      h.close();
    } catch {
      helperAgents = [];
      helperState = (await helperIsThere()) ? "unpaired" : "absent";
    }
  })().finally(() => {
    askingHelper = false;
    changed();
  });
}

const AGENT_PREFIX = "agent:";
const lastChoice = () => {
  try {
    return localStorage.getItem("cp:ai") ?? "";
  } catch {
    return "";
  }
};

/** Where the person is, read at each send: the panel follows them between notes. */
const here = { vaultId: 0, noteId: null as number | null, notes: [] as NoteSummary[] };

/** An agent's conversation for a collection: it's told where it is, and what's open at each send. */
const newAgent = (id: string, name: string, vaultId: number) =>
  new AgentSession(id, name, `v${vaultId}`, {
    vaultId,
    open: () => {
      const n = here.noteId === null ? undefined : here.notes.find((x) => x.id === here.noteId);
      return n ? { title: n.title, path: n.path } : null;
    },
  });
const startAgent = (a: HelperAgent, vaultId: number) => {
  try {
    localStorage.setItem("cp:ai", `${AGENT_PREFIX}${a.id}`);
  } catch {}
  setAgent(newAgent(a.id, a.name, vaultId));
};

/** A request to send in a new conversation as soon as the panel has one (a button's job, a
 *  week's journal to reflect on). With no agent to send it to, the panel offers it to copy. */
let queued: string | null = null;
export function askInPanel(text: string) {
  queued = text;
  // A fresh conversation with the same agent, unless this one hasn't been used yet.
  if (agent && (!agent.empty || agent.status === "ended")) setAgent(newAgent(agent.agentId, agent.agentName, here.vaultId));
  else changed();
}

interface Props {
  vaultId: number;
  noteId: number | null;
  notes: NoteSummary[];
  you: string;
  onOpenLink: (target: string) => void;
}

export function AiPanel(p: Props) {
  const ticks = useSyncExternalStore(
    (f) => (listeners.add(f), () => void listeners.delete(f)),
    () => seq + (queued ? 0.5 : 0),
  );
  here.vaultId = p.vaultId;
  here.noteId = p.noteId;
  here.notes = p.notes;
  const session = agent;
  const agents = helperAgents;
  useEffect(() => loadHelperAgents(), []);
  // The agent's own state (starting, ready), so a queued request goes when it can take one.
  const agentTick = useSyncExternalStore(session?.subscribe ?? (() => () => {}), session?.snapshot ?? (() => 0));

  useEffect(() => {
    if (agents === null || session || !agents.length) return;
    // The one used last, else the first the helper names.
    const last = lastChoice();
    startAgent(agents.find((a) => `${AGENT_PREFIX}${a.id}` === last) ?? agents[0]!, p.vaultId);
  }, [agents, session]);
  // An agent works in one collection's folder: another collection is another conversation.
  useEffect(() => {
    if (session && session.key !== `v${p.vaultId}`) setAgent(newAgent(session.agentId, session.agentName, p.vaultId));
  }, [session, p.vaultId]);
  useEffect(() => {
    if (!queued || !session || session.status !== "ready" || !session.empty) return;
    const text = queued;
    queued = null;
    void session.send(text);
  }, [session, ticks, agentTick]);

  if (agents === null) return <div className="ai-panel" />;
  if (!session) {
    const request = queued;
    return (
      <div className="ai-panel ai-empty" data-helper={helperState}>
        <p>
          <b>No agent on this Mac yet.</b> DO Notes works with an AI agent you run yourself, such as Claude. It reads and changes your notes with DO Notes's own tools, as you.
        </p>
        {helperState === "unpaired" ? (
          <p className="muted">The agent helper is running here. Pair this browser with it in Settings.</p>
        ) : (
          <p className="muted">
            On this Mac: install the agent helper, then pair this browser with it in Settings. Anywhere else, connect DO Notes to your agent's own app (Settings → Connections) and work from there.
          </p>
        )}
        <div className="row wrap">
          <button className="primary" onClick={() => openSettings("assistants")}>
            Agents on this Mac…
          </button>
          <button onClick={() => loadHelperAgents(true)}>Look again</button>
        </div>
        {request && (
          <div className="ai-change agent-request">
            <p className="muted small">What was asked for, to give to your agent:</p>
            <p className="agent-request-text">{request}</p>
            <div className="dialog-actions">
              <button
                onClick={() => {
                  queued = null;
                  changed();
                }}
              >
                Dismiss
              </button>
              <button
                className="primary"
                onClick={() =>
                  void navigator.clipboard.writeText(request).then(
                    () => toast("Copied: paste it into your agent"),
                    () => toast("It couldn't be copied here: select the words and copy them"),
                  )
                }
              >
                Copy the request
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  const again = () => setAgent(newAgent(session.agentId, session.agentName, p.vaultId));
  /** Keep the conversation as a note in AI/, named for its first request. */
  async function keep() {
    const first = session!.items.find((i) => i.kind === "you");
    const topic = ((first?.kind === "you" ? first.text : "") || "Conversation").replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 50);
    const date = formatDate(new Date(), "YYYY-MM-DD");
    const body = `---\nassistant: ${session!.title}\ndate: ${date}\ntags:\n  - ai\n---\n\n${session!.transcript(p.you)}\n`;
    try {
      let path = normalisePath(`AI/${date} ${topic}`);
      for (let i = 2; p.notes.some((n) => n.path.toLowerCase() === path.toLowerCase()); i++) path = normalisePath(`AI/${date} ${topic} ${i}`);
      const n = await api<Note>(`/vaults/${p.vaultId}/notes`, { body: { path, content: body } });
      toast(`Saved as ${n.path.replace(/\.md$/, "")}`, { action: { label: "Open", run: () => navigate(noteUrl(p.vaultId, n.id)) } });
      again();
    } catch (e) {
      toastError(e);
    }
  }

  return (
    <div className="ai-panel">
      <AgentChat
        key={seq}
        session={session}
        vaultId={p.vaultId}
        notes={p.notes}
        notePath={p.noteId == null ? undefined : p.notes.find((n) => n.id === p.noteId)?.path}
        onOpenLink={p.onOpenLink}
        onKeep={() => void keep()}
        onDiscard={again}
        header={
          agents.length > 1 ? (
            <select
              className="ai-picker"
              value={session.agentId}
              aria-label="Agent"
              onChange={(e) => {
                const a = agents.find((x) => x.id === e.target.value);
                if (a) startAgent(a, p.vaultId);
              }}
            >
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="ai-picker-one">{session.title}</span>
          )
        }
      />
    </div>
  );
}

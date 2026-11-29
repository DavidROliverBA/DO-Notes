// A conversation with an agent on this Mac, over ACP (F46 step 2, docs/design/F46.md).
//
// The agent is a program the person runs themselves (Claude, or any other that speaks the Agent
// Client Protocol). The helper (web/lib/agentHelper.ts) starts it and passes lines; this file
// is the ACP client: it says hello, opens a session, sends what the person types, and turns
// what the agent sends back (pieces of its reply, its thinking, the tools it uses, its plan,
// its questions) into a list the panel draws. The protocol itself is the official library's.
//
// Nothing here calls a model, holds a key, or runs a tool: the agent does all three.

import { client, type ClientConnection, type ContentBlock, type McpServer, methods, PROTOCOL_VERSION, type RequestPermissionRequest, type RequestPermissionResponse, type SessionConfigOption, type SessionUpdate, type StopReason, type Stream } from "@agentclientprotocol/sdk";
import { type AgentChannel, connectHelper, type Helper } from "./agentHelper";
import { api } from "./api";

export type ToolStatus = "pending" | "in_progress" | "completed" | "failed" | "cancelled";

/** One thing in the conversation, in the order it happened. */
export type Item =
  | { kind: "you"; text: string }
  | { kind: "reply"; text: string; messageId?: string }
  | { kind: "thought"; text: string; messageId?: string }
  | { kind: "tool"; id: string; title: string; toolKind: string; status: ToolStatus }
  | { kind: "plan"; entries: { content: string; status: string }[] }
  | { kind: "said"; text: string; tone: "info" | "error" };

/** A question the agent is waiting on: may it do this? */
export interface Asking {
  toolCallId: string;
  title: string;
  options: { optionId: string; name: string; kind: string }[];
}

/** A menu the agent offers (its model, its mode, how hard it thinks). */
export interface Option {
  id: string;
  name: string;
  category: string;
  value: string;
  choices: { value: string; name: string }[];
}

export type Status = "starting" | "ready" | "busy" | "ended";

/** Where the agent is working: the collection, and the note the person has open at each send. */
export interface Place {
  vaultId: number;
  open(): { title: string; path: string } | null;
}

/** What the agent is told once, with the person's first message: where it is and how to begin.
 *  Sent as a part of the prompt of its own; the conversation shows only what the person typed. */
export const preamble = (vaultId: number, tools: boolean, readOnly: boolean) =>
  tools
    ? `You are working inside DO Notes, a Markdown knowledge base, in the collection with id ${vaultId}. Its notes are reached only through the MCP server named "do-notes": use its tools to find, read and change notes, and don't look for them as files. Before anything else, call collection_setup and follow the owner's instructions it returns.${readOnly ? " The person can only read this collection, so you can only read it too." : ""} Reply in Markdown, and name notes as [[wikilinks]].`
    : `You are working inside DO Notes, a Markdown knowledge base, but you have no connection to its notes in this conversation: say so if you are asked to read or change one.`;

/** How a turn ended, in words; nothing for an ordinary ending. */
export function stopInWords(reason: StopReason | string): string {
  if (reason === "end_turn") return "";
  if (reason === "cancelled") return "Stopped.";
  if (reason === "max_tokens") return "It reached the most it can write in one reply, so this is cut short. Ask it to carry on.";
  if (reason === "max_turn_requests") return "It stopped after the most steps it allows in one go. Ask it to carry on.";
  if (reason === "refusal") return "The agent declined this request.";
  return `It stopped (${reason}).`;
}

const textOf = (content: unknown): string => {
  const c = content as { type?: string; text?: string } | null;
  return c && c.type === "text" && typeof c.text === "string" ? c.text : "";
};

/** The page's socket to the helper as the library's stream of messages: a line is a message. */
function streamOver(channel: AgentChannel): Stream {
  return {
    writable: new WritableStream({ write: (message) => channel.send(JSON.stringify(message)) }),
    readable: new ReadableStream({
      start(controller) {
        channel.onLine((line) => {
          try {
            controller.enqueue(JSON.parse(line));
          } catch {
            // Not JSON: an agent that prints to stdout by mistake. Dropped, as the protocol says.
          }
        });
        channel.onExit(() => {
          try {
            controller.close();
          } catch {
            // closed already
          }
        });
      },
    }),
  };
}

export class AgentSession {
  items: Item[] = [];
  status: Status = "starting";
  asking: Asking | null = null;
  options: Option[] = [];
  /** What the agent offers after "/" in a message. */
  commands: { name: string; description: string }[] = [];
  /** How full its context is, and what it says the conversation has cost, when it says. */
  usage: { used: number; size: number; cost?: { amount: number; currency: string } } | null = null;
  /** The agent's own name for itself, once it has said hello. */
  title: string;
  /** Why it ended, when it did. */
  ended: string | null = null;

  private helper: Helper | null = null;
  private channel: AgentChannel | null = null;
  private conn: ClientConnection | null = null;
  private sessionId = "";
  private answer: ((r: RequestPermissionResponse) => void) | null = null;
  private log: string[] = [];
  /** Whether the agent was given DO Notes's tools, and whether only to read. */
  hasTools = false;
  private readOnly = false;
  private listeners = new Set<() => void>();
  private version = 0;

  constructor(
    readonly agentId: string,
    readonly agentName: string,
    /** The collection it's for: the helper keeps a folder for each. */
    readonly key: string,
    /** The collection and open note, when it's to be given DO Notes's tools for them. */
    private place?: Place,
  ) {
    this.title = agentName;
    void this.start();
  }

  subscribe = (f: () => void) => (this.listeners.add(f), () => void this.listeners.delete(f));
  snapshot = () => this.version;
  private changed() {
    this.version++;
    this.listeners.forEach((f) => f());
  }
  get empty() {
    return !this.items.some((i) => i.kind === "you");
  }
  get busy() {
    return this.status === "busy" || this.status === "starting";
  }

  private say(text: string, tone: "info" | "error" = "info") {
    if (text) this.items.push({ kind: "said", text, tone });
  }

  private end(why: string) {
    if (this.status === "ended") return;
    this.status = "ended";
    this.ended = why;
    this.settleOpenWork();
    this.say(why, "error");
    this.changed();
  }

  /** Tools still running and a question still open, when a turn is stopped or the agent goes. */
  private settleOpenWork() {
    for (const i of this.items) if (i.kind === "tool" && (i.status === "pending" || i.status === "in_progress")) i.status = "cancelled";
    if (this.answer) {
      this.answer({ outcome: { outcome: "cancelled" } });
      this.answer = null;
      this.asking = null;
    }
  }

  private async start() {
    try {
      this.helper = await connectHelper();
      const channel = (this.channel = await this.helper.start(this.agentId, this.key));
      channel.onLog((text) => {
        this.log.push(text);
        if (this.log.length > 20) this.log.shift();
      });
      const app = client({ name: "do-notes" })
        .onNotification(methods.client.session.update, ({ params }) => {
          if (params.sessionId === this.sessionId) this.update(params.update);
        })
        .onRequest(methods.client.session.requestPermission, ({ params }) => this.ask(params));
      const conn = (this.conn = app.connect(streamOver(channel)));
      // The agent going away (it crashed, it was killed, the helper stopped) ends the conversation.
      channel.onExit((code) => this.end(code === null ? "The agent helper on this Mac closed the connection." : `${this.agentName} stopped${code ? ` (code ${code})` : ""}.${this.log.length ? ` Its last words: ${this.log.slice(-3).join(" / ")}` : ""}`));

      const hello = await conn.agent.request(methods.agent.initialize, {
        protocolVersion: PROTOCOL_VERSION,
        // The agent uses its own files and terminal; DO Notes offers it neither.
        clientCapabilities: {},
        clientInfo: { name: "do-notes", title: "DO Notes", version: "1" },
      });
      if (hello.protocolVersion !== PROTOCOL_VERSION) throw new Error(`${this.agentName} speaks a version of ACP (${hello.protocolVersion}) that DO Notes doesn't (${PROTOCOL_VERSION})`);
      this.title = hello.agentInfo?.title || hello.agentInfo?.name || this.agentName;
      const made = await conn.agent.request(methods.agent.session.new, { cwd: channel.cwd, mcpServers: await this.toolsFor(hello.agentCapabilities?.mcpCapabilities?.http === true) });
      this.sessionId = made.sessionId;
      this.takeOptions(made.configOptions);
      this.status = "ready";
      this.changed();
    } catch (e) {
      this.end(e instanceof Error ? e.message : String(e));
    }
  }

  /** DO Notes's own MCP server for the collection, for the agent to connect to: this server's
   *  address and a token made for this conversation, that collection, and some hours. */
  private async toolsFor(http: boolean): Promise<McpServer[]> {
    if (!this.place) return [];
    if (!http) {
      this.say(`${this.agentName} can't connect to tools over HTTP, so it can't read or change your notes in this conversation.`);
      return [];
    }
    const t = await api<{ token: string; url: string; readOnly: boolean }>(`/vaults/${this.place.vaultId}/agent-token`, { body: {} });
    this.hasTools = true;
    this.readOnly = t.readOnly;
    return [{ type: "http", name: "do-notes", url: t.url, headers: [{ name: "Authorization", value: `Bearer ${t.token}` }] }];
  }

  private takeOptions(list: SessionConfigOption[] | null | undefined) {
    if (!list) return;
    this.options = list.flatMap((o): Option[] => {
      const raw = o as unknown as { id: string; name: string; category?: string | null; type?: string; currentValue: unknown; options?: unknown[] };
      if ((raw.type ?? "select") !== "select" || !Array.isArray(raw.options)) return [];
      // Choices come flat, or in named groups: either way a list of values and names.
      const choices = raw.options.flatMap((c) => {
        const x = c as { value?: string; name?: string; options?: { value: string; name: string }[] };
        return Array.isArray(x.options) ? x.options.map((y) => ({ value: y.value, name: y.name })) : typeof x.value === "string" ? [{ value: x.value, name: x.name ?? x.value }] : [];
      });
      return [{ id: raw.id, name: raw.name, category: raw.category ?? "", value: String(raw.currentValue), choices }];
    });
  }

  private update(u: SessionUpdate) {
    const last = this.items[this.items.length - 1];
    if (u.sessionUpdate === "agent_message_chunk" || u.sessionUpdate === "agent_thought_chunk") {
      const kind = u.sessionUpdate === "agent_message_chunk" ? "reply" : "thought";
      const text = textOf(u.content);
      const messageId = (u as { messageId?: string | null }).messageId ?? undefined;
      if (!text) return;
      // Pieces of one message join up; a new message id, or anything in between, starts another.
      if (last && last.kind === kind && last.messageId === messageId) last.text += text;
      else this.items.push({ kind, text, messageId });
    } else if (u.sessionUpdate === "tool_call") {
      this.items.push({ kind: "tool", id: u.toolCallId, title: u.title, toolKind: u.kind ?? "other", status: (u.status ?? "pending") as ToolStatus });
    } else if (u.sessionUpdate === "tool_call_update") {
      const t = this.items.find((i) => i.kind === "tool" && i.id === u.toolCallId);
      if (t && t.kind === "tool") {
        if (u.status) t.status = u.status as ToolStatus;
        if (u.title) t.title = u.title;
        if (u.kind) t.toolKind = u.kind;
      }
    } else if (u.sessionUpdate === "plan") {
      const entries = u.entries.map((e) => ({ content: e.content, status: e.status }));
      // One plan at a time: the agent sends the whole plan again as it works through it.
      const at = this.items.findLastIndex((i) => i.kind === "plan");
      const sinceYou = this.items.findLastIndex((i) => i.kind === "you");
      if (at > sinceYou) this.items[at] = { kind: "plan", entries };
      else this.items.push({ kind: "plan", entries });
    } else if (u.sessionUpdate === "available_commands_update") {
      this.commands = u.availableCommands.map((c) => ({ name: c.name, description: c.description }));
    } else if (u.sessionUpdate === "config_option_update") {
      this.takeOptions(u.configOptions);
    } else if (u.sessionUpdate === "usage_update") {
      this.usage = { used: u.used, size: u.size, ...(u.cost ? { cost: { amount: u.cost.amount, currency: u.cost.currency } } : {}) };
    } else return;
    this.changed();
  }

  private ask(p: RequestPermissionRequest): Promise<RequestPermissionResponse> {
    // One question at a time: a second while one is open is refused, not stacked out of sight.
    if (this.answer) return Promise.resolve({ outcome: { outcome: "cancelled" } });
    const title = p.toolCall.title || (this.items.find((i) => i.kind === "tool" && i.id === p.toolCall.toolCallId) as { title?: string } | undefined)?.title || "Use a tool";
    this.asking = { toolCallId: p.toolCall.toolCallId, title, options: p.options.map((o) => ({ optionId: o.optionId, name: o.name, kind: o.kind })) };
    this.changed();
    return new Promise((resolve) => (this.answer = resolve));
  }

  /** Answer the agent's question with one of its options. */
  decide(optionId: string) {
    if (!this.answer) return;
    this.answer({ outcome: { outcome: "selected", optionId } });
    this.answer = null;
    this.asking = null;
    this.changed();
  }

  async send(text: string) {
    if (this.status !== "ready" || !this.conn) return;
    this.items.push({ kind: "you", text });
    this.status = "busy";
    this.changed();
    try {
      // With the first message: where it is. With every message: the note that's open now.
      const first = this.items.filter((i) => i.kind === "you").length === 1;
      const open = this.place?.open();
      const prompt: ContentBlock[] = [];
      if (first && this.place) prompt.push({ type: "text", text: preamble(this.place.vaultId, this.hasTools, this.readOnly) });
      if (open && this.hasTools) prompt.push({ type: "text", text: `The note open in DO Notes now: “${open.title}” (${open.path}).` });
      prompt.push({ type: "text", text });
      const r = await this.conn.agent.request(methods.agent.session.prompt, { sessionId: this.sessionId, prompt });
      if (this.isOver()) return;
      if (r.stopReason === "cancelled") this.settleOpenWork();
      const said = stopInWords(r.stopReason);
      this.say(said, r.stopReason === "refusal" ? "error" : "info");
      this.status = "ready";
      this.changed();
    } catch (e) {
      if (this.isOver()) return;
      this.settleOpenWork();
      this.say(e instanceof Error ? e.message : String(e), "error");
      this.status = "ready";
      this.changed();
    }
  }

  /** The agent went while a turn was in hand (asked through a method, so the compiler doesn't
   *  assume the status is still what it was before the wait). */
  private isOver(): boolean {
    return this.status === "ended";
  }

  /** Stop the turn in hand. The agent answers the prompt with "cancelled" when it has. */
  stop() {
    if (this.status !== "busy" || !this.conn) return;
    this.settleOpenWork();
    void this.conn.agent.notify(methods.agent.session.cancel, { sessionId: this.sessionId });
    this.changed();
  }

  /** Choose from one of the agent's menus. It answers with every menu as it now stands. */
  async setOption(id: string, value: string) {
    if (!this.conn || this.status === "ended") return;
    try {
      const r = await this.conn.agent.request(methods.agent.session.setConfigOption, { sessionId: this.sessionId, configId: id, value });
      this.takeOptions(r.configOptions);
      this.changed();
    } catch (e) {
      this.say(e instanceof Error ? e.message : String(e), "error");
      this.changed();
    }
  }

  /** Close the conversation and let the agent go. */
  close() {
    this.status = "ended";
    this.settleOpenWork();
    try {
      this.conn?.close();
      this.channel?.stop();
      this.helper?.close();
    } catch {
      // gone already
    }
  }

  /** The conversation as Markdown, to keep in a note: what was said, and what the agent did. */
  transcript(you: string): string {
    const out: string[] = [];
    for (const i of this.items) {
      if (i.kind === "you") out.push(`**${you}:** ${i.text}`);
      else if (i.kind === "reply") out.push(`**${this.title}:** ${i.text.trim()}`);
      else if (i.kind === "tool") out.push(`*${i.title}${i.status === "failed" ? " (failed)" : i.status === "cancelled" ? " (stopped)" : ""}*`);
      else if (i.kind === "said") out.push(`*${i.text}*`);
    }
    return out.join("\n\n");
  }
}

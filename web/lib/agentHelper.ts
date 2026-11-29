// The agent helper on this Mac (F46, agent-helper/do-notes-agent.ts): a small program the
// person installs, which starts AI agents for DO Notes and passes their messages over a socket
// that only this Mac can reach. This file is the page's side: find it, pair with it, and open a
// channel to one agent. What travels over the channel is ACP, which this file doesn't read.
//
// A page is paired once, with the code the helper shows; the helper then gives this page's
// origin a token, kept in this browser. The helper decides which agents exist: the page only
// ever names one.

/** The helper this DO Notes serves (agent-helper/do-notes-agent.ts, VERSION): one older is
 *  offered an update in Settings → Agents. */
export const HELPER_VERSION = 2;

/** The line to paste into Terminal on a Mac to install or update the helper from this DO Notes
 *  (agent-helper/install.sh, which the server serves with its own address in it). */
export const installLine = (kokoro: boolean) => `curl -fsSL ${location.origin}/agent-helper/install.sh | sh${kokoro ? " -s -- --kokoro" : ""}`;
/** Where `install` puts the helper, to ask it for its pairing code again. */
export const PAIR_LINE = `bun "$HOME/Library/Application Support/DO Notes/do-notes-agent.ts" pair`;

/** The helper's port: the server says which (its page policy allows only that one). */
let port = 4760;
export const setHelperPort = (p: number | undefined) => void (port = p && Number.isInteger(p) ? p : port);
const URL_KEY = "cp:agent-helper";
const TOKEN_KEY = "cp:agent-token";

export interface HelperAgent {
  id: string;
  name: string;
  /** "speech": the speaker for Record with Kokoro (F47), started like an agent but not one. */
  kind?: "speech";
}

const stored = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // a private window
  }
};
const store = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // a private window: paired until the page goes
  }
};

/** Where the helper is: this Mac, on the port the server named, unless a test says otherwise. */
export const helperUrl = () => stored(URL_KEY) || `ws://127.0.0.1:${port}/agent`;
export const isPaired = () => !!stored(TOKEN_KEY);
/** Forget this browser's pairing. The helper's own settings file forgets every one. */
export const unpair = () => store(TOKEN_KEY, null);

/** What this file uses of a socket: the browser's own, or the Mac app's (below). */
interface Socket {
  onopen: (() => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onerror: (() => void) | null;
  onclose: (() => void) | null;
  send(data: string): void;
  close(): void;
}

// In the Mac app the page can't open the socket itself: a web view refuses a plain socket to
// 127.0.0.1 from an https page. The app opens it instead (ios/Mac/AgentBridge.swift) and passes
// each message both ways; this is that socket as the page sees it.
type Bridge = { postMessage(m: { op: "open" | "send" | "close"; id: number; url?: string; data?: string }): void };
const bridge = (): Bridge | undefined => (window as unknown as { webkit?: { messageHandlers?: { agentHelper?: Bridge } } }).webkit?.messageHandlers?.agentHelper;
const bridged = new Map<number, Socket>();
let nextSocket = 1;
function appSocket(app: Bridge, url: string): Socket {
  const id = nextSocket++;
  const s: Socket = {
    onopen: null,
    onmessage: null,
    onerror: null,
    onclose: null,
    send: (data) => app.postMessage({ op: "send", id, data }),
    close: () => app.postMessage({ op: "close", id }),
  };
  bridged.set(id, s);
  (window as unknown as { cpAgentSocket?: (id: number, kind: string, data: string) => void }).cpAgentSocket ??= (n, kind, data) => {
    const t = bridged.get(n);
    if (!t) return;
    if (kind === "open") t.onopen?.();
    else if (kind === "message") t.onmessage?.({ data });
    else if (kind === "error") t.onerror?.();
    else if (kind === "close") (bridged.delete(n), t.onclose?.());
  };
  app.postMessage({ op: "open", id, url });
  return s;
}
const openSocket = (url: string): Socket => {
  const app = bridge();
  return app ? appSocket(app, url) : (new WebSocket(url) as unknown as Socket);
};

export class HelperError extends Error {
  constructor(
    /** absent: no helper answered; unpaired: it's there, and this page isn't paired; refused: it said no. */
    public kind: "absent" | "unpaired" | "refused",
    message: string,
  ) {
    super(message);
  }
}

type FromHelper =
  | { t: "paired"; token: string }
  | { t: "ready"; version: number; agents: HelperAgent[] }
  | { t: "started"; agent: string; cwd: string }
  | { t: "out"; line: string }
  | { t: "log"; text: string }
  | { t: "exit"; code: number | null }
  | { t: "error"; message: string };

/** An open, paired socket to the helper. */
export interface Helper {
  /** The helper's version: below HELPER_VERSION, it's offered an update. */
  version: number;
  /** The agents to talk to (the speaker isn't one). */
  agents: HelperAgent[];
  /** The speaker for Record with Kokoro, when the helper was installed with it (F47). */
  speaker: HelperAgent | null;
  /** Start an agent in the folder the helper keeps for `key` (a collection). */
  start(agent: string, key: string): Promise<AgentChannel>;
  close(): void;
}

/** One running agent: lines to and from its stdin and stdout. */
export interface AgentChannel {
  /** The folder it runs in, for ACP's `cwd`. */
  cwd: string;
  send(line: string): void;
  onLine(f: (line: string) => void): void;
  onLog(f: (text: string) => void): void;
  /** The agent has gone (its exit code), or the helper has (null). */
  onExit(f: (code: number | null) => void): void;
  stop(): void;
}

/** Whether a helper answers on this Mac at all. Asks nothing that needs pairing. */
export function helperIsThere(ms = 3000): Promise<boolean> {
  return new Promise((resolve) => {
    let ws: Socket;
    try {
      ws = openSocket(helperUrl());
    } catch {
      return resolve(false);
    }
    const done = (there: boolean) => {
      clearTimeout(timer);
      resolve(there);
      try {
        ws.close();
      } catch {
        // closed already
      }
    };
    const timer = setTimeout(() => done(false), ms);
    ws.onopen = () => ws.send(JSON.stringify({ t: "who" }));
    ws.onmessage = (e) => done(/"t":"hi"/.test(String(e.data)));
    ws.onerror = () => done(false);
    ws.onclose = () => done(false);
  });
}

/** Connect to the helper, pairing with `code` when given, else with this browser's token. */
export function connectHelper(code?: string): Promise<Helper> {
  return new Promise((resolve, reject) => {
    const token = stored(TOKEN_KEY);
    if (!code && !token) return reject(new HelperError("unpaired", "This browser isn't paired with the agent helper on this Mac"));
    let ws: Socket;
    try {
      ws = openSocket(helperUrl());
    } catch {
      return reject(new HelperError("absent", "The agent helper couldn't be reached"));
    }
    let settled = false;
    let pending: { resolve: (c: AgentChannel) => void; reject: (e: Error) => void } | null = null;
    let line: (l: string) => void = () => {};
    let log: (t: string) => void = () => {};
    let exit: (c: number | null) => void = () => {};
    const fail = (e: HelperError) => {
      if (!settled) ((settled = true), reject(e));
      else if (pending) (pending.reject(e), (pending = null));
    };
    ws.onopen = () => ws.send(JSON.stringify(code ? { t: "pair", code } : { t: "hello", token }));
    ws.onerror = () => fail(new HelperError("absent", "No agent helper answered on this Mac"));
    ws.onclose = () => {
      fail(new HelperError("absent", "The agent helper closed the connection"));
      exit(null);
    };
    ws.onmessage = (e) => {
      let m: FromHelper;
      try {
        m = JSON.parse(String(e.data));
      } catch {
        return;
      }
      if (m.t === "paired") store(TOKEN_KEY, m.token);
      else if (m.t === "ready") {
        settled = true;
        resolve({
          version: m.version,
          agents: m.agents.filter((a) => a.kind !== "speech"),
          speaker: m.agents.find((a) => a.kind === "speech") ?? null,
          start: (agent, key) =>
            new Promise<AgentChannel>((res, rej) => {
              pending = { resolve: res, reject: rej };
              ws.send(JSON.stringify({ t: "start", agent, key }));
            }),
          close: () => ws.close(),
        });
      } else if (m.t === "started") {
        pending?.resolve({
          cwd: m.cwd,
          send: (l) => ws.send(JSON.stringify({ t: "in", line: l })),
          onLine: (f) => void (line = f),
          onLog: (f) => void (log = f),
          onExit: (f) => void (exit = f),
          stop: () => ws.send(JSON.stringify({ t: "stop" })),
        });
        pending = null;
      } else if (m.t === "out") line(m.line);
      else if (m.t === "log") log(m.text);
      else if (m.t === "exit") exit(m.code);
      else if (m.t === "error") {
        // A token the helper no longer knows (its settings were reset): pair again.
        if (!settled && !code && /isn't paired/.test(m.message)) (store(TOKEN_KEY, null), fail(new HelperError("unpaired", m.message)));
        else fail(new HelperError("refused", m.message));
      }
    };
  });
}

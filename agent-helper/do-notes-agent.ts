#!/usr/bin/env bun
// do-notes-agent: lets DO Notes talk to an AI agent on this Mac (F46, docs/design/F46.md).
//
// DO Notes drives agents over ACP (the Agent Client Protocol), in which the client starts the
// agent as a subprocess and they exchange JSON-RPC, one message a line, over stdin and stdout.
// A web page can't start a process, and the Mac app is sandboxed, so this helper does it: it
// listens on this Mac only, starts an agent named in ITS OWN settings file when a paired page
// asks, and passes lines both ways. It understands none of what passes through.
//
// What keeps it safe:
//  - it binds to 127.0.0.1, never a public address;
//  - a page must first be paired, by someone typing this helper's pairing code into DO Notes;
//    the page's origin then gets a token of its own, and a token only works from that origin;
//  - a page chooses an agent by name from the settings file. It can never supply a command,
//    an argument, an environment variable or a folder;
//  - each agent runs in a folder of its own under Application Support, named by a short key.
//
// One file, no dependencies, run with Bun:
//   bun do-notes-agent.ts serve       run it (launchd does this once installed)
//   bun do-notes-agent.ts install     keep it running: writes a launchd agent and starts it
//   bun do-notes-agent.ts install --kokoro   the same, and Kokoro for Record with Kokoro
//   bun do-notes-agent.ts remove-kokoro      take Kokoro away (about 750 MB)
//   bun do-notes-agent.ts uninstall   stop it and take the launchd agent away
//   bun do-notes-agent.ts pair        show the pairing code to type into DO Notes
//   bun do-notes-agent.ts status      whether it's running, and the agents it names
//
// `install --kokoro` also sets up the speaker for Record with Kokoro (F47): do-notes-speak.ts in a
// folder of its own with the one library it needs, named in the settings as a program of kind
// "speech". It's started and spoken to like an agent; DO Notes never offers it as one. It's a
// choice because it's large. Most people install all this with the one line Settings → Agents
// shows (agent-helper/install.sh, served by their DO Notes).

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

/** 2: installed from DO Notes itself (install.sh), Kokoro by choice (F47). DO Notes offers an
 *  update to a helper older than the one it serves (web/lib/agentHelper.ts, HELPER_VERSION). */
export const VERSION = 2;
export const DEFAULT_PORT = 4760;
const LABEL = "com.davidroliver.donotes.agent";
/** The longest line passed either way: an agent's message with a picture in it can be large. */
const MAX_LINE = 16 * 1024 * 1024;
const MAX_LOG = 4000;
const PAIR_TRIES = 5;
const PAIR_LOCK_MS = 60_000;

export interface AgentEntry {
  /** What a page asks for: letters, digits and hyphens. */
  id: string;
  name: string;
  /** The program to run, as a full path. */
  command: string;
  args?: string[];
  env?: Record<string, string>;
  /** "speech": the speaker for Record with Kokoro (F47), not an agent to talk to. */
  kind?: "speech";
}

export interface Config {
  port: number;
  /** Typed into DO Notes once, to pair a page with this helper. */
  code: string;
  agents: AgentEntry[];
  /** A token for each paired origin, kept as its SHA-256. */
  paired: Record<string, string>;
  /** Where a collection's agent works, by its key ("v6"), for a collection kept in a folder on
   *  this Mac: the agent can then work on the Markdown itself. Without an entry, a folder of
   *  the helper's own. Only this file can say; a page can't. */
  folders?: Record<string, string>;
}

export const home = () => process.env.DO_NOTES_AGENT_HOME || join(homedir(), "Library", "Application Support", "DO Notes");
const configPath = () => process.env.DO_NOTES_AGENT_CONFIG || join(home(), "agent-helper.json");

/** A pairing code people can read out and type: no 0, O, 1, I or L. */
function newCode(): string {
  const letters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  const s = [...bytes].map((b) => letters[b % letters.length]).join("");
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Where a program is, looked up as the person's own shell would (launchd's PATH is nearly empty). */
function which(name: string): string | null {
  const r = Bun.spawnSync([process.env.SHELL || "/bin/zsh", "-lc", `command -v ${name}`], { stdout: "pipe", stderr: "ignore" });
  const out = r.stdout.toString().trim().split("\n").pop() ?? "";
  return out.startsWith("/") ? out : null;
}

/** The agents a new settings file starts with: Claude, through the ACP adapter, if it can be found. */
function firstAgents(): AgentEntry[] {
  const adapter = which("claude-agent-acp");
  if (adapter) return [{ id: "claude", name: "Claude Agent", command: adapter }];
  const npx = which("npx");
  if (npx) return [{ id: "claude", name: "Claude Agent", command: npx, args: ["-y", "@agentclientprotocol/claude-agent-acp"] }];
  return [];
}

export function readConfig(): Config {
  const path = configPath();
  if (!existsSync(path)) {
    const fresh: Config = { port: DEFAULT_PORT, code: newCode(), agents: firstAgents(), paired: {} };
    writeConfig(fresh);
    return fresh;
  }
  const c = JSON.parse(readFileSync(path, "utf8")) as Partial<Config>;
  const agents = (Array.isArray(c.agents) ? c.agents : [])
    .filter((a): a is AgentEntry => !!a && /^[a-z0-9][a-z0-9-]{0,39}$/.test(String(a.id)) && typeof a.command === "string" && a.command.startsWith("/"))
    .map((a) => (a.kind === "speech" ? a : { ...a, kind: undefined }));
  const folders = Object.fromEntries(Object.entries(c.folders && typeof c.folders === "object" ? c.folders : {}).filter(([, path]) => typeof path === "string" && path.startsWith("/")));
  return { port: Number(c.port) || DEFAULT_PORT, code: typeof c.code === "string" && c.code ? c.code : newCode(), agents, paired: c.paired && typeof c.paired === "object" ? c.paired : {}, ...(Object.keys(folders).length ? { folders } : {}) };
}

export function writeConfig(c: Config): void {
  const path = configPath();
  mkdirSync(dirname(path), { recursive: true });
  // The file holds the pairing code and says which programs may be run: the person's alone.
  writeFileSync(`${path}.tmp`, `${JSON.stringify(c, null, 2)}\n`, { mode: 0o600 });
  renameSync(`${path}.tmp`, path);
  chmodSync(path, 0o600);
}

// ── what a page and the helper say to each other ────────────────────────────────────────────
//
// JSON text frames. From the page: who, pair, hello, start, in, stop. From the helper: hi,
// paired, ready, started, out, log, exit, error. `in` and `out` each carry one line of the agent's
// stdin or stdout, untouched.

type FromPage = { t: "pair"; code: string } | { t: "hello"; token: string } | { t: "start"; agent: string; key: string } | { t: "in"; line: string } | { t: "stop" };

interface Conn {
  origin: string;
  authed: boolean;
  proc: ReturnType<typeof Bun.spawn> | null;
}

/** A folder name from what the page sent: it can only ever be one short plain name. */
export const safeKey = (key: unknown) => {
  const k = String(key ?? "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);
  return k || "default";
};

/** Lines out of a stream of bytes, whole ones only. */
async function lines(stream: ReadableStream<Uint8Array>, each: (line: string) => void, tooLong: () => void): Promise<void> {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of stream) {
    buffer += decoder.decode(chunk, { stream: true });
    let at: number;
    while ((at = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, at).replace(/\r$/, "");
      buffer = buffer.slice(at + 1);
      if (line) each(line);
    }
    if (buffer.length > MAX_LINE) return tooLong();
  }
  if (buffer.trim()) each(buffer);
}

export function serve(config: Config = readConfig(), port = config.port) {
  let tries = 0;
  let lockedUntil = 0;
  const stop = (c: Conn) => {
    const p = c.proc;
    c.proc = null;
    if (!p) return;
    try {
      p.kill();
      // An agent that ignores being asked is made to go.
      setTimeout(() => p.exitCode === null && p.kill(9), 3000).unref?.();
    } catch {
      // gone already
    }
  };

  const server = Bun.serve<Conn, never>({
    hostname: "127.0.0.1",
    port,
    fetch(req, srv) {
      const url = new URL(req.url);
      // Something to ask, without a socket: is the helper here? Says nothing about its settings.
      if (url.pathname === "/health") return Response.json({ ok: true, helper: "do-notes-agent", version: VERSION }, { headers: { "Access-Control-Allow-Origin": "*" } });
      if (url.pathname !== "/agent") return new Response("Not found", { status: 404 });
      const origin = req.headers.get("origin") ?? "";
      if (srv.upgrade(req, { data: { origin, authed: false, proc: null } })) return undefined as unknown as Response;
      return new Response("Expected a WebSocket", { status: 426 });
    },
    websocket: {
      maxPayloadLength: MAX_LINE + 1024,
      message(ws, raw) {
        const c = ws.data;
        const send = (m: object) => void ws.send(JSON.stringify(m));
        const fail = (message: string, close = false): void => {
          send({ t: "error", message });
          if (close) ws.close(1008, message.slice(0, 100));
        };
        let m: FromPage;
        try {
          m = JSON.parse(String(raw));
        } catch {
          return fail("That wasn't JSON", true);
        }
        // Is the helper here? Says no more than /health does, and needs no pairing.
        if ((m as { t: string }).t === "who") {
          send({ t: "hi", version: VERSION });
          return;
        }
        if (m.t === "pair") {
          if (Date.now() < lockedUntil) return fail("Too many wrong codes: wait a minute, then try again", true);
          if (!c.origin) return fail("A page must say where it's from to be paired", true);
          if (typeof m.code !== "string" || !same(m.code.trim().toUpperCase(), config.code.toUpperCase())) {
            if (++tries >= PAIR_TRIES) ((lockedUntil = Date.now() + PAIR_LOCK_MS), (tries = 0));
            return fail("That isn't this Mac's pairing code", true);
          }
          tries = 0;
          const token = randomBytes(32).toString("base64url");
          config.paired[c.origin] = sha(token);
          writeConfig(config);
          c.authed = true;
          send({ t: "paired", token });
          send({ t: "ready", version: VERSION, agents: config.agents.map((a) => ({ id: a.id, name: a.name, ...(a.kind ? { kind: a.kind } : {}) })) });
          return;
        }
        if (m.t === "hello") {
          const want = config.paired[c.origin];
          if (!want || typeof m.token !== "string" || !same(sha(m.token), want)) return fail("This page isn't paired with this Mac", true);
          c.authed = true;
          send({ t: "ready", version: VERSION, agents: config.agents.map((a) => ({ id: a.id, name: a.name, ...(a.kind ? { kind: a.kind } : {}) })) });
          return;
        }
        if (!c.authed) return fail("Pair first", true);
        if (m.t === "start") {
          if (c.proc) return fail("An agent is already running here");
          const agent = config.agents.find((a) => a.id === m.agent);
          if (!agent) return fail(`This Mac's settings name no agent called “${String(m.agent).slice(0, 40)}”`);
          const named = config.folders?.[safeKey(m.key)];
          const cwd = named && existsSync(named) ? named : join(home(), "agent", safeKey(m.key));
          mkdirSync(cwd, { recursive: true });
          let proc: ReturnType<typeof Bun.spawn>;
          try {
            proc = Bun.spawn([agent.command, ...(agent.args ?? [])], { cwd, env: { ...process.env, ...(agent.env ?? {}) }, stdin: "pipe", stdout: "pipe", stderr: "pipe" });
          } catch (e) {
            return fail(`${agent.name} couldn't be started: ${e instanceof Error ? e.message : String(e)}`);
          }
          c.proc = proc;
          send({ t: "started", agent: agent.id, cwd });
          void lines(
            proc.stdout as ReadableStream<Uint8Array>,
            (line) => {
              if (c.proc === proc) send({ t: "out", line });
            },
            () => {
              fail("The agent sent a message too long to pass on");
              stop(c);
            },
          );
          void lines(
            proc.stderr as ReadableStream<Uint8Array>,
            (line) => {
              if (c.proc === proc) send({ t: "log", text: line.slice(0, MAX_LOG) });
            },
            () => {},
          );
          void proc.exited.then((code) => {
            if (c.proc === proc) c.proc = null;
            try {
              send({ t: "exit", code });
            } catch {
              // the page has gone
            }
          });
          return;
        }
        if (m.t === "in") {
          if (!c.proc) return fail("No agent is running here");
          if (typeof m.line !== "string" || m.line.includes("\n") || m.line.length > MAX_LINE) return fail("One line at a time");
          const stdin = c.proc.stdin as import("bun").FileSink;
          stdin.write(`${m.line}\n`);
          stdin.flush();
          return;
        }
        if (m.t === "stop") {
          stop(c);
          return;
        }
        fail("Not something this helper does");
      },
      close(ws) {
        stop(ws.data);
      },
    },
  });
  return { port: server.port, stop: () => server.stop(true), config };
}

// ── installing ──────────────────────────────────────────────────────────────────────────────

const plistPath = () => join(homedir(), "Library", "LaunchAgents", `${LABEL}.plist`);
const installedScript = () => join(home(), "do-notes-agent.ts");
const speakerDir = () => join(home(), "speaker");
/** kokoro-js, at the version F47 was tried with. */
const KOKORO_JS = "1.2.1";

/** The speaker for Record with Kokoro, in its own folder with kokoro-js; named in the settings.
 *  The model itself (about 310 MB) is fetched the first time a recording is made. */
/** Kokoro is here already: keep its speaker up to date with this helper, without its library again. */
function refreshSpeaker(): boolean {
  const source = join(dirname(import.meta.path), "do-notes-speak.ts");
  if (!existsSync(join(speakerDir(), "node_modules")) || !existsSync(source)) return false;
  copyFileSync(source, join(speakerDir(), "do-notes-speak.ts"));
  return true;
}

function removeSpeaker(): void {
  const config = readConfig();
  config.agents = config.agents.filter((a) => a.kind !== "speech");
  writeConfig(config);
  rmSync(speakerDir(), { recursive: true, force: true });
  console.log("Kokoro is removed, and Record with Kokoro with it. Recordings already made are kept in DO Notes.");
}

export function installSpeaker(config: Config, bun: string): void {
  const source = join(dirname(import.meta.path), "do-notes-speak.ts");
  if (!existsSync(source)) return void console.log("The speaker (do-notes-speak.ts) isn't beside this file: Record with Kokoro is left out.");
  const dir = speakerDir();
  mkdirSync(dir, { recursive: true });
  copyFileSync(source, join(dir, "do-notes-speak.ts"));
  writeFileSync(join(dir, "package.json"), `${JSON.stringify({ name: "do-notes-speak", private: true, dependencies: { "kokoro-js": KOKORO_JS } }, null, 2)}\n`);
  const r = Bun.spawnSync([bun, "install", "--production"], { cwd: dir, stdout: "pipe", stderr: "pipe" });
  if (r.exitCode !== 0) return void console.log(`Kokoro's library couldn't be installed, so Record with Kokoro is left out: ${r.stderr.toString().trim().slice(0, 300)}`);
  config.agents = [...config.agents.filter((a) => a.id !== "kokoro"), { id: "kokoro", name: "Kokoro", kind: "speech", command: bun, args: [join(dir, "do-notes-speak.ts")] }];
  writeConfig(config);
  console.log("Record with Kokoro is set up. Its voice model (about 310 MB) is fetched the first time you record.");
}
const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function install(kokoro: boolean): void {
  const bun = which("bun") ?? process.execPath;
  mkdirSync(home(), { recursive: true });
  // A copy of its own, so it keeps working if the repository moves (and launchd can't read ~/Documents).
  copyFileSync(import.meta.path, installedScript());
  const config = readConfig();
  if (kokoro) installSpeaker(config, bun);
  else if (refreshSpeaker()) console.log("Kokoro, installed before, is kept and brought up to date.");
  const path = (process.env.PATH ?? "").split(":").filter(Boolean);
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key><array><string>${xml(bun)}</string><string>${xml(installedScript())}</string><string>serve</string></array>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>${xml([...new Set([dirname(bun), ...path, "/usr/bin", "/bin"])].join(":"))}</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardErrorPath</key><string>${xml(join(home(), "agent-helper.log"))}</string>
  <key>StandardOutPath</key><string>${xml(join(home(), "agent-helper.log"))}</string>
</dict></plist>
`;
  mkdirSync(dirname(plistPath()), { recursive: true });
  writeFileSync(plistPath(), plist);
  const uid = process.getuid?.() ?? 501;
  Bun.spawnSync(["launchctl", "bootout", `gui/${uid}`, plistPath()], { stdout: "ignore", stderr: "ignore" });
  const r = Bun.spawnSync(["launchctl", "bootstrap", `gui/${uid}`, plistPath()], { stdout: "pipe", stderr: "pipe" });
  if (r.exitCode !== 0) console.log(`launchd wouldn't start it: ${r.stderr.toString().trim()}`);
  console.log(`Installed. It listens on this Mac only, port ${config.port}.`);
  console.log(`Pairing code, to type into DO Notes → Settings → Agents on this Mac:  ${config.code}`);
  const agents = config.agents.filter((a) => a.kind !== "speech");
  if (!kokoro && !config.agents.some((a) => a.kind === "speech")) console.log("Record with Kokoro isn't installed. To add it (about 750 MB): run this again with --kokoro.");
  console.log(agents.length ? `Agents: ${agents.map((a) => a.name).join(", ")}` : `No agent was found. Add one to ${configPath()} (an "agents" entry with id, name and the full path of its command).`);
}

function uninstall(): void {
  const uid = process.getuid?.() ?? 501;
  Bun.spawnSync(["launchctl", "bootout", `gui/${uid}`, plistPath()], { stdout: "ignore", stderr: "ignore" });
  rmSync(plistPath(), { force: true });
  rmSync(installedScript(), { force: true });
  rmSync(speakerDir(), { recursive: true, force: true });
  console.log(`Stopped and removed. Its settings are left in ${configPath()}; delete that file to forget every pairing.`);
}

async function status(): Promise<void> {
  const config = readConfig();
  const up = await fetch(`http://127.0.0.1:${config.port}/health`).then((r) => r.ok, () => false);
  console.log(up ? `Running on this Mac, port ${config.port}.` : `Not running (port ${config.port}).`);
  console.log(`Agents: ${config.agents.map((a) => `${a.name} (${a.id}: ${a.command}${a.args?.length ? ` ${a.args.join(" ")}` : ""})`).join("; ") || "none"}`);
  console.log(`Paired with: ${Object.keys(config.paired).join(", ") || "nothing yet"}`);
}

if (import.meta.main) {
  const cmd = process.argv[2] ?? "serve";
  if (cmd === "serve") {
    const s = serve();
    console.log(`do-notes-agent ${VERSION} on 127.0.0.1:${s.port}, ${s.config.agents.length} agent(s)`);
  } else if (cmd === "install") install(process.argv.includes("--kokoro"));
  else if (cmd === "remove-kokoro") removeSpeaker();
  else if (cmd === "uninstall") uninstall();
  else if (cmd === "pair") console.log(readConfig().code);
  else if (cmd === "status") await status();
  else {
    console.log("Usage: bun do-notes-agent.ts serve | install [--kokoro] | remove-kokoro | uninstall | pair | status");
    process.exit(2);
  }
}

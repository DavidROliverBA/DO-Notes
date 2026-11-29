// The agent helper (F46 step 1, agent-helper/do-notes-agent.ts): pairing, who may connect,
// which agents may be started, and lines passed both ways to a real subprocess (the fake ACP
// agent, test/fakeAcpAgent.ts) speaking the real protocol.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Config, safeKey, serve } from "../agent-helper/do-notes-agent";

const dir = mkdtempSync(join(tmpdir(), "do-notes-agent-"));
process.env.DO_NOTES_AGENT_HOME = dir;
process.env.DO_NOTES_AGENT_CONFIG = join(dir, "agent-helper.json");
const script = join(dir, "script.json");
const seenFile = join(dir, "seen.jsonl");
const MARK = `fake-acp-${process.pid}`;
const APP = "https://notes.example";
const config = (): Config => ({
  port: 0,
  code: "ABCD-2345",
  paired: {},
  folders: { "v-kept": dir, "v-gone": "/nonexistent/folder" },
  agents: [
    { id: "fake", name: "Fake agent", command: process.execPath, args: [join(import.meta.dir, "fakeAcpAgent.ts"), MARK], env: { FAKE_ACP_SCRIPT: script, FAKE_ACP_SEEN: seenFile } },
    { id: "missing", name: "Not there", command: "/nonexistent/agent" },
  ],
});

let helper: ReturnType<typeof serve>;
beforeAll(() => {
  helper = serve(config(), 0);
});
afterAll(() => {
  helper.stop();
  rmSync(dir, { recursive: true, force: true });
});

/** A page's socket to the helper: what it was sent, in order, and a way to wait for one. */
function page(origin: string | null, port = helper.port) {
  const got: any[] = [];
  const waiting: { want: (m: any) => boolean; done: (m: any) => void }[] = [];
  const ws = new WebSocket(`ws://127.0.0.1:${port}/agent`, origin ? ({ headers: { origin } } as any) : undefined);
  let closed: { code: number } | null = null;
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    got.push(m);
    const i = waiting.findIndex((w) => w.want(m));
    if (i !== -1) waiting.splice(i, 1)[0]!.done(m);
  };
  ws.onclose = (e) => (closed = { code: e.code });
  const opened = new Promise<void>((res, rej) => ((ws.onopen = () => res()), (ws.onerror = () => rej(new Error("socket failed")))));
  return {
    got,
    send: async (m: object) => (await opened, ws.send(JSON.stringify(m))),
    next: (want: (m: any) => boolean, ms = 5000) =>
      new Promise<any>((res, rej) => {
        const had = got.find(want);
        if (had) return res(had);
        const t = setTimeout(() => rej(new Error(`nothing matching arrived; got ${JSON.stringify(got).slice(0, 600)}`)), ms);
        waiting.push({ want, done: (m) => (clearTimeout(t), res(m)) });
      }),
    close: () => ws.close(),
    closed: async (ms = 3000) => {
      const end = Date.now() + ms;
      while (!closed && Date.now() < end) await Bun.sleep(20);
      return closed;
    },
  };
}
const is = (t: string) => (m: any) => m.t === t;

/** Pair a page and return its token. */
async function paired(origin = APP) {
  const p = page(origin);
  await p.send({ t: "pair", code: "abcd-2345" }); // typed in any case
  const token = (await p.next(is("paired"))).token as string;
  await p.next(is("ready"));
  return { p, token };
}

describe("the agent helper", () => {
  test("says it's there, and nothing else, without a socket", async () => {
    const r = await fetch(`http://127.0.0.1:${helper.port}/health`);
    expect(await r.json()).toEqual({ ok: true, helper: "do-notes-agent", version: 2 });
    expect((await fetch(`http://127.0.0.1:${helper.port}/`)).status).toBe(404);
    expect((await fetch(`http://127.0.0.1:${helper.port}/agent`)).status).toBe(426);
  });

  test("a page must be paired: the code makes a token that works only from that page's origin", async () => {
    // Anyone may ask whether it's there, and is told no more than that.
    const who = page("https://anywhere.example");
    await who.send({ t: "who" });
    expect(await who.next(is("hi"))).toEqual({ t: "hi", version: 2 });
    who.close();
    // Nothing before pairing; a wrong code closes the socket.
    const cold = page(APP);
    await cold.send({ t: "start", agent: "fake", key: "1" });
    expect((await cold.next(is("error"))).message).toBe("Pair first");
    expect((await cold.closed())?.code).toBe(1008);
    const wrong = page(APP);
    await wrong.send({ t: "pair", code: "ZZZZ-9999" });
    expect((await wrong.next(is("error"))).message).toBe("That isn't this Mac's pairing code");
    // A page with no origin can't be paired.
    const anon = page(null);
    await anon.send({ t: "pair", code: "ABCD-2345" });
    expect((await anon.next(is("error"))).message).toContain("where it's from");

    const { p, token } = await paired();
    // What a page is told about the agents: their names, never their commands.
    expect(p.got.find(is("ready"))).toEqual({ t: "ready", version: 2, agents: [{ id: "fake", name: "Fake agent" }, { id: "missing", name: "Not there" }] });
    expect(JSON.stringify(p.got)).not.toContain("fakeAcpAgent");
    p.close();
    // Kept as a hash, for that origin.
    const saved = JSON.parse(readFileSync(process.env.DO_NOTES_AGENT_CONFIG!, "utf8"));
    expect(Object.keys(saved.paired)).toEqual([APP]);
    expect(JSON.stringify(saved)).not.toContain(token);

    const again = page(APP);
    await again.send({ t: "hello", token });
    expect((await again.next(is("ready"))).agents).toHaveLength(2);
    again.close();
    // The same token from another origin, or a made-up one, is refused.
    const other = page("https://evil.example");
    await other.send({ t: "hello", token });
    expect((await other.next(is("error"))).message).toBe("This page isn't paired with this Mac");
    const guess = page(APP);
    await guess.send({ t: "hello", token: "x".repeat(43) });
    expect((await guess.next(is("error"))).message).toBe("This page isn't paired with this Mac");
  });

  test("five wrong codes and pairing stops for a minute", async () => {
    const own = serve(config(), 0);
    try {
      for (let i = 0; i < 5; i++) {
        const p = page(APP, own.port);
        await p.send({ t: "pair", code: `NOPE-000${i}` });
        expect((await p.next(is("error"))).message).toBe("That isn't this Mac's pairing code");
      }
      const p = page(APP, own.port);
      await p.send({ t: "pair", code: "ABCD-2345" });
      expect((await p.next(is("error"))).message).toContain("Too many wrong codes");
    } finally {
      own.stop();
    }
  });

  test("starts only an agent its settings name, in a folder of its own, and passes ACP both ways", async () => {
    writeFileSync(script, JSON.stringify([[{ think: "Looking." }, { say: "Hello " }, { say: "there." }, { stderr: "a note for the log" }], [{ exit: 3 }]]));
    const { p } = await paired();
    await p.send({ t: "in", line: "{}" });
    expect((await p.next(is("error"))).message).toBe("No agent is running here");
    await p.send({ t: "start", agent: "/bin/sh", key: "1" });
    expect((await p.next((m) => m.t === "error" && m.message.includes("no agent called"))).message).toContain("“/bin/sh”");
    await p.send({ t: "start", agent: "missing", key: "1" });
    expect((await p.next((m) => m.t === "error" && m.message.includes("couldn't be started"))).message).toStartWith("Not there couldn't be started");

    // The folder is the helper's to choose: a key is one short plain name whatever is sent.
    expect(safeKey("../../etc/passwd")).toBe("etc-passwd");
    expect(safeKey("")).toBe("default");
    await p.send({ t: "start", agent: "fake", key: "../Vault 6" });
    const started = await p.next(is("started"));
    expect(started).toEqual({ t: "started", agent: "fake", cwd: join(dir, "agent", "vault-6") });
    expect(existsSync(started.cwd)).toBe(true);
    await p.send({ t: "start", agent: "fake", key: "2" });
    expect((await p.next((m) => m.t === "error" && m.message.includes("already running"))).message).toBe("An agent is already running here");

    // The real protocol, a line each way.
    const rpc = (id: number, method: string, params: object) => p.send({ t: "in", line: JSON.stringify({ jsonrpc: "2.0", id, method, params }) });
    const answer = async (id: number) => JSON.parse((await p.next((m) => m.t === "out" && JSON.parse(m.line).id === id)).line);
    await rpc(1, "initialize", { protocolVersion: 1, clientCapabilities: {}, clientInfo: { name: "do-notes", version: "test" } });
    expect((await answer(1)).result).toMatchObject({ protocolVersion: 1, agentInfo: { name: "fake-acp-agent" }, agentCapabilities: { mcpCapabilities: { http: true } } });
    await rpc(2, "session/new", { cwd: started.cwd, mcpServers: [{ type: "http", name: "do-notes", url: "https://notes.example/mcp", headers: [{ name: "Authorization", value: "Bearer t" }] }] });
    const sessionId = (await answer(2)).result.sessionId as string;
    expect(sessionId).toBe("fake-1");
    await rpc(3, "session/prompt", { sessionId, prompt: [{ type: "text", text: "Hello?" }] });
    expect((await answer(3)).result).toEqual({ stopReason: "end_turn" });
    const updates = p.got.filter((m) => m.t === "out").map((m) => JSON.parse(m.line)).filter((m) => m.method === "session/update" && m.params.update.sessionUpdate.endsWith("_chunk")).map((m) => [m.params.update.sessionUpdate, m.params.update.content?.text]);
    expect(updates).toEqual([["agent_thought_chunk", "Looking."], ["agent_message_chunk", "Hello "], ["agent_message_chunk", "there."]]);
    expect((await p.next(is("log"))).text).toBe("a note for the log");
    // The agent was given what the page sent, untouched.
    const seen = readFileSync(seenFile, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(seen.map((s) => s.method)).toEqual(["initialize", "session/new", "session/prompt"]);
    expect(seen[1].params.mcpServers[0].headers[0].value).toBe("Bearer t");
    // Not a line: refused, and the agent never sees it.
    await p.send({ t: "in", line: "one\ntwo" });
    expect((await p.next((m) => m.t === "error" && m.message === "One line at a time")).t).toBe("error");

    // The agent dying is said, with its code, and another can be started.
    await rpc(4, "session/prompt", { sessionId, prompt: [{ type: "text", text: "Die" }] });
    expect(await p.next(is("exit"))).toEqual({ t: "exit", code: 3 });
    await p.send({ t: "start", agent: "fake", key: "3" });
    await p.next((m) => m.t === "started" && m.cwd.endsWith("/3"));
    // The page going takes its agent with it.
    const running = () => Bun.spawnSync(["pgrep", "-f", MARK]).stdout.toString().trim().split("\n").filter(Boolean).length;
    expect(running()).toBe(1);
    p.close();
    const end = Date.now() + 5000;
    while (running() > 0 && Date.now() < end) await Bun.sleep(50);
    expect(running()).toBe(0);
    // A collection kept in a folder works there, when the helper's own settings say where; a
    // folder that isn't there falls back to the helper's own.
    const kept = (await paired()).p;
    await kept.send({ t: "start", agent: "fake", key: "V-Kept" });
    expect((await kept.next(is("started"))).cwd).toBe(dir);
    kept.close();
    const gone = (await paired()).p;
    await gone.send({ t: "start", agent: "fake", key: "v-gone" });
    expect((await gone.next(is("started"))).cwd).toBe(join(dir, "agent", "v-gone"));
    gone.close();
  });
});

describe("the helper DO Notes serves (F47)", () => {
  test("the page offers an update to a helper older than this one: their versions agree", async () => {
    const { VERSION } = await import("../agent-helper/do-notes-agent");
    const page = await Bun.file(new URL("../web/lib/agentHelper.ts", import.meta.url)).text();
    expect(page).toContain(`export const HELPER_VERSION = ${VERSION};`);
  });
});

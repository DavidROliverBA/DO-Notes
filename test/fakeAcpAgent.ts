// A fake ACP agent for tests (F46): speaks the Agent Client Protocol over stdin and stdout with
// the official library, replaying a script and recording what it was sent. It is to the agent
// panel what test/fakeAi.ts was to the built-in assistant.
//
// Run as a subprocess: `bun test/fakeAcpAgent.ts`. Two files, named in the environment:
//   FAKE_ACP_SCRIPT  JSON: an array of turns, one for each prompt in order. A turn is an array
//                    of steps (below). With no turn left, the agent says "ready".
//   FAKE_ACP_TITLE   what the agent calls itself ("Fake agent" unless set).
//   FAKE_ACP_SEEN    each request it receives is appended here, a JSON object a line.
//
// Steps:
//   { say: "text" }                       a piece of the agent's message
//   { think: "text" }                     a piece of its thinking
//   { tool: "Title", kind?, ask?, fail? } a tool call: shown as started, then (ask: true) the
//                                         client is asked to allow it, then completed or failed.
//                                         Refused, it fails and the turn goes on.
//   { plan: ["first", "then"] }           a plan
//   { stop: "refusal" | "max_tokens" | "cancelled" | "max_turn_requests" }   how the turn ends
//   { exit: 3 }                           the process dies, with that code
//   { stderr: "text" }                    a line on stderr
//   { wait: 5000 }                        nothing for that long, unless the turn is cancelled

import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { Readable, Writable } from "node:stream";
import { agent, methods, ndJsonStream, PROTOCOL_VERSION, type SessionConfigOption, type SessionUpdate, type StopReason, type ToolKind } from "@agentclientprotocol/sdk";

type Step = { wait: number } | { say: string } | { think: string } | { tool: string; kind?: ToolKind; ask?: boolean; fail?: boolean } | { plan: string[] } | { stop: StopReason } | { exit: number } | { stderr: string };

const scriptPath = process.env.FAKE_ACP_SCRIPT;
const seenPath = process.env.FAKE_ACP_SEEN;
const turns: Step[][] = scriptPath && existsSync(scriptPath) ? JSON.parse(readFileSync(scriptPath, "utf8")) : [];
const seen = (method: string, params: unknown) => seenPath && appendFileSync(seenPath, `${JSON.stringify({ method, params })}\n`);
let turn = 0;
let sessions = 0;
let calls = 0;
let model = "small";
/** The turn in hand was cancelled (ACP cancels with a notification, not by ending the request). */
let cancelled = false;
let wake: (() => void) | null = null;
/** One menu, as an agent offers its models. */
const options = (): SessionConfigOption[] => [
  { id: "model", name: "Model", category: "model", type: "select", currentValue: model, options: [{ value: "small", name: "Small" }, { value: "large", name: "Large" }] },
];

const app = agent({ name: "fake-acp-agent" })
  .onRequest(methods.agent.initialize, ({ params }) => {
    seen("initialize", params);
    return {
      protocolVersion: PROTOCOL_VERSION,
      agentInfo: { name: "fake-acp-agent", title: process.env.FAKE_ACP_TITLE || "Fake agent", version: "1" },
      agentCapabilities: { loadSession: false, promptCapabilities: { image: false, audio: false, embeddedContext: true }, mcpCapabilities: { http: true, sse: false } },
      authMethods: [],
    };
  })
  .onRequest(methods.agent.session.new, ({ params, client }) => {
    seen("session/new", params);
    const sessionId = `fake-${++sessions}`;
    // Once the client knows the session: what can be typed after "/".
    setTimeout(() => void client.notify(methods.client.session.update, { sessionId, update: { sessionUpdate: "available_commands_update", availableCommands: [{ name: "plan", description: "Make a plan first" }, { name: "review", description: "Review a note" }] } }), 0);
    return { sessionId, configOptions: options() };
  })
  .onRequest(methods.agent.session.setConfigOption, ({ params }) => {
    seen("session/set_config_option", params);
    if (params.configId === "model" && typeof params.value === "string") model = params.value;
    return { configOptions: options() };
  })
  .onNotification(methods.agent.session.cancel, ({ params }) => {
    seen("session/cancel", params);
    cancelled = true;
    wake?.();
  })
  .onRequest(methods.agent.session.prompt, async ({ params, client, signal }) => {
    seen("session/prompt", params);
    const sessionId = params.sessionId;
    const update = (u: SessionUpdate) => client.notify(methods.client.session.update, { sessionId, update: u });
    // Whatever the script says, a prompt of "exit:3" kills the agent with that code: each
    // conversation is a new process, which starts the script again from its first turn.
    // What the person typed is the last part: a client may put where it is before it.
    const typed = params.prompt.at(-1);
    const asked = typed && typed.type === "text" ? typed.text : "";
    if (/^exit:\d+$/.test(asked)) process.exit(Number(asked.slice(5)));
    const steps = turns[turn++] ?? [{ say: "ready" }];
    cancelled = false;
    for (const s of steps) {
      if (cancelled || signal.aborted) return { stopReason: "cancelled" as StopReason };
      if ("wait" in s) {
        await new Promise<void>((res) => {
          const t = setTimeout(res, s.wait);
          wake = () => (clearTimeout(t), res());
        });
        wake = null;
        if (cancelled) return { stopReason: "cancelled" as StopReason };
      } else if ("say" in s) await update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: s.say } });
      else if ("think" in s) await update({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: s.think } });
      else if ("plan" in s) await update({ sessionUpdate: "plan", entries: s.plan.map((content, i) => ({ content, priority: "medium", status: i === 0 ? "in_progress" : "pending" })) });
      else if ("tool" in s) {
        const toolCallId = `call-${++calls}`;
        await update({ sessionUpdate: "tool_call", toolCallId, title: s.tool, kind: s.kind ?? "other", status: "pending" });
        let allowed = true;
        if (s.ask) {
          const answer = await client.request(methods.client.session.requestPermission, {
            sessionId,
            toolCall: { toolCallId, title: s.tool },
            options: [
              { optionId: "allow", name: "Allow", kind: "allow_once" },
              { optionId: "always", name: "Always allow", kind: "allow_always" },
              { optionId: "reject", name: "Reject", kind: "reject_once" },
            ],
          });
          seen("permission", answer);
          allowed = answer.outcome.outcome === "selected" && answer.outcome.optionId !== "reject";
        }
        if (allowed) await update({ sessionUpdate: "tool_call_update", toolCallId, status: "in_progress" });
        await update({ sessionUpdate: "tool_call_update", toolCallId, status: allowed && !s.fail ? "completed" : "failed" });
      } else if ("stderr" in s) console.error(s.stderr);
      else if ("exit" in s) process.exit(s.exit);
      else if ("stop" in s) return { stopReason: s.stop };
    }
    return { stopReason: "end_turn" as StopReason };
  });

app.connect(ndJsonStream(Writable.toWeb(process.stdout) as WritableStream<Uint8Array>, Readable.toWeb(process.stdin) as unknown as ReadableStream<Uint8Array>));

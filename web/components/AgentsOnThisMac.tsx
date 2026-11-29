// Settings → Agents (F46 step 1; web/lib/agentHelper.ts): whether
// the agent helper is running on this Mac, pairing this browser with it, and the agents it
// names. The helper's own settings file says which agents there are; nothing here can add one.
// Installing it is one line to paste into Terminal (F47), from this DO Notes, with Kokoro by choice.

import { useEffect, useState } from "react";
import { connectHelper, HELPER_VERSION, HelperError, type HelperAgent, helperIsThere, installLine, isPaired, PAIR_LINE, unpair } from "../lib/agentHelper";
import { toast, toastError } from "../ui/overlays";

type State = { kind: "looking" } | { kind: "absent" } | { kind: "unpaired" } | { kind: "paired"; agents: HelperAgent[]; speaker: boolean; version: number };

const onMac = () => typeof navigator !== "undefined" && /Macintosh|Mac OS X/.test(navigator.userAgent) && !/iPhone|iPad/.test(navigator.userAgent) && navigator.maxTouchPoints < 2;

/** The one line to paste into Terminal on a Mac, with Kokoro as a choice, and a Copy button. */
export function HelperInstall({ kokoro: startWith = false, action = "install" }: { kokoro?: boolean; action?: string }) {
  const [kokoro, setKokoro] = useState(startWith);
  const line = installLine(kokoro);
  return (
    <div className="helper-install">
      {!onMac() && <p className="muted small">The helper runs on a Mac. On your Mac, open DO Notes and use this there.</p>}
      <label className="row">
        <input type="checkbox" checked={kokoro} onChange={(e) => setKokoro(e.target.checked)} /> Also install Kokoro, for Record with Kokoro (about 750 MB)
      </label>
      <p className="muted small">To {action} it, paste this into Terminal on your Mac. It needs Bun, and says how to get it if it isn't there. It shows a pairing code to type here.</p>
      <div className="row helper-line">
        {/* It scrolls sideways on a narrow screen, so the keyboard can reach it too. */}
        <code aria-label="The line to paste into Terminal" tabIndex={0}>
          {line}
        </code>
        <button
          onClick={() =>
            void navigator.clipboard.writeText(line).then(
              () => toast("Copied: paste it into Terminal"),
              () => toast("It couldn't be copied here: select it and copy it"),
            )
          }
        >
          Copy
        </button>
      </div>
    </div>
  );
}

export function AgentsOnThisMac() {
  const [state, setState] = useState<State>({ kind: "looking" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  /** Look for the helper, and use this browser's pairing with it if it has one. */
  async function look() {
    if (!(await helperIsThere())) return setState({ kind: "absent" });
    if (!isPaired()) return setState({ kind: "unpaired" });
    try {
      const h = await connectHelper();
      setState({ kind: "paired", agents: h.agents, speaker: !!h.speaker, version: h.version });
      h.close();
    } catch (e) {
      setState({ kind: e instanceof HelperError && e.kind === "absent" ? "absent" : "unpaired" });
    }
  }
  useEffect(() => void look(), []);

  async function pair() {
    setBusy(true);
    try {
      const h = await connectHelper(code.trim());
      setState({ kind: "paired", agents: h.agents, speaker: !!h.speaker, version: h.version });
      setCode("");
      h.close();
      toast("This browser is paired with the agent helper");
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="settings-section agents-here" data-helper={state.kind}>
      <h3>Agents on this Mac</h3>
      <p className="muted">
        DO Notes can work with an AI agent you run yourself, such as Claude, on this Mac, and record notes as audio with Kokoro. A small helper starts them and passes their messages to DO Notes; it listens on this Mac only, and starts only the programs its own settings name.
      </p>
      {state.kind === "looking" && <p className="muted small">Looking for the helper…</p>}
      {state.kind === "absent" && (
        <>
          <p>No helper is running on this Mac.</p>
          <HelperInstall />
          <button onClick={() => (setState({ kind: "looking" }), void look())}>Look again</button>
        </>
      )}
      {state.kind === "unpaired" && (
        <>
          <p>The helper is running. Type its pairing code to let this browser use it.</p>
          <p className="muted small">
            It showed the code when it was installed. To see it again, in Terminal: <code>{PAIR_LINE}</code>
          </p>
          <div className="row wrap">
            <input value={code} placeholder="ABCD-2345" aria-label="The helper's pairing code" autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === "Enter" && code.trim() && void pair()} />
            <button className="primary" disabled={busy || !code.trim()} onClick={() => void pair()}>
              Pair
            </button>
          </div>
        </>
      )}
      {state.kind === "paired" && (
        <>
          <p>
            Paired with the helper.{" "}
            {state.agents.length ? (
              <>
                It names {state.agents.length === 1 ? "one agent" : `${state.agents.length} agents`}: <b>{state.agents.map((a) => a.name).join(", ")}</b>.
              </>
            ) : (
              "Its settings name no agent yet: add one to its settings file."
            )}{" "}
            {state.speaker ? "Record with Kokoro is set up (⋯ → Share & export)." : "Record with Kokoro isn't installed."}
          </p>
          {state.version < HELPER_VERSION ? (
            <div className="helper-update">
              <p>
                <b>A newer helper is here.</b>
              </p>
              <HelperInstall kokoro={state.speaker} action="update" />
            </div>
          ) : (
            !state.speaker && (
              <details className="helper-add-kokoro">
                <summary>Add Kokoro</summary>
                <HelperInstall kokoro action="add Kokoro to" />
              </details>
            )
          )}
          <button
            className="quiet"
            onClick={() => {
              unpair();
              setState({ kind: "unpaired" });
            }}
          >
            Unpair this browser
          </button>
        </>
      )}
    </section>
  );
}

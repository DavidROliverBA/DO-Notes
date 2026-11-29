# The agent helper

`do-notes-agent.ts` lets DO Notes work with an AI agent you run on your own Mac (F46,
[docs/design/F46.md](../docs/design/F46.md)). DO Notes drives agents over ACP, the
[Agent Client Protocol](https://agentclientprotocol.com), in which the client starts the agent
as a subprocess. A web page can't start a process, and the Mac app is sandboxed, so this small
helper does it and passes the messages on. It reads none of them.

One file, no dependencies. It needs [Bun](https://bun.sh). It also starts `do-notes-speak.ts`,
Kokoro's speaker for **Record with Kokoro** (F47), when that's installed: a choice, as it's about
750 MB with its voice model.

## Installing it

Most people don't need this folder: DO Notes serves the helper itself. Settings → **Agents** shows
one line to paste into Terminal on the Mac, which runs [`install.sh`](install.sh) from that DO
Notes (with its address filled in): it checks for Bun, fetches both files from the same server, so
they match it, and runs `install`. Add `-s -- --kokoro` to the line for Kokoro. The laptop kit's
`./commonplace.sh helper [--kokoro]` does the same. Paste it again to update.

From a copy of this repository:

```sh
bun agent-helper/do-notes-agent.ts install            # keep it running (launchd), and show the pairing code
bun agent-helper/do-notes-agent.ts install --kokoro   # the same, and Kokoro
bun agent-helper/do-notes-agent.ts remove-kokoro      # take Kokoro away
bun agent-helper/do-notes-agent.ts pair               # show the pairing code again
bun agent-helper/do-notes-agent.ts status             # is it running, which agents, which pages are paired
bun agent-helper/do-notes-agent.ts uninstall          # stop it and take the launchd agent away
```

`install` copies the helper to `~/Library/Application Support/DO Notes/`, and Kokoro to `speaker/`
there; installed again without `--kokoro`, a Kokoro already there is kept and updated.

Then in DO Notes: Settings → **Agents**, and type the pairing code.

## Its settings

`~/Library/Application Support/DO Notes/agent-helper.json`, made on first run, readable only
by you:

```json
{
  "port": 4760,
  "code": "ABCD-2345",
  "agents": [{ "id": "claude", "name": "Claude Agent", "command": "/opt/homebrew/bin/npx", "args": ["-y", "@agentclientprotocol/claude-agent-acp"] }],
  "paired": {}
}
```

- **agents** are the only programs the helper will ever start. Add any ACP agent: an `id`
  (letters, digits, hyphens), a `name`, the full path of its `command`, and optionally `args`
  and `env` (an API key the agent needs goes here, not in DO Notes). On first run the helper
  looks for Claude's ACP adapter and lists it if it finds one. Restart the helper after a
  change (`install` again does it).
- **folders** (optional) says where a collection's agent works, for a collection you keep in a
  folder on this Mac: `"folders": { "v6": "/Users/you/Notes/Book" }`, the key being `v` and the
  collection's number (in its address). The agent can then work on the Markdown files as well.
  Without an entry, each collection's agent gets an empty folder of the helper's own.
- **paired** holds a token for each page that has been paired, as a hash. Delete an entry, or
  the whole file, to unpair.

## What keeps it safe

- It listens on `127.0.0.1` only: nothing off this Mac can reach it.
- A page must be paired with the code before it can do anything. The token it's given works
  only from that page's own address. Five wrong codes and pairing stops for a minute.
- A page picks an agent by `id`. It can't supply a command, an argument, an environment
  variable or a folder.
- Each agent runs in a folder of its own, `~/Library/Application Support/DO Notes/agent/<key>`.
- Closing the page stops its agent.

DO Notes never holds a key or a login for an agent. How an agent signs in, and what its
provider's terms allow, is between you and that agent.

#!/bin/sh
# Install DO Notes's agent helper on this Mac (F46, F47), from the DO Notes that served this
# script: Settings → Agents shows the line to paste into Terminal,
#
#   curl -fsSL https://your-do-notes/agent-helper/install.sh | sh
#   curl -fsSL https://your-do-notes/agent-helper/install.sh | sh -s -- --kokoro
#
# It fetches the helper (and, with --kokoro, the speaker for Record with Kokoro) from that same
# server, so they match its version, then runs the helper's own `install`: a launchd agent that
# listens on this Mac only, and a pairing code to type into DO Notes. Nothing is sent anywhere.
# Run it again to update; with --kokoro to add Kokoro later.
#
# It needs Bun (https://bun.sh). If Bun isn't here it says how to get it, and stops.
set -eu

FROM="__DO_NOTES__"
KOKORO=""
for arg in "$@"; do
  case "$arg" in
    --kokoro) KOKORO="--kokoro" ;;
    *) echo "Unknown option: $arg (the only one is --kokoro)" >&2; exit 2 ;;
  esac
done

if [ -z "${DO_NOTES_HELPER_DRY_RUN:-}" ] && [ "$(uname -s)" != "Darwin" ]; then
  echo "The agent helper runs on a Mac only, for now. Listen (the speaker button) works without it." >&2
  exit 1
fi

BUN="$(command -v bun 2>/dev/null || true)"
[ -z "$BUN" ] && [ -x "$HOME/.bun/bin/bun" ] && BUN="$HOME/.bun/bin/bun"
if [ -z "$BUN" ]; then
  echo "The helper runs with Bun, which isn't on this Mac yet. Install it with:"
  echo
  echo "  curl -fsSL https://bun.sh/install | bash"
  echo
  echo "then open a new Terminal window and paste the DO Notes line again."
  exit 1
fi

DIR="$(mktemp -d "${TMPDIR:-/tmp}/do-notes-helper.XXXXXX")"
trap 'rm -rf "$DIR"' EXIT
echo "Fetching the helper from $FROM"
curl -fsSL "$FROM/agent-helper/do-notes-agent.ts" -o "$DIR/do-notes-agent.ts"
curl -fsSL "$FROM/agent-helper/do-notes-speak.ts" -o "$DIR/do-notes-speak.ts"
[ -n "$KOKORO" ] && echo "With Kokoro: its library now (about 440 MB), its voice model the first time you record (about 310 MB)."

if [ -n "${DO_NOTES_HELPER_DRY_RUN:-}" ]; then
  echo "Would run: $BUN $DIR/do-notes-agent.ts install $KOKORO"
  ls "$DIR"
  exit 0
fi
"$BUN" "$DIR/do-notes-agent.ts" install $KOKORO

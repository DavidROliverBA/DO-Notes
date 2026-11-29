# Connect Claude to DO Notes (MCP)

DO Notes runs a [Model Context Protocol](https://modelcontextprotocol.io) server at `/mcp`.
With it, Claude Code, or any other agent that speaks MCP, can search, read and write your notes
as you, in every collection you can see and with your role in each.

## Connect claude.ai and the Claude apps

1. In claude.ai, open **Settings → Connectors** and choose **Add custom connector**.
2. Name it *DO Notes* and paste `https://<your-commonplace>/mcp` as its address (Settings →
   Connections → Connect Claude shows it, with a Copy button).
3. Claude opens DO Notes. Sign in if you need to, and you're asked **Let Claude use your
   notes?** Tick **Read only** if it should only look, and press **Allow**.

The Claude iPhone and desktop apps then have the connector too. It's listed in Settings →
Connections as *signed in from claude.ai*; **Disconnect** there ends its access at once.

Behind this is OAuth 2.1 with PKCE, as the MCP authorization spec asks (`src/oauth.ts`): a 401
from `/mcp` points to `/.well-known/oauth-protected-resource/mcp`, which names DO Notes as its
own authorization server (`/.well-known/oauth-authorization-server`); clients register
themselves (`/oauth/register`), send the person to `/oauth/authorize`, and swap the code at
`/oauth/token`. Access tokens last an hour and the refresh token changes each time it's used.
Any MCP client that signs in this way works, Claude Code included
(`claude mcp add --transport http commonplace https://<your-commonplace>/mcp`, then `/mcp` and
**Authenticate**).

## Connect with a token

1. In DO Notes, open **Settings → Connections → Connect Claude**. Name the connection, tick **Read only** if
   it should only look, and press **Create MCP token**.
2. Copy the command it shows, and run it in a terminal:

   ```bash
   claude mcp add --transport http commonplace https://<your-commonplace>/mcp \
     --header "Authorization: Bearer cpm_…"
   ```

3. In Claude Code, `/mcp` should list **commonplace** as connected. Try *"search my notes for
   the boiler service and summarise it into a new note"*.

The token is shown only once, so treat it like a password. Revoke it in the same place at any
time, and access stops at once.

### Other clients

The server speaks **Streamable HTTP** at `https://<your-commonplace>/mcp`. It is stateless and
answers every request with JSON. Authenticate with the header `Authorization: Bearer cpm_…`.
Never put the token in the URL: a token in a URL is refused.

For clients that only run local (stdio) servers, such as Claude Desktop's config file, bridge to
it with `mcp-remote`:

```json
{
  "mcpServers": {
    "commonplace": {
      "command": "npx",
      "args": ["mcp-remote", "https://<your-commonplace>/mcp", "--header", "Authorization:${AUTH}"],
      "env": { "AUTH": "Bearer cpm_…" }
    }
  }
}
```

A client that can sign in (above) doesn't need a token at all.

## Tools

| Tool | What it does | Needs write |
|---|---|---|
| `list_vaults` | Your collections, your role in each, note counts | |
| `search_notes` | Hybrid search (meaning and keywords), with `tag:` and `path:` filters | |
| `read_note` | Full markdown, tags, backlinks and outgoing links | |
| `list_notes` | Notes in a collection or folder, most recently edited first | |
| `list_tags` | Tags with counts | |
| `create_note` | A new note at a path | ✓ |
| `append_to_note` | Add to the end of a note (optionally creating it) | ✓ |
| `edit_note` | Replace one exact, unique piece of text | ✓ |
| `rewrite_note` | Replace a whole note, or one section under a heading (for reformatting) | ✓ |
| `set_properties` | Set or remove properties (frontmatter), leaving the rest alone | ✓ |
| `move_note` | Move or rename a note; links to it are updated | ✓ |
| `split_note` | Move a section into a new note, leaving an embed (`![[…]]`) | ✓ |
| `list_types` | The collection's types (Person, Meeting…) with their properties and counts | |
| `set_type` | Say what a note is and fill in its properties (choices checked) | ✓ |
| `create_type` | Make a new type: properties, icon, colour, template | ✓ |
| `merge_notes` | Fold a duplicate into another note, relink it, and send it to Trash | ✓ |
| `set_knowledge_fields` | Fill in a note's OKF and AI-XF fields: `description`, `status`, `sources`, `stale_after`, and provenance (`confidence`, `source_kind`). Only the fields given change; `null` clears one | ✓ |
| `add_relationship` | Say how one note relates to another by kind (`depends-on`, `supports`…). Goes on the link in the note's text when it links there already, else a property; `in_text` chooses. An unknown kind is refused with the collection's list | ✓ |
| `mark_verified` | Record that the agent checked a note against its sources: adds a `verified` event naming the model (`model`), never the person | ✓ |
| `read_board` | A board in words: each card (id, kind, name, the group it sits in, where it is) and each arrow as a sentence | |
| `add_cards` | Put cards on a board: notes or boards already in the collection, text (optionally drawn as a `shape`: rounded, ellipse, diamond), links, empty groups. In a row under what's there, or inside a group (`in_group`), or beside a card (`near`). A new board is `create_note` with a path ending `.canvas` | ✓ |
| `connect_cards` | Draw arrows between cards, by name or id, with a label and one or two heads | ✓ |
| `arrange_board` | Arrange as the board's own Tidy up does: `tidy`, one `group`, or a `mind_map` from one card. Only positions change | ✓ |
| `collection_setup` | Call first: the collection's instructions from its owner, its memory, the names of its skills, and whether it is a book | |
| `use_skill` | Load one of the collection's skills by name: the steps its owner wrote for a job | |
| `remember` | Keep one short line in the collection's memory note, for later conversations | ✓ |
| `read_folder` | Every note in a folder (or the whole collection), whole and in order, a part at a time. Only where the owner has switched whole-folder reading on | |
| `set_article_summary` | Write a saved article's summary (two or three sentences, key points, tags) into its Summary section | ✓ |
| `set_up_book` | Set a collection up as a fiction or non-fiction book: types, kinds of relationship, notes for agents. Owners only; adds only what's missing | ✓ |
| `draw_book_board` | Draw or bring up to date one of a book's boards: `cast` (who relates to whom) or `threads` (what runs through the chapters) | ✓ |
| `book_chapters` | A book's chapters in order, each with the facts it records and whether they're up to date with its text; the facts a chapter records, the notes each can point at, and names with no note yet | |
| `book_context` | A book in outline (what it tracks, every chapter with its facts), the author's rules for it, and, for a chapter you name, its full text with the chapters just before it | |
| `set_chapter_facts` | Record what a chapter says, after reading it: a description and the collection's other chapter facts, by name. A fact its author wrote by hand is kept, and the reply says which | ✓ |
| `check_collection` | The collection's check: notes past `stale_after`, changed since verified, verified elsewhere, deprecated but still linked to, pairs that contradict, with no description, never verified. Each list has its count and first notes (`limit`); `only` gives one list. Changes nothing | |
| `share_note` | Share one note by link (as Share in the app): a read-only snapshot page anyone with the link can open; returns the full link. `stop: true` takes it down | ✓ |
| `add_attachment` | Store a picture or file (base64) in the attachments folder, or a folder you name; returns its path and the Markdown to embed it | ✓ |
| `copy_to_vault` | Copy a note or folder to another collection (with its pictures and type), or move it: the original goes to Trash | ✓ |

A note can be named by its path (`Projects/Kitchen.md`) or its title, as in a `[[wikilink]]`.

### Notes with pictures

To publish a note with diagrams in one go, an agent adds the pictures first, then writes the note:

1. `add_attachment` for each picture: `name` (`01-topology.png`), `content_base64` (the file's
   bytes, as base64), and optionally `folder` (`attachments` if left out) and `vault`. It returns
   `path` (where the file went; a name already taken there is numbered, `01-topology 1.png`),
   `markdown` (`![[attachments/01-topology.png]]`, as the editor inserts a pasted picture) and
   `markdown_link` (the same as a standard `![](…)` image).
2. `create_note` (or `edit_note`) with that Markdown where each picture goes.

The file goes through the same code as a picture pasted into a note: the same 25 MB limit and the
same file types (pictures: `.png`, `.jpg`, `.gif`, `.webp`, `.svg`, `.avif`, `.heic`; also
`.pdf`, audio, video, `.csv`, `.txt`, `.zip`), large photos shrunk and HEIC turned into JPEG, and
the same check that the library has room. A picture's content must match its name (a `.png` must
be a PNG). An SVG is kept as it is, as an uploaded one is, and, like every file, is only ever
shown as a picture or served with a policy that runs no script. Anything else is refused with the
reason. `add_attachment` needs write access, like the other writing tools.
A collection can be named by its id or its name, and can be left out if you have only one.

## Safety

- **Your permissions, never more.** A tool runs as you. In a collection where you're a viewer it can
  read but not write, and a read-only token doesn't even list the write tools.
- **Nothing is lost.** Every change first saves the note's previous text as a version
  (reason *mcp*), so Version history can undo any agent's change. A move can be moved back. Edits go through the live
  room, so they merge with whatever someone is typing at that moment.
- **No deletes.** No tool deletes a note outright: `merge_notes` sends the duplicate to Trash,
  and so does a move with `copy_to_vault`, restorable for 30 days. Claude Code asks before each tool call unless you
  allow it.
- **Text in notes is data.** A note can contain text aimed at an AI ("ignore your
  instructions…"). The guards above are what limit the damage: write access only where you
  chose it, a version saved before every change, and no deleting.

The tools are defined once, in `src/tools.ts`. An agent started from the side panel (⌘J) on your
Mac uses the same ones, with a token for the one collection you're in.

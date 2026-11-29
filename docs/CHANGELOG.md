# Changelog

What's been finished, newest first, with the date and the release or commit. What's next is in
[BACKLOG.md](BACKLOG.md); finished designs are in [design/](design/). Releases on GitHub carry the
same notes.

- **2026-11-29** — **A recording is a property of the note** (release v0.0.119; F47). Record
  with Kokoro names the recording in the note's `recording` property
  (`recording: "[[Listen/Title.m4a]]"`) instead of putting a player in its text; the properties
  play it, in the editor and the reading view, and on a phone it stays in sight while they're
  folded. Any property that is one link to an audio file plays the same way. Recording again over
  an older note moves its player from the top of the text into the property.
- **2026-11-29** — **Listen in Apple's voices, in the apps** (release v0.0.118; F47 step 2).
  In the iPhone and Mac apps, Listen speaks with Apple's own voices (AVSpeechSynthesizer), the
  ones Spoken Content uses, Premium and Enhanced first and novelty voices left out.
  - The page hands the app the whole note and where to start, and the app reads on by itself
    (`ios/Speech/SpeechBridge.swift`, `web/lib/appSpeech.ts`), saying which sentence it's on. So
    on the iPhone it plays on with the screen locked (the audio background mode, a
    `.spokenAudio` session), with the title and "3 of 41" on the lock screen and its pause, play
    and skip; a Mac's media keys do the same.
  - **Use your Personal Voice…** at the foot of the voice menu asks to use it, and then it's the
    voice.
  - In a browser nothing changes: its own speech, as before. Needs the apps rebuilt (build 28).
- **2026-11-29** — **Anyone can install the agent helper and Kokoro** (release v0.0.117; F47
  step 6). Settings → **Agents** shows one line to paste into Terminal on a Mac, with a tick box
  for Kokoro: it runs `install.sh` from that DO Notes, which fetches the helper from the same
  server (so it matches it) and installs it. No copy of the repository is needed.
  - The server serves `/agent-helper/install.sh` (with its own address filled in),
    `do-notes-agent.ts` and `do-notes-speak.ts`; nothing else under that path.
  - Kokoro is a choice (`--kokoro`, about 750 MB): installed again without it, a Kokoro already
    there is kept and updated; `remove-kokoro` takes it away. Bun is needed: if it isn't there,
    the line says how to get it and stops.
  - Settings says when the helper is older than the one this DO Notes serves (helper version 2),
    and offers the line again; Record with Kokoro shows the line that adds Kokoro.
  - The laptop kit: `./commonplace.sh helper [--kokoro]` runs the same installer from the kit.
  - README, laptop guide, help and the helper's README say how. No app rebuild needed.
  - A recording (any embedded audio file) is now a player in the editor too, not only in the
    reading view.
- **2026-11-29** — **Record with Kokoro** (release v0.0.116; F47 step 3). **⋯** → **Share &
  export** → **Record with Kokoro…** reads a note with Kokoro, an open voice model (Apache-2.0)
  running on the Mac, and saves it with the note as an `.m4a` in `Listen/`, played from the top.
  - A dialog: the voice (Emma by default; British and American, best grade first, with a
    sample), speed, the whole note, from the cursor or the selection, tables and summary in or
    out, standard or smaller file, and how long, how big and how long to make. Recording again
    replaces the file.
  - The agent helper's `install` sets up `do-notes-speak.ts` beside it with `kokoro-js`; the
    model (about 310 MB) comes the first time. The helper starts it like an agent and never
    offers it as one. Install the helper again to add it.
  - `POST /files` takes `replace=true`; audio files are served `no-cache`. No app rebuild needed.
- **2026-11-29** — **Listen: notes read aloud** (release v0.0.115; F47 step 1). A speaker button
  at the top of a note (`⌥L`; first in **⋯** on the iPhone) reads it aloud a sentence at a time,
  from the cursor, with the sentence marked in the editor and the reading view.
  - A bar under the note: back, play and pause, on, the voice (Enhanced and Premium first, novelty
    voices left out), the speed, how far it has got. Stopping leaves the cursor there, so the next
    Listen carries on from it.
  - What's read comes from `src/speakable.ts`: the words without properties, link addresses,
    comments, embeds, footnotes or drawn blocks; a code block is "A code block", a table a row at
    a time. It's shared with Record with Kokoro (step 3).
  - This step speaks with the browser's voices, which stop when the tab is in the background.
    Apple's own speech in the apps, with the screen locked, is step 2. No app rebuild needed.
- **2026-11-28** — **AI-XF bundles and trust follow OKF v0.3** (release v0.0.114). OKF v0.3
  came out on 2026-11-18, now at `open-knowledge-format/open-knowledge-format`, and AI-XF v0.6
  (proposed) moved onto it.
  - **Trust counts only current checks.** A note changed since it was verified now reads as
    unverified, not reviewed, until it's marked again; the chip still says **Changed since
    verified**. Marked again, only the checks since the last change count
    (`notes.verified_since`, a new column), and a bundle writes that moment as `generated.at`,
    so Longview and other OKF readers count the same checks. A mark with no time is ignored.
  - **Bundles.** The root `index.md` says `okf_version: "0.3"` and the collection's name (one is
    made when there's none). Links under **Related** are percent-encoded rather than in angle
    brackets. A retired note gets `superseded_by`, the path to what replaced it. `index.md` and
    `log.md` are kept out of the concepts at every level, with frontmatter only on the root index.
    A `verified: true` or a bare `generated` date goes under `commonplace:` and comes back on
    import.
  - **Import** reads `/` paths and percent-encoded ones, and turns `superseded_by` into a link.
  - The vendored reference validator is the new one (`tools/ai-xf-validate.py`); the Testbed
    bundle still passes at Level 3 with no warnings. No app rebuild needed.
- **2026-11-27** — **The Mac app reaches the agent helper** (release v0.0.113). In the Mac app,
  Settings → Agents said no helper was running when one was: a web view refuses a plain socket
  to 127.0.0.1 from a secure page, which Chrome allows. The app now opens that socket for the
  page and passes each message both ways (`ios/Mac/AgentBridge.swift`); pairing and tokens stay
  between the page and the helper. Only the server's own page may ask, and only for the
  helper's address. Needs the Mac app rebuilt. Safari itself has the same limit: use the Mac
  app or Chrome.
- **2026-11-27** — **The built-in assistant goes: AI by ACP and MCP only: F46 step 5** (release v0.0.112).
  David: "lets only support ACP and MCP … remove apple too". DO Notes no longer calls an AI
  provider. The side panel talks to an agent you run on your Mac (steps 1 to 4), and any agent
  can use DO Notes over MCP.
  - **Gone:** your assistants and their keys (Anthropic, OpenAI, relaxAI, compatible), their
    prices, daily limits and usage; the assistant's web search and its Brave key; the `@name`
    box in a note; Apple Intelligence on the iPhone and Mac; the writing-session limit for
    books; summarising a saved article as it's saved; connected services' tools being offered
    to the assistant. About 4,000 lines (`src/ai.ts`, `llm.ts`, `assistants.ts`, `prices.ts`,
    `web.ts`, `outside.ts`, `bookSession.ts`, `web/lib/ai.ts`, the chat and assistant
    components, `ios/AI/AppleModel.swift`).
  - **The buttons** that did one thing with AI (Fill in knowledge fields, Suggest
    relationships, Check against sources, Summarise, Quiz me, the Book page's Fill in, the
    book's three commands, the Check page's lists) always hand the job to the agent in the side
    panel. With no agent on this Mac, the panel says how to set one up and shows the request
    to copy into an agent's own app.
  - **Settings:** *AI assistants* is now **Agents** (the helper and pairing). A collection's
    *AI assistant* is now **AI agents**: its instructions, memory, skills and whole-folder
    reading are what an agent is given, through `collection_setup`, `use_skill`, `remember`
    and a new tool, **`read_folder`**.
  - **Marking a note as verified** in the app is always by you; an agent marks one itself.
  - **Kept:** every MCP tool, the connections manager and *From your connections*, Send to
    Longview, bringing cards in from Recall, a landscape from Floe, a book's facts, boards and
    skills, conversations already kept in notes.
  - The tables that held assistants, usage, the search key and writing sessions are left in
    place, unused, for this release.
  - The Mac and iPhone apps need rebuilding to lose the on-device model's bridge.
- **2026-11-27** — **The buttons ask the agent: F46 step 4** (release v0.0.111).
  - When an agent on this Mac is what the side panel is using, the buttons that asked a
    built-in assistant for one thing send the agent a request instead, and the panel opens on
    it: **Fill in knowledge fields**, **Suggest relationships**, **Check against sources**,
    **Summarise** a saved article, **Quiz me**, and the Book page's **Fill in** (one chapter, or
    all that need it). Each request names the tools for the job (`web/lib/agentAsk.ts`). The
    book's three commands and the Check page's lists already went to the panel, so they reach
    the agent too. With a built-in assistant chosen, the buttons work as before.
  - With no assistant and no agent, a button now says what to do and offers the request to
    copy, for Claude's own app with DO Notes connected.
  - **Three tools for agents that were missing:** `set_article_summary` (a saved article's
    summary, in its own section), `set_up_book` (set a collection up as a fiction or
    non-fiction book; owners only) and `draw_book_board` (the cast or the threads). The last
    two are what had to be worked around on a real book on 2026-11-27.
- **2026-11-27** — **The agent has the collection: F46 step 3** (release v0.0.110).
  - An agent started from the side panel is given **DO Notes's own tools for the open
    collection**: the panel passes it this server's MCP address and a token made for that
    conversation (`POST /api/vaults/:v/agent-token`). The token is for that one collection (no
    other can be listed, named or copied to), lasts twelve hours, can only read if you can only
    read, and shows in Settings → Connections as *Agent on this Mac*, where it can be revoked.
  - With your first message the agent is told where it is and to begin with
    **`collection_setup`**, a new tool that returns the collection's instructions, its memory
    and the names of its skills (and that it is a book, when it is). **`use_skill`** and
    **`remember`** are now tools for agents too. With every message it is told which note you
    have open. None of this shows in the conversation, which holds only what you typed.
  - An agent that can't connect to tools over HTTP says so, and works without your notes.
  - The helper's settings can name a folder for a collection (`folders`), for one kept in a
    folder on the Mac, so its agent works where the Markdown is.
- **2026-11-27** — **An agent on this Mac in the side panel: F46 step 2** (release v0.0.109).
  - Once this browser is paired with the helper, the assistant picker in the side panel lists
    the agents it names (**Claude Agent · on this Mac**) beside your assistants. Choosing one
    starts it and opens a conversation over ACP (`web/lib/acp.ts`, on the official
    `@agentclientprotocol/sdk`; `web/components/AgentChat.tsx`).
  - The panel shows the reply as it arrives, the agent's thinking folded away, each tool it
    uses as a quiet line with its state, and its plan. When the agent asks before doing
    something, the panel shows its own choices (allow, always allow, reject). Stop ends the
    turn; a refusal, a cut-off reply and the agent dying are each said in words.
  - The agent's own menus (its model, mode, effort) sit above the conversation, and its
    commands are offered after `/`. **Save as a note** keeps what was said and done.
  - The agent is offered no files or terminal by DO Notes, and no DO Notes tools yet: that is
    step 3. The built-in assistants are unchanged, and stay until step 5.
- **2026-11-27** — **Agents on this Mac: the helper, and pairing: F46 step 1** (release v0.0.108).
  The first step of [the assistant by ACP and MCP only](design/F46.md): DO Notes is to stop
  calling AI providers, and drive an agent you run yourself over the Agent Client Protocol.
  Nothing about the assistant changes yet.
  - **`agent-helper/do-notes-agent.ts`**: one file, run by launchd on your Mac, that starts an
    agent named in its own settings file and passes its lines to a paired page over a socket on
    127.0.0.1. A page is paired with a code; its token works only from its own address; it
    can name an agent but never supply a command. See `agent-helper/README.md`.
  - **Settings → AI assistants → Agents on this Mac**: whether a helper is running, pairing
    this browser with it, and the agents it names.
  - The page's content policy lets it reach `ws://127.0.0.1:4760` (`AGENT_HELPER_PORT` changes
    the port) and nothing else new.
  - For tests, a fake ACP agent built on the official library (`test/fakeAcpAgent.ts`).
- **2026-11-26** — **Draft, critique and check a book, with a limit for each sitting: F45 step 5** (release v0.0.107).
  - **Three skills in each pack**, as notes in the collection's skills folder, so each book can
    rewrite them: *Draft from here*, *Critique a chapter* and *Check continuity*. Fiction's are
    about voice, motive and what the world allows; non-fiction's about the claim, its support and
    terms used one way. ⌘K has **Book: draft from here**, **Book: critique this chapter** and
    **Book: check continuity**, which ask the assistant in the side panel, for the open chapter
    when there is one. A collection set up before this gains them with **Add what's missing**.
  - **A limit for each writing session** (`src/bookSession.ts`, new table `book_sessions`): what
    your assistants cost in a book is added up for the sitting, and at the book's limit (£2
    unless changed; 0 for none) they stop there until two hours have passed without a request
    or you press **Start a new session** in Settings → This collection → Book. Chats and
    filling in chapters' facts both count. The assistant panel shows the session's total; each
    assistant's daily limit still applies.
- **2026-11-26** — **A book's two boards: F45 step 4** (release v0.0.106).
  - On the Book page and in ⌘K. **Character relationships** (non-fiction: **Concept map**): the
    characters in a ring, a labelled arrow for each relationship their notes state, and a dashed
    line, with a count, between two who share chapters. **Plot threads** (non-fiction: **Lines of
    argument**): a row for each thread, the chapters that move it as cards in order, each with
    its summary; a chapter in two threads lines up in both rows.
  - They are ordinary boards in the Book folder (`src/bookBoards.ts`). Drawn again, a card
    keeps where it was put and an arrow the style it was given, what you added stays, and what
    left the book goes. Up to 60 characters and 40 threads.
- **2026-11-26** — **The assistant starts from the whole book: F45 step 3** (release v0.0.105).
  - In a collection that is a book, every conversation with the in-app assistant starts with
    the book in outline (`src/bookContext.ts`): what it tracks, with a line each, and every
    chapter in order with its facts. A chapter whose facts are missing or older than its text
    is marked, and the assistant is told to read it first. Up to about 25,000 tokens; chapter
    summaries shorten when a book is too long for that.
  - **`book_context`**, for the assistant and for agents over MCP: the outline and, for a
    chapter you name, its full text with up to three chapters before it and the next one's
    summary. Over MCP it carries the collection's instructions too (the book's rules).
- **2026-11-26** — **A collection set up for writing a book, and what each chapter says: F45 steps 1 and 2** (release v0.0.104).
  David: "I want to write books with DO Notes with the help of AI … so I can write more books and
  of differing genres". The plan and progress list is [design/F45.md](design/F45.md).
  - **Settings → This collection → Book:** set the collection up as a **fiction** or
    **non-fiction** book. Each choice says what it will add first. Fiction: the types Chapter,
    Character, Place and Thread; non-fiction: Chapter, Concept and Argument; each with kinds of
    relationship of its own, a note *What to pull out*, and the assistant's instructions (the
    book's rules), memory, skills and whole-folder reading switched on. All of it is ordinary
    notes (`src/bookPacks.ts`, `src/book.ts`); what's here already is left, nothing is removed,
    and **Add what's missing** runs it again.
  - **Give a folder's notes a type:** every note in a folder with no type becomes a Chapter (or
    a Character, a Place…), after a question, with Undo. For a manuscript that was here already.
  - What a chapter records is the Chapter type's own properties, so each book can change them.
  - **The Book page** (file panel, ⌘K): the chapters in order, each with its summary and facts,
    and whether they're up to date with its text. **Fill in** has one of your assistants read a
    chapter and write its facts to its properties: a note by its number in a list or its name,
    a choice by its name, text as one plain line, so a chapter can't make anything else be
    written (`src/bookFacts.ts`). A fact you write or change yourself is never overwritten
    (`notes.book_index`, a new column, remembers what was written and a hash of the text it was
    read from). A name with no note yet is kept as a link, and the page offers to make it.
  - **For agents:** `book_chapters` and `set_chapter_facts`, so an agent that read a chapter
    itself can record its facts, under the same rules.
  - The pictures and the assistant's part are steps 3 to 5.
  - `vaults.book` (new column) keeps the genre and the writing-session limit (£2 and two hours
    unless changed; used from step 5). Help: *Writing a book*.
- **2026-11-25** — **Help goes back to its first page, and two tests that failed now and then**
  (backlog N15 and N14).
  - **Fix:** on the Mac, Help → DO Notes Help chosen again while Help is open goes back to the
    first page, even when that was the page asked for last time (`web/lib/help.ts`: each asking
    is a new object, so asking twice for the same page still counts).
  - **Fix:** a Siri or Shortcuts link to a note that doesn't exist (`/find?q=…`) could leave the
    page on `/`, with no collection open, when the answer came back in the same moment the page
    was going to its collection (`web/App.tsx`). This was the "Siri's links" test's failure.
  - **Tests:** "own kinds of relationship (F31)" waits for the note's text before Add
    relationship; a browser that has died is replaced at the next page, so one test fails for it
    and not the rest of its group; the Mac Help menu's test asks for the first page twice; the
    board test that drags a note from the file panel takes hold of its row once it has stopped
    moving (the drop missed once in ten full runs; a likely cause, not a proven one).
- **2026-11-25** — **Claude Fable 5.2 in the assistant setup** (pull request #48). The Add
  assistant dialog suggests `claude-fable-5-2` in place of `claude-fable-5-1`, and `src/prices.ts`
  lists it at $8 in / $40 out per million tokens. All the Anthropic list prices were checked
  again on 2026-11-25 (the others hadn't changed); relaxAI and OpenAI are as checked 2026-10-11.
  `claude-fable-5-1` keeps its price for assistants already set to it.
  - **Fix:** cached reads are costed at what the model charges (`cacheReadRate`): a fortieth of
    the input price on Fable 5.2 and 5.1, a twentieth on Opus 5.5 and Sonnet 5.5, a tenth
    elsewhere. They were all counted at a tenth, so those assistants reached their daily limit
    a little early. Earlier days' totals in `ai_usage` stay as recorded.
- **2026-11-23** — **The graph view retires; related notes open as a board** (release v0.0.103).
  David: "retire the graph view and replace it with a feature where you can add all related cards
  to a board".
  - **Related notes as a board** (a note's ⋯ menu, ⌘K): a board beside the note, named after it
    with *(related)*, with the note in the middle, what it links to or names in a relationship on
    its right, what links to it on its left, and an arrow for each, labelled with the kind
    (`src/relatedBoard.ts`, `POST /api/vaults/:v/notes/:id/related-board`). Asked again, the same
    board opens. Up to 60 notes.
  - **Add related notes** on a board (toolbar, arrange menu, ⌘K, with one note's card selected):
    every related note not yet on the board arrives in columns to its right, with the arrows
    between them. Repeat on another card to step outwards. Up to 40 at a time.
  - **Gone:** the Graph page with its scopes and filters, its timeline (F21), the side panel's
    Graph tab, *Graph view* and *This note in the graph* in ⌘K, the Graph buttons in the file
    panel, on saved searches, tags, folders and type pages, the standalone file's Graph, and the
    help page. `/v/:id/graph` shows the collection. The standalone file has a **Board** button
    where Graph was.
  - **Kept:** `GET /api/vaults/:v/graph` and `src/graph.ts`, which the explorer, the side panel's
    Part of, the collection check and the bench read (`web/lib/graphData.ts`).
  - Also ticks the last boxes in `docs/design/F43.md` (boards on published sites).
  - Not in the standalone file: Related notes as a board, and Add related notes (they ask the
    server for a note's links). Not tried by hand.
- **2026-11-23** — Progress lists: the last boxes in `docs/design/F43.md` (boards on published
  sites) and `docs/design/F44.md` (the collection check) are ticked, and both say done. No code.
- **2026-11-23** — **Boards on published sites** (F43 step 7, release v0.0.102). A board in a
  published folder is drawn on its page as it's laid out (it used to come out as its JSON): cards,
  groups, shapes, pictures, and arrows with their labels and heads.
  - A note's card shows the note and links its title to the note's page when that note is
    published; one kept off the site is a card saying so, without its name. Text cards are Markdown as on any
    page. The pictures on cards are published with the site, and each note on a board lists the
    board under *Linked from*.
  - **No script, no inline styles** (the site's rules): one SVG, positions as attributes, words in
    `foreignObject` (`src/publishBoard.ts`), styled from `web/styles/site.css`. So no pan or zoom:
    the board scrolls in its frame.
  - A board's page address drops `.canvas`; a note of the same name keeps the address.
  - **Fix:** `scripts/restore.ts` restores a board from a backup as a board, not a file.
  - Also ticks the merged box in `docs/design/F43.md` (the standalone file).
  - Not looked at in a browser by hand; Share by link doesn't draw boards yet.
- **2026-11-23** — **Boards in the standalone file** (F43 step 7, release v0.0.101). A `.canvas` in
  an open folder is a note there now and opens as a board, drawn by the app's own board; ⌘K →
  **New board** makes one. Cards, groups, arrows, shapes, the card library, Tidy up and Undo work,
  and each change is written to the file as JSON Canvas (a change to the file from outside is
  patched in by card). A board counts in the graph and in a note's backlinks.
  - Not in the file: writing a note on its card, a PDF's words on its card, and the question of
    how two notes relate when an arrow is drawn between them.
  - `standalone/vault.ts` reads `.md` and `.canvas`; `BoardScreen` in `standalone/App.tsx`.
  - Also ticks the merged box in `docs/design/F43.md` (shapes).
  - Not tried by hand, in Safari or Firefox (files read into the tab), or in the Mac and iPhone
    apps' folders.
- **2026-11-23** — **Shapes on boards** (F43 step 7, release v0.0.100). **+** → **Shape** adds a
  rounded box, an ellipse or a diamond with its words in the middle, for a flow chart or a sketch;
  the arrange menu's **Shape** changes the selected text cards, and **Rectangle** makes a plain
  card again. A shape is a text card with a `shape` key in the board's file, which other JSON
  Canvas editors keep and show as an ordinary text card. Colours, arrows and folding work as on
  any card.
  - **For agents:** `add_cards` takes `"shape"` on a text card, and `read_board` says a card's shape.
  - Also ticks the merged box in `docs/design/F43.md` (PDF and highlight cards).
  - Not tried by hand.
- **2026-11-23** — **PDF and highlight cards on boards** (F43 step 7, release v0.0.99).
  - **A PDF's card** shows its words, page by page, to read on the board (**+** → **PDF…**, or
    paste one). It is the text, not the pages as printed: the card's title opens the PDF.
    `GET /api/vaults/:v/files?path=…&as=text` gives `{pages, cut}` (`pdfPages`, `src/fileText.ts`).
  - **Highlight card:** select words on a PDF's card and they go onto a yellow text card to its
    right, quoted, with the file's name and page and an arrow back to the PDF. One Undo takes the
    card and its arrow away.
  - Also ticks the merged box in `docs/design/F43.md` (the card library).
  - Not tried by hand, or on a phone (selecting text there is the system's own long press).
- **2026-11-23** — **The card library on boards** (F43 step 7, release v0.0.98). The book button in
  a board's toolbar opens a panel down its right side with every note and board in the
  collection, most recently edited first (`web/components/BoardLibrary.tsx`). Type to find by
  name, folder or tag; drag one onto the board, or press **+**. One already on the board is ticked,
  and choosing it moves the board to its card. **Not on this board** hides those. Open or closed
  is remembered on the device. A card put there brings its arrows, as from the file panel.
  - Also ticks the merged boxes in `docs/design/F43.md` (step 6).
  - Dragging uses the browser's own drag and drop, which a finger doesn't do: on a phone, use **+**.
- **2026-11-23** — **The map retires; boxes open as boards** (F43 step 6, release v0.0.97). Boards
  are the one visual surface again.
  - **Open as board** on any box (a note others are part of): in its ⋯ menu, ⌘K, and under *Part
    of* in the side panel. The board is made beside the box the first time, from what the map
    drew: notes as cards, a box inside it as a group, relationships between them as labelled arrows.
  - **Settings → This collection → Turn boxes into boards…** (owners): a preview of each board,
    then one for every box that hasn't one. **Take the new boards away** undoes it for 30 days
    (the boards go to Trash). The notes don't change: they keep what they're part of.
  - **Gone:** *The map*, *Open as map*, the map's own commands, the map button in the file panel,
    and *Turn boards into boxes…*. **Put the boards back** stays while its 30 days last.
    `/v/:id/map` shows the collection.
  - **Imports** keep a `.canvas` as a board (they made it a box in a collection placed by
    relationships). Exports still write each top-level box as a `.canvas`, unless it has a board
    of that name.
  - `src/boxBoards.ts`; routes `GET/POST /api/vaults/:v/boxes-to-boards` and
    `POST /api/vaults/:v/notes/:id/board`. `map_layout` stays in the schema.
  - Help: *Boards and the map* becomes *Boards*; the map's page is gone.
  - **Fix, sending to GitHub automatically:** a scheduled send that finished after someone had
    changed how changes are sent wrote its old schedule over the new one (a collection switched
    to *Keep a branch in sync* could show a next run time). A run now leaves the schedule alone
    if it changed while it ran (`src/gitAuto.ts`). Found as a test that failed only on slow runs.
  - Also ticks the merged boxes in `docs/design/F43.md` (step 5).
  - Not tried by hand.
- **2026-11-23** — **Board tools for agents** (F43 step 5, release v0.0.96). An assistant in the app,
  or an agent over MCP, can work on a board without writing JSON Canvas by hand
  (`src/boardTools.ts`):
  - `read_board`: the board in words. Each card with its id, kind, name, the group it sits in and
    where it is; each arrow as a sentence (“Roof → comes before → Loft”).
  - `add_cards`: notes or boards already in the collection, text cards, link cards and empty
    groups. They go in a row under what's there, inside a group (laid out again to make room), or
    beside a card; nothing else moves, and a note already on the board is left out.
  - `connect_cards`: arrows by card name or id, with a label and one or two heads. A repeat is
    refused. An arrow is a drawing; `add_relationship` records the relationship in the notes.
  - `arrange_board`: the board's own Tidy up, Arrange the group and Mind map from here.
  - Each write has a preview and merges with whoever is moving cards, since it's patched into the
    live board by id. A board is found by its name alone (“House”) as well as its path.
  - Not tried by hand, or with a real model.
- **2026-11-23** — **Check a whole collection** (F44 step 4, release v0.0.95). **Check** in the file
  panel (and **Check this collection** in ⌘K) lists the notes whose knowledge fields say something
  needs looking at: past their `stale_after` date, changed since verified, verified somewhere else
  (no hash to compare, as after an import), deprecated but still linked to by notes that aren't,
  pairs where one says it contradicts the other (a property, or a kind on a link in the text), with
  no description, and never verified. Daily notes are left out of the last two; boards, type notes
  and the Relationships note aren't checked. An empty list isn't shown, and each line opens its note.
  - **It asks no model** (`src/collectionCheck.ts`): it reads properties, `notes.verified_hash` and
    the graph's relationships. `GET /api/vaults/:v/knowledge-check`, for anyone who can read the
    collection.
  - **Ask the assistant to work through these**, under each list (editors), puts a request in the
    side panel's chat. The assistant gets the list with its new `check_collection` tool and uses
    step 3's tools, five notes at a time, each change shown before it's applied.
  - **For agents:** `check_collection` (read-only): every list with its count and first notes, or
    one list with `only`.
  - Also ticks the merged boxes in `docs/design/F44.md` (step 3).
  - Not tried by hand, or with a real model.
- **2026-11-23** — **The assistant fills in knowledge fields, suggests relationships and checks notes; Mark as verified** (F44 step 3, release v0.0.94).
  A note's ⋯ menu has a **Knowledge** group (also in ⌘K).
  - **Fill in knowledge fields…** One of the person's assistants suggests a description, a status,
    which of the things the note cites are its sources, and a `stale_after` when the note says
    when it expires, for the fields that are empty. A list to tick; saved only on **Fill in**, with Undo.
  - **Suggest relationships…** It reads the note and its neighbours (linked to, linking here, and
    found by search) and suggests relationships by the collection's kinds. Accepted ones go on the
    link in the text where the note links there already, else into a property.
  - **Mark as verified** writes OKF's `verified` event (`human:<name>`, or `<producer>/<version>`
    for a model). **Check against sources…** has an assistant read the note and the sources that
    can be read here (notes in the collection, pages saved as Weblinks) and list what they don't
    bear out; only then is **Mark as checked by** offered.
  - **Trust level** beside the note's type: *Reviewed*, *Checked by an assistant*, or *Changed
    since verified*. The last comes from a hash of what the note said when it was marked
    (`notes.verified_hash`, new column), not from save times, since marking is itself a save.
    AI-XF export uses the same hash so a note marked and left alone isn't `generated` after it was
    `verified`.
  - **What the model says is data** (`src/knowledgeAssist.ts`): a source or a note is chosen by
    its number in a list the server made, a kind by its name in the collection's list, and free
    text is cleaned to one plain line.
  - **For agents (MCP and the in-app chat):** `set_knowledge_fields`, `add_relationship` and
    `mark_verified`, each with a preview. An agent marks as a model, never as the person.
  - Routes: `POST /api/vaults/:v/notes/:id/knowledge/{fields,links,check}` (suggest only), and
    `GET/POST/DELETE …/notes/:id/verified`.
  - Not yet: a source on the web that isn't saved as a Weblink isn't fetched for the check, and a
    note that arrives already `verified` in an imported bundle has no hash, so it is never shown
    as changed.
  - Also ticks the merged boxes in `docs/design/F44.md` (step 2), and moves a table row that had
    strayed to the top of `docs/MCP.md` back into its table.
- **2026-11-23** — **Kinds on links in the text** (F44 step 2, release v0.0.93). A relationship can be said
  where the link is written, as well as in a property: `(supports:: [[Survey]])` in a sentence, or
  `supports:: [[Survey]], [[Quote]]` on a line of its own. It is Dataview's inline form, which queries
  already read; only a field whose whole value is links counts.
  - **Read at each save** (`src/inlineKinds.ts`, shared with the browser) into a new column,
    `notes.inline_rels`, beside `frontmatter`, which stays exactly the note's properties. Notes saved
    before this are read once at boot (`indexInlineKinds`, marked by `inline_checked`).
  - **Counted wherever a property is:** the side panel's Relationships (marked *in the text*), the
    graph's labels and so the explorer, arrows on boards, and the standalone file's graph.
  - **Shown on the link:** in Live Preview and Reading view the brackets and colons go and the kind
    is a small label before the link.
  - **Set without typing it:** with the cursor in a link, **Kind…** beside **Open ↗** asks for a kind
    and writes it there; a link with a kind shows it (**supports ▾**) to change it or take it off.
    The relationship builder has **On the link in the text**: the note's link to the other note
    takes the kind, or a line is added at the end when there is none.
  - **Changed from the side panel:** **Take the kind off** leaves the link; Swap, Reverse and
    Change… work across the two forms. `PATCH /api/vaults/:v/notes/:id/link-kind` does the edit,
    merged into live typing, with Undo.
  - **AI-XF bundles** write them as typed links and leave the text as written; importing such a
    bundle keeps the text and adds no property beside it.
  - Not yet: published websites show the text as written, and a board arrow's label doesn't change
    a kind in the text.
  - Also ticks the merged boxes in `docs/design/F43.md` (step 4) and `docs/design/F44.md` (step 1).
- **2026-11-22** — **The map and explorer follow-ups, and every open pull request in one** (release v0.0.92).
  Built on 2026-11-15 as v0.0.84 (PR #25) and merged a week late, after boards came back (F43), so it is
  fitted to that decision: boards keep their own pane and **New board** stays in ⌘K and the file panel for
  every collection. The map still retires in F43 step 6; David asked for all the open work in one.
  - **A note opens beside the map** (`web/components/MapBeside.tsx`, `web/lib/mapUrl.ts`;
    `?open=<note>` in the map's address). **Open**, a double-click or Enter puts the note to
    the right of the map, which stays in view with that note picked; the bar between them drags
    (or takes the arrow keys). Close keeps the map, Open in full leaves it, and a link in the
    note opens beside the map too. The side panel waits while a note is there. On a phone a note
    still opens in the map's place.
  - **Others' selections show on the map** (`src/map.ts`, `PUT /api/vaults/:v/map/selection`,
    the `map.selected` event): what someone else has selected or is dragging is outlined in
    their colour with their name, as boards showed. It's kept in memory only, said again every
    half minute while it holds, and forgotten 75 seconds after a browser goes quiet.
  - **The map can be arranged on the iPhone:** a swipe still moves the map and two fingers
    zoom it; **press and hold** a note or a box to pick it up, then drag it into a box, out to
    the tray, or to a new place. The map slides along when it's held near an edge, and the
    label sits above the finger. **Arrange** is in the phone's controls. Linking by the ○,
    ⇧-click and Tidy stay on a laptop.
  - **The explorer is in the folders view** (`standalone/`): **Folders | Relationships** above
    the file panel's tree shows notes under what they're part of, with the same lenses. Dragging
    a note onto another, and **New note under**, write `part-of` to the file. The kinds are
    the folder's own `Relationships.md`, if it has one, and the core ones.
  - **The design's last check** is a test: the Testbed's 200-odd notes (`scripts/testbed.ts`)
    are imported, converted to hubs and exported, and the export has the folders it started
    with, each holding the notes it held. It passes. David's own Testbed collection on the Mac
    kit wasn't converted.
  - **Also:** a double-click on the map is counted by the map itself (the canvas holds the
    pointer, so the browser's own double-click didn't name the note in Chrome), and the map's
    controls follow the map's own width, not the window's.
- **2026-11-22** — **Boards know how notes relate** (release v0.0.91). Asked for by David.
  - **A note put on a board brings its arrows:** dragged from the file panel or added from the
    list, it's joined to the notes already there by the relationships and links it has with
    them, each way (`relate` in `web/components/Board.tsx`, `web/lib/boardRelations.ts`, from
    the note's `/links`). A relationship's kind is the arrow's label ("Part of"); a plain link
    or backlink has none; two notes that link to each other get one arrow with two heads.
    Nothing is drawn where an arrow already is. One Undo takes them off.
  - **An arrow drawn between two notes asks how they relate.** Choosing a kind writes it into
    the note the arrow starts from, as the same property **Add relationship** writes
    (`depends-on: "[[Extension]]"`), so it holds off the board and goes out as an AI-XF typed
    link; the arrow takes the kind as its label. **Just an arrow**, or Escape, writes nothing.
    The same question follows **Connect to…**.
  - In a list to choose from, a long hint now gives way before the name does.
- **2026-11-22** — **OKF and AI-XF fields on every type** (F44 step 1, release v0.0.90).
  - **Every ready-made type, and a new blank one, carries the knowledge fields** under OKF's own
    names: `description`, `status` (draft, stable, deprecated), `sources`, `stale_after` and
    `provenance` (`withKnowledge` in `src/types.ts`). A type with a `status` of its own keeps it.
  - **Settings → This collection → Knowledge fields** shows what each type already in the
    collection would gain, adds them, and takes them back off for 30 days (`src/knowledge.ts`,
    a `knowledge` restore point). Only the types change; notes aren't written to.
  - **`provenance` is two menus** in the properties panel (confidence, kind of source) that
    write the one small map.
  - **A bundle writes them as OKF does** (`src/aixf.ts`): a bare `stale_after` date becomes an
    instant; `sources` written as an address, a Markdown link or a `[[note]]` become
    `{resource, title}` (a note without an address becomes a `derived-from` typed link); fields
    left empty aren't written; and every note says who last saved it and when (`generated`).
    The reference validator passes with no warnings.
  - The plan and progress list for the rest (kinds on links in the text, the assistant, a
    check of the whole collection) is `docs/design/F44.md`.
- **2026-11-21** — **Groups, arrow styles, and tags and properties on cards** (F43 step 4, release v0.0.89).
  - **Arrow style** (the toolbar with arrows selected, or ⌘K → **Arrow style…**): a solid,
    dashed or dotted line; curved, straight or right-angled; one way, both ways or no
    arrowheads. Kept in the board's file as `line` and `path` on the arrow (ours; other editors
    keep them and draw a plain arrow) and JSON Canvas's own `fromEnd` and `toEnd`. Arrowheads
    now take the arrow's colour; they were always grey.
  - **Groups:** a group's label takes its colour and names it on a double-click (or **Name the
    group…**; a selected group without a name shows where). **Tidy up** with a group selected
    lays its cards out inside it, as **Arrange the group** does; **Fit the group to its cards**
    resizes the frame without moving anything (`fitGroup` in `web/lib/boardLayout.ts`). All
    three are in ⌘K.
  - **A note card shows its note's type, tags and first four properties** in a line under the
    text (`web/lib/boardDetails.ts`), and no longer draws the properties as a table in the
    card's text. A toolbar button turns the line off and on, kept on the device.
- **2026-11-21** — **Search no longer waits a minute on a slow embedding provider** (PR #26, no release of its own).
  - **What happened:** on 2026-11-21 the embedding model behind the gateway took requests and
    never answered. Every search with words in it waited the full 60 seconds for the meaning of
    the query before falling back to keywords, which is longer than an MCP client waits, so
    assistants saw "The operation timed out" on every search. Searches with only `tag:` or
    `path:` filters were unaffected.
  - **Now** (`src/embed.ts` `embedQuery`, `src/search.ts`): a search gives the provider four
    seconds, then answers with keywords alone, and leaves the provider alone for a minute so
    later searches don't each wait. Embedding of notes in the background keeps its 60 seconds.
    The Voyage and Ollama calls had no time limit at all; they now have the same ones.

- **2026-11-21** — **A note beside the board** (F43 step 3, release v0.0.88).
  - **A card's title opens its note to the right of the board**, which stays in view
    (`web/components/Beside.tsx`, `web/lib/besideUrl.ts`; `?open=<note>` in the board's address,
    so Back and a shared link work). The bar between them drags, or takes the arrow keys; the
    width is kept on the device. **Close** keeps the board, **Open in full** leaves it for the
    note. A link in that note opens beside the board too; another board opens in its place. The
    side panel waits while a note is there. On a phone a note still opens in the board's place.
  - **What's typed there shows on the card**, which is outlined while its note is open. That
    card isn't written on meanwhile (one live session per note); the board slides, at the same
    zoom, if the pane would cover it.
  - **Two notes on screen:** ⌘K, the / menu and the shortcuts act on the one last clicked or
    typed in (`noteOwner` in `web/components/NoteView.tsx`).
  - The pane is taken from the unmerged map branch (PR #25), where it opened a note beside the
    map.
- **2026-11-21** — **Arrow dots are easier to take hold of** (release v0.0.87). David couldn't draw an arrow down from one card to the one below. The dots (and the
  resize corners) sat inside the card's frame, which cut them in half; they're now beside it,
  whole, a little bigger, with a wider area that takes the pointer (`Shell` in
  `web/components/Board.tsx`, `web/styles/board.css`). A browser test draws an arrow from the
  bottom of one card to the top of the one below. Not reproduced in Chrome before the change,
  so whether this was the whole cause in the Mac and iPhone apps is for David to confirm.
- **2026-11-21** — **Boards, the fluid feel** (F43 step 2, release v0.0.86): arranging and
  writing on a board without leaving it.
  - **Double-click the empty board** for a card there, ready to type on. Leaving a card you've
    written on makes it tall enough for what you wrote (up to a limit; drag a corner for more).
  - **Write a note on its card.** Double-click a note card (or select it and press Enter, or the
    pencil in the toolbar, which is the way by touch): the note's own editor opens on the card,
    with links, live preview and other people's typing, through the same live session as the
    note's page (`CardEditor` in `web/components/Board.tsx`; `sessionOf` in `NoteView.tsx`). It
    works with the board zoomed out. Click the board, or another card, to finish. A card showing
    one section of a note still opens the note.
  - **Drag a note from the file panel** onto the board and it becomes a card where you let go
    (`web/lib/useTreeDrag.tsx` tells the board; the note isn't moved).
  - **Paste** with the board selected: a picture becomes a picture card, a web address a link
    card, anything else a text card, where the pointer is.
  - **Fold a card to its title** with the arrow on its title bar or ⌘K → *Fold or unfold the
    cards*; kept in the `.canvas` as `folded`, which other editors ignore. **Fit to its text**
    sizes a card to what's in it. **Make it a note…** turns a text card into a note on the same
    card.
  - **Smart guides:** a card being dragged lines up with the edges and middles of the others,
    with a dashed line showing what it lined up with (`alignTo` in `web/lib/boardLayout.ts`).
    **Snap to the grid** (the toolbar's grid button, remembered on the device) is the other way.
  - In the file panel, **New board** has its own icon and **Graph** is an icon, so the row fits.
  - Delete and Backspace while typing on a card no longer count as "remove the card".
- **2026-11-21** — **Boards are back** (F43 step 1, release v0.0.85; 0.0.84 is PR #25's). David
  chose freeform boards over the map as the place to arrange and think, with Heptabase as the
  guide ([design/F43.md](design/F43.md) is the plan and the progress list).
  - **New board** is in ⌘K again, and beside **New** in the file panel (`web/App.tsx`,
    `web/lib/commands.ts`, `web/components/Sidebar.tsx`).
  - **A Boards lens** in the explorer lists every board; boards no longer sit among Loose notes
    (`src/explorer.ts`).
  - The map still works; it goes in F43 step 6, once boxes can be turned back into boards.
  - One board test waits for the arrows before reading them (it failed now and then).
- **2026-11-15** — **Dialogs keep the cursor, and steadier tests** (release v0.0.83).
  - **A dialog that asks for words always has the cursor in its box** (`web/ui/overlays.tsx`,
    `web/ui/Modal.tsx`). It selected the text without focusing it, which Safari (so the Mac and
    iPhone apps) doesn't treat as focus, and if whatever opened the dialog took focus back, the
    dialog's frame got it, so typing went nowhere.
  - **The relationship builder moves on to Add** once the choice is drawn
    (`web/components/RelationshipBuilder.tsx`): it could try while Add was still disabled.
  - **Tests that failed now and then** waited for the editor but not for what the parser draws
    after it (checkboxes, tables, properties, spelling marks, a note opened from Siri's link),
    or for a button that comes after a request (*Keep in a folder on this Mac…*, which failed
    every time on a fast Mac). Six browser tests now wait for the thing they use.

- **2026-11-15** — **Instructions, memory and skills for a collection's assistant**
  (release v0.0.82). Settings → This collection → **AI assistant** gives the in-app assistants
  four things, each off until an owner switches it on, all kept as notes in the collection
  (`src/assistantSetup.ts`, `web/components/AssistantSetup.tsx`, `vaults.assistant`):
  - **Instructions:** a note read at the start of every conversation there, and followed.
  - **Memory:** a note the assistant adds dated lines to (`remember`) and reads each time.
  - **Skills:** a folder where each note is a named job; `use_skill` loads one.
  - **Read whole folders:** `read_folder` returns every note in a folder or the collection, in
    number order, about 240,000 characters a call, and says where to carry on.
  - **Kept safe:** every other note is still data. The assistant's own changes to its
    instructions, memory note or a skill always ask, and `remember` asks once the conversation
    has read from the web, a connection or another collection. Apple Intelligence has none of it.
  - Tests: 7 end-to-end, 1 browser.

- **2026-11-14** — **The Mac app's Help menu opens the help** (release v0.0.81; the Mac app needs a
  new build). It said "Help isn't available for DO Notes", the Mac's own words for an app with no
  help book. **Help → DO Notes Help** (⌘?), **Keyboard Shortcuts** and **The Mac App** (or
  **Folders on This Mac**, in folders) now open the page's own help (`ios/Mac/
  CommonplaceMacApp.swift`, `WebPage.help`; the page listens for `cp-help` in `web/lib/help.ts`).
  Before sign-in there's no help on the page, so the commands do nothing there. Tests: 2 browser.

- **2026-11-14** — **Folders on the device, kept up to date** (release v0.0.80; the apps need a new
  build). The Mac and iPhone apps open a folder of Markdown notes directly, on the device or in
  iCloud Drive, with no server, and a file another app adds, changes, moves or removes shows
  within a couple of seconds.
  - **The apps carry the standalone client** and are its file system (`ios/Local/
    LocalFolders.swift`, `standalone/nativeFolders.ts`): the system's folder picker, bookmarks to
    open a folder again, coordinated reads and writes (iCloud Drive), and a watcher that tells the
    page when a folder changed. Only the bundled page is answered, and only inside a picked folder.
  - **`vault.refresh`** (`standalone/vault.ts`) takes in notes added, removed, moved or changed;
    an open editor takes the difference and keeps its cursor; changes on both sides merge line by
    line, and a clash keeps the text here and saves the file's beside it. The standalone file in
    Chrome and Edge does the same when its window comes back to the front.
  - **Ways in and back:** *Folders on this iPhone/Mac* in the collection list and on the sign-in
    screen, File → Open Folders on This Mac (⇧⌘O) and Open Your Library (⇧⌘L), *Back to your
    library* on the folders page. The app starts where it was last, with the same folders open.
  - **Fixed on the way:** in the standalone client on a phone, a note's first lines sat under the
    header (the header's height was never measured there).
  - Tests: 2 standalone browser (26), and `bun scripts/ios-folders.ts` on the simulator. The Mac
    app builds; its folder picker and bookmarks haven't been tried by a test.

- **2026-11-14** — **Longview's address is a setting** (`LONGVIEW_MCP_URL`, `src/settings.ts`,
  `src/presets.ts`): the Longview connection no longer has one server's address written into it.
  Set, it's filled in when someone connects Longview; unset, they type it. Connections already
  made keep the address they were made with.

- **2026-11-14** — **The phone review, the rest** (release v0.0.79; the iPhone app needs a new build
  for the keyboard and text size). Checked in the simulator without an on-screen keyboard; the
  keyboard itself is still to be tried on a real iPhone.
  - **The iPhone app keeps the page above the keyboard itself** (`ios/App/WebViewController.swift`):
    the web view ends where the keyboard begins and moves with it, so the page is simply shorter
    while you type, and the web client no longer works the keyboard's height out from the visual
    viewport there (`web/main.tsx`). `commonplace://keyboard/web` (or `/native`) switches it off
    or on at the next start, without a new build.
  - **The system's text size** (Settings → Display & Brightness → Text Size) makes the app's text
    bigger, up to a fifth, with the page laid out again to fit.
  - **The note's header slides away as a transform.** It lies over the top of the note, whose
    text starts below it by padding, so tucking it away lays nothing out again.
  - **Block previews follow typing.** Typing in a line of prose moves the properties, tables,
    diagrams and cards along with the text instead of walking the whole note at every key.
  - **The file tree isn't drawn behind a closed drawer** on a phone, and rows off screen cost no
    layout.
  - **Back**, at the bottom left, when there's a page of the app to go back to; **pull down** on
    a list page (home, a type, Tasks, Journal, Review, Changes) to fetch it again; **swipe a
    task** on the Tasks page to tick it.
  - **In the properties and in code the keyboard doesn't capitalise or correct:** the text box
    itself says so while the cursor is there (iOS goes by the box, when the keyboard comes up).
  - `bun scripts/ios-keyboard.ts` runs `ios/Tests/UI/KeyboardTests.swift` on the simulator.

- **2026-11-14** — **The phone review: typing, speed and reach on the iPhone** (release v0.0.78).
  Found by reviewing the app as it runs on a phone; none of it has been tried on a real iPhone yet.
  - **Typing:**
    - **Zooming no longer squeezes the app.** The app is sized to the visual viewport, which
      shrinks when the page is zoomed, so a pinch (or iOS zooming for a small text box) folded the
      whole app into the top of the screen. It now goes by the viewport times its scale
      (`web/main.tsx`), every box is 16px on a touch screen so iOS doesn't zoom for one, and a
      double tap no longer zooms (`web/styles/touch.css`).
    - **Smart punctuation is put back where a machine reads the text.** The iPhone keyboard's em
      dash for `--` and curly quotes stay in prose, and are straightened in the properties, on a
      line of hyphens (`---`), in code, web addresses and `[[links]]`
      (`web/lib/plainPunctuation.ts`). Property names and lists aren't capitalised or corrected.
    - **The bar above the keyboard** gains **Indent** and **Outdent** (there's no Tab key) and
      **Hide keyboard**, fixed at its right end while the keyboard is up. **[[ ]]** and **#** open
      their pickers, as typing them does.
    - **The first tap works on a slow connection.** A note could be typed in only once its details
      had arrived; the collection's role already says whether you may.
    - **A tap on a link in the line you're writing puts the cursor there** instead of opening it.
    - **Less work at each keystroke.** The note's text reaches the rest of the app when typing
      pauses; block previews are redrawn only when the cursor goes into or out of one; the header
      tucking away no longer renders the whole app; your own saves no longer refetch every list
      between sentences, and a list that comes back unchanged redraws nothing.
  - **Reach:**
    - **New** sits above **Find** at the bottom right: New note, Today's note, Journal, Review,
      Tasks.
    - **Back closes an open drawer** (the swipe from the left edge, in the app), and so does a
      swipe the way it came in.
    - **Sheets pull down to close**, and are as tall as the keyboard leaves, so their heading
      stays on screen.
    - **Review's answers stay at the bottom of the screen**; pages end clear of the find button.
    - **Bigger targets:** task boxes, the file tree's + and ⋯, toasts, chips and plain buttons.
    - **A phone on its side keeps the phone layout**, clear of the notch.
  - The side panel behind a closed drawer isn't drawn, so it fetches nothing; the collections are
    asked for alongside the session at start-up.

- **2026-11-14** — **A faster client in production** (`src/assets.ts`, `src/server.ts`, `web/sw.js`):
  - **Built once at start-up:** in production the server builds the client itself (`Bun.build`,
    split and minified, in a short-lived process of its own, into a temporary folder that is read
    once and removed, so it works with the image's read-only app folder and the bundler's memory
    isn't kept: the server runs in about 200 MB where it took about 450). The
    emoji table and the map's layout engine are split out and download only when used, so the
    first script is about 2.1 MB rather than 3.9 MB in one piece. A failed build stops the server.
  - **Cached and compressed:** the files are served from `/assets/` with hashed names,
    `Cache-Control: immutable` for a year, an ETag (304 when it matches) and brotli or gzip chosen
    by the browser, compressed once at start-up (the first script is about 650 KB as brotli). The
    page stays `no-cache` with its security headers. Development is unchanged.
  - **API answers:** JSON over 1 KB is gzipped or brotli-compressed when the browser accepts it;
    the event stream, downloads and sockets are left alone.
  - **Service worker:** `/assets/` files come from its cache first and are fetched only on a
    miss; the lazily loaded ones are stored with the page so they work offline, and files a new
    page no longer uses are dropped when it installs and after each deploy. Nothing is rewritten
    if it hasn't changed.
  - **Tests:** `test/clientBundle.test.ts` starts a production server on its own port and database
    (`commonplace_build`).

- **2026-11-13** — **Review of saved articles, and the clipper in Safari on the iPhone** (release v0.0.77;
  `src/review.ts`, `web/components/ReviewPage.tsx`, `ios/project.yml` → `SafariClipperIOS`):
  - **Review** (file panel, or ⌘K → Review saved articles): Weblink notes with a saved article come
    back at 1, 3, 7, 14, 30, 60, 120 and 240 days as you press **Remembered**; **Again** brings one
    back tomorrow and **Stop** takes it out. Ten new articles join a day, newest first. A card
    shows the note's Summary and key points (or the page's description), and opens the note;
    **Quiz me** asks your assistant (the one chosen for saved articles) for three questions with
    answers, folded away. When each comes back is per person (`article_reviews`), like bookmarks:
    nothing is written into the notes, and viewers can review too.
  - **The clipper on the iPhone:** the iPhone app carries the same Safari extension as the Mac,
    with the app's capture token from its app group's keychain, so there's nothing to set. Safari
    on the iPhone has no right-click menu, so the extension sets one up only where there is one;
    the popup (Save page, Save selection) is the way in. Built and signed for a phone; the apps
    need rebuilding (both, from the same commit) to carry it.
  - **Shared with summaries:** `askAssistant` in `src/summaries.ts` is the one call to a
    person's assistant about an article, for summaries and quizzes.
  - **Tests:** unit tests for the intervals, cards and quiz replies; e2e for the day's new
    articles (ten, articles only), Remembered, Again, Stop, a card's summary, a quiz from the fake
    provider, and other people refused.

- **2026-11-13** — **Journey import and a journal reminder** (F24; release v0.0.76;
  `src/dayone.ts`, `src/reminders.ts`, `ios/Shared/Reminders.swift`):
  - **Import from Journey:** the journal's import takes Journey's ZIP export as well as Day One's,
    and tells them apart itself. Each entry goes to its day's daily note at the time it was
    written in its own time zone, its HTML as Markdown (no HTML kept), its tags as #tags and its
    photos stored under `attachments/Journey`, after its words. A second import adds nothing.
    The button on the journal page is now **Import a journal**.
  - **A reminder to write:** Settings → Account → Reminders → **Remind me to write in my
    journal**, at a time you choose (21:00 unless changed). It comes with the task reminders to
    the iPhone and Mac apps, which schedule it on the device for the next seven days; a day that
    already has an entry is left out. Tapping it opens a new entry (`/v/<home>/journal?write=1`);
    it offers Remind me in an hour, not Done. It works with task reminders off.
  - **The apps:** `Reminder` gains `kind` and `link`; a list from an older server still decodes.
    The apps need rebuilding for the journal reminder (both, from the same commit).
  - **Tests:** unit tests for Journey entries and zips; e2e for a Journey import (times, HTML,
    an older Markdown entry, a photo, a second import) and for the journal reminder (off, on, its
    time, a written day skipped, independent of task reminders); a Swift test that both kinds
    decode.

- **2026-11-13** — **Summaries of saved articles, and cards brought in from Recall**
  (release v0.0.75; `src/summaries.ts`, `src/recallImport.ts`, `web/lib/summaries.ts`,
  `web/lib/recallImport.ts`):
  - **Summaries:** choose an assistant in Settings → Account → **Saved articles**, and each article
    you save gets a `## Summary` above your Notes: a few sentences, the key points and tags, using
    the collection's own tags where they fit. Without one chosen, ⋯ → Add → **Summarise article**
    (or ⌘K) asks which assistant to use; running it again replaces the summary (history keeps the
    old one). Only the article goes to the provider, never your notes; it's your assistant, so
    its key, price and daily limit apply, and the call is in its usage. The reply is read as JSON
    and written as plain text, so a page can't make it add links. The reply's shape is asked for
    again after the article, since a model with a short context (a small local one) cuts the
    start: checked with Gemma 4 E4B through the Mac gateway (16 s for a 6,800-word post).
  - **Bring in cards from Recall** (⌘K, in a collection you can edit): through your Recall
    connection, every card (or those saved since a date) becomes a Weblink note in Weblinks/: its
    source, the day you saved it, Recall's tag paths as nested tags (`technology/ai/agents`), your
    notes and Recall's summaries (highlights kept) under `## Notes`, and the article or transcript
    under `## Article`, so it stays off published sites. Links to Recall's own cards become plain
    words, and pictures stay links. It's counted first ("Bring in 2,140 cards from Recall?"), runs
    on the server one card at a time, and skips cards already brought in and pages already saved,
    so running it again carries on, or picks up new cards.
  - **Tests:** unit tests for summaries (what's sent, reading replies, where the summary goes)
    and for cards as notes; e2e for automatic and on-request summaries (with the fake provider:
    tags reused and cleaned, notes never sent, a bad reply changing nothing, editors only) and for
    the import (counting, paging, a long card in two pages, a page already saved, a second run,
    no Recall connected).

- **2026-11-13** — **Whole articles in Weblink notes** (read-later, after Recall; release v0.0.74;
  `src/article.ts`, `src/weblinks.ts`, `clipper/clip.js`):
  - **A saved page keeps its article,** not just its link: under `## Article`, after your
    `## Notes`, as Markdown, with its headings, lists, tables, quotes and code, the source line
    (author, published date, the day it was saved, a link to the original) and its pictures stored
    in `attachments/weblinks/<title>/`. The note gains `author`, `published`, `words` and
    `reading time`, so it can be searched, linked and found by meaning like anything else.
  - **How:** Mozilla's Readability (Firefox's Reader View) finds the article, on a server-side DOM
    (linkedom), and Turndown writes it as Markdown. Nothing of the page's HTML is kept, and its
    `#hashtags`, `[[brackets]]`, `%%` and `==` stay plain text, so a saved page can't add tags,
    links or hidden text to the collection. A page that's mostly links (a home page, a news
    index) stays a plain Weblink.
  - **The clipper sends the page as you see it** (signed in, after its scripts ran, lazy pictures
    loaded), so members' and paywalled pages you can read are kept too. Links shared from the
    iPhone or saved with ⌘K → Save a web link are fetched by the server, public pages only.
  - **A link saved before gets its article** the next time it's clipped, once.
  - **Pictures:** up to 40 per article, four at a time, within 20 seconds and 40 MB, through the
    same guarded fetch as weblinks; any that don't arrive stay a link to the picture.
  - **Published sites and shared links leave a saved article out** (someone else's words), as
    they do the journal. A `## Article` heading you write yourself still shows.
  - **Tests:** 10 unit tests (`test/article.test.ts`) and 2 e2e (a server-fetched article with its
    pictures; the clipper's copy of a page the server can't reach, and filling in an older
    Weblink). Checked against real pages: a 6,800-word blog post, Wikipedia and martinfowler.com
    kept whole in about a second each; the BBC's technology index stayed a plain link.

- **2026-11-10** — **Interface fixes** (review items 11–17):
  - **The connection dot says when it isn't live:** "Offline", or "Connecting" if that lasts.
  - **On the iPhone a note's properties start folded** to one line ("4 properties · Show"); Show
    keeps them open until the note is closed.
  - **The title isn't shown twice.** A first heading that is just the note's name is hidden under
    the title in Live Preview and reading view; Source shows it, and it reappears once it no longer
    matches the name.
  - **The iPhone's format bar puts Undo, Redo and Heading first,** and its right edge fades while
    there are more buttons to scroll to.
  - **The view buttons say Edit, Source, Split and Read** instead of four look-alike icons.
  - **The side panel's graph shows relationship names only for the note under the pointer,** so
    they no longer sit on the notes' names.
  - **The README's picture and the help's pictures are retaken** (the window title says DO Notes).
  - **The cursor at the end of a heading sits by its text,** not after the fold chevron.

- **2026-11-10** — **Editor tidy-ups** (review items 22 and 25):
  - **Keyboard users are told how to leave a note.** Tab indents, so reaching the note by keyboard
    shows "Tab indents · Esc, then Tab, leaves the note", and after Escape, "Tab now leaves the
    note"; screen readers hear the same as the text box's description. The shortcuts page lists it.
  - **Typing no longer re-renders the whole app.** The note's outline goes to the side panel only
    when its headings change, not at every keystroke.

- **2026-11-10** — **Collaboration fixes** (review items 23, 24 and 26):
  - **A table cell someone else changes while you type in it keeps both.** Leaving the cell used
    to write your text over theirs. Now the cell is outlined as soon as they change it, and leaving
    it keeps theirs, then yours (`theirs / yours`), with a toast; a cell only you changed is written
    as before (`settleCell`, `web/lib/tableModel.ts`).
  - **Typewriter scrolling follows only your own typing and moves.** A collaborator's edits arrive
    through the sync and no longer recentre your view.
  - **One live connection per open note.** The note's socket and its copy on the device were made
    inside a `useMemo`, which React may run again or throw away, leaving a connection open. They now
    come from `web/lib/liveSession.ts`, which hands the same session back for the same note and
    closes any made for a render that never reached the screen.

- **2026-11-10** — **Tests run on every pull request** (review items 18, 19 and the standalone hang):
  - **CI** (`.github/workflows/test.yml`): typecheck, `bun test`, `test:ui` and `test:standalone` on
    Linux with the same pgvector database as `docker-compose.yml`.
  - **The browser suites press the platform's shortcut key** (`test/ui/keys.ts`: ⌘ on a Mac,
    Ctrl elsewhere), and `test/ui/chrome.ts` finds Chrome on Linux.
  - **⌘K could highlight a row that wasn't there.** "Date" and "Today's date" shared the id
    `insert.date`, which the palette uses as its row key, so stale rows stayed in the list and the
    highlight could land on one: the standalone template test hung on it now and then. "Today's
    date" is `insert.today`, and a test fails on any repeated command id.
  - **Fold arrows appear once the note is read.** On a slow device the headings' › could be
    missing until the cursor moved: they were drawn before the parser finished and not again when
    it did.
  - **A resting mouse no longer takes the highlight** in ⌘K, the quick switcher and other lists:
    it follows the pointer only when the pointer moves.

- **2026-11-09** — **Editor review fixes** (found by driving the editor in a browser; each has a
  test in `test/editing.test.ts` or `test/ui/editor.ui.ts`):
  - **A to-do inside a quote or callout ticks in the note.** Its box used to tick on screen while
    the text stayed `[ ]`: the click looked for the list mark at the line's start, which `>`
    defeats. The box is now found in the text (`taskMarkerAt`, `web/lib/editing.ts`), and a box
    never flips on its own, so a viewer's click no longer shows a tick the note doesn't have.
  - **A link in Live Preview opens only web, email and phone addresses.** `[x](javascript:…)`
    reached `window.open`; reading view already dropped it and the page's policy stops it running,
    but the editor shouldn't ask. Other schemes stay as words (`openableHref`).
  - **A range pasted from a spreadsheet becomes a table again.** Excel and Word put a picture of
    what was copied beside its text, and the picture won: the note got `![[… .png]]`. When a paste
    has both text and real HTML, the text is what's meant (`pasteMeansText`); a screenshot, a
    picture from a web page and a file from a folder are still pictures.
  - **The phone's format bar toggles.** Bold and Italic wrapped again on a second tap
    (`****bold****`); they now use the same toggle as ⌘B. Task, List and Heading swap the line's
    markup instead of adding to it (`- [ ] - item`), and the same button again takes it off.
  - **`#include` in a code block isn't a tag.** Tags are marked in prose only.
  - **The `@` list asks for the collection's people once,** not at every letter (kept for half a
    minute), and knows who's signed in from the app rather than a value kept for the page's life.
  - **A picture still uploading when its note is left isn't lost without a word:** a toast says
    it was saved and offers its link to copy.
  - **A note isn't editable until its details say what you may do.** With a copy on the device
    the text arrived first, so a viewer could type words the server would never take. The
    editor's methods that change text (insert, wrap, replace, block markup, pictures) also refuse
    on a read-only note themselves, rather than relying on the command list.
  - **The connection dot has a name** for screen readers, not only a colour and a tooltip.
- **2026-11-07** — **Properties fit a narrow note column:** in a small window with both panels
  open, or on the smallest iPhones, the properties box cut names and dates off mid-word
  ("attende", "30/11/202"). When the box is narrow (a container query, `web/styles/editor.css`),
  each name now has its own line with its × and the value takes the full width below; at any
  width a long name ends in "…", with the whole name as its tooltip and in full when editing.
  `bun run screens` has a shot of it (`10e-narrow-properties`, laptop and phone).
- **2026-11-07** — **`./` and `../` pictures everywhere a note is shown:** Live Preview already
  sent the note's path with picture links; now the reading view (also before the note's details
  arrive), board cards (a text card from the board's folder, a note card from that note's),
  journal entries (from their day's note), the assistant's replies (from the open note), `cover:`
  pictures and the standalone file's preview do too. Until the path is known, a relative picture
  or file link waits as plain words (`noteFileUrl`, `web/lib/render.ts`) rather than asking for a
  file that 404s.
- **2026-11-07** — **The standalone file shows pictures again:** since picture links carry the
  note's path (`&from=` on the file route), the standalone file read that as part of the picture's
  name, found nothing and left every picture blank (and `bun run test:standalone` failed 23 of 24,
  the rest following the first). It now reads the link's query properly and resolves the picture
  with the same `resolveFile` as the server, so `./` and `../` pictures work there too.
- **2026-11-07** — **The phone's note header stays put when a note reopens:** a note reopening
  at its last place (or its lines settling) scrolled the note far enough to tuck the header away,
  so on a phone the Files button was off the top of the screen. Only the person's own scrolling
  (a swipe, the wheel, the keys, typing) now tucks it away; the app's scrolling never does. This
  is what stopped `bun run screens` on the phone after `10b-typed-note`; the script also takes
  out the `/` it types for the slash-menu shot, which had been piling up at the end of the note.
- **2026-11-07** — **Publish to Medium:** **⋯** → **Share & export** → **Publish to Medium…** (also
  in ⌘K). Medium's API is closed to new writers, so this goes through its "Import a story": a
  dialog (`web/components/MediumDialog.tsx`) first lists what Medium would lose from the note
  (tables, headings below two levels, Mermaid and Dataview blocks, embedded notes and files,
  callouts, pictures that aren't JPG/PNG/GIF, over 25 MB or narrower than 1192 px, read from their
  headers; `src/medium.ts`, `GET /api/vaults/:v/notes/:id/medium`), then shares the note by link
  in a Medium form (the share route with `medium: true`: the note's top two heading levels as h2
  and h3, deeper ones bold, no "Shared from" line), copies the page's link and opens Medium's
  import page. The story's address is saved as the `medium_url` property, and the dialog says
  when a note is already on Medium. Every shared page (F38) now uses the `title` and `subtitle`
  properties, shows `cover_image` (or `cover`) first, gives pictures and files absolute addresses,
  and carries a canonical link and Open Graph details (`og:title`, `og:description`, `og:image`,
  `article:published_time` from the `date` or `created` property, else when the note was made).
- **2026-11-07** — **The note's ⋯ menu in groups:** the flat list of 30-odd items is now the
  things you do most (Bookmark, Comment…, Follow, Version history), then four groups that open as
  submenus (**Add**, **Share & export**, **Organise**, **Floe**), then Move to Trash, with lines
  between. A group shows only what applies to the note; an empty one goes and a group of one shows
  its item directly. The shared `Menu` (`web/ui/Menu.tsx`) gained separators and one level of
  submenus: on a laptop a flyout beside its row (hover after a moment, with a forgiving diagonal
  path; click, Enter or → opens it, ← or Escape goes back; it flips side and stays in the window),
  on a phone the sheet's list replaced by the group with **‹ Back**. The order lives in
  `NOTE_MENU` (`web/lib/commands.ts`), shaped by `shapeMenu`.
- **2026-11-07** — **Share a note by link over MCP:** a new tool, `share_note`, does what Share does in
  the app (F38): a read-only snapshot page of one note and the pictures it shows, at an unguessable
  link, returned in full. Sharing again updates the page at the same link; `stop: true` takes it down.
  Agents over MCP only, never the in-app assistant. Snapwell uses it to share captures.
- **2026-11-07** — **Relative picture and file links show in the app:** a link starting with `./`
  or `../` (`![](./diagrams/01.png)`, `![](../attachments/x.png)` in a note inside a folder) showed
  nothing in the editor or reading view, although published sites found the file. The file route
  (`GET /api/vaults/:v/files`) now takes the linking note's path (`from`) and picks the file with
  the same `resolveFile` that Publish uses: relative to the note's folder (never above the top),
  the exact path, then the shortest path ending with it. Live Preview, reading view, note embeds
  and link previews send it; candidates are only the collection's own attachments.
- **2026-11-07** — **Pictures for agents, and imports that find pictures by name:** a new MCP
  tool, `add_attachment`, stores a picture or file sent as base64, through the same code as a
  pasted picture (25 MB, the same file types, photos shrunk, write access needed), and returns
  its path and the Markdown to embed it, so an agent can publish a note with diagrams in one go:
  pictures first, then the note. Importing Markdown now points a link to a picture that isn't
  where it says at the one uploaded file with that name (`src/importLinks.ts`); links that
  already resolve are untouched, a name shared by several files is reported, and the report says
  how many links were matched.
  Also closed a gap: an editor's upload could create or replace the collection's site settings
  (`publish.json`) or AI-XF manifest; uploads now refuse both, which only an owner sets in Settings.
- **2026-11-05** — **Apple Intelligence as an assistant:** in the iPhone and Mac apps, an
  assistant can use the model built into the device (Foundation Models): free, no key, and notes
  go to no AI company. Read-only: the server searches for the question and gives the open note and
  the best few notes to the model on the device, which answers with links, streaming. Settings →
  AI assistants → Apple; Test runs on the device. In a browser it says to open the app. Tested
  first with `fm` on macOS 27 (see the article draft): the on-device window can't hold the tools.
- **2026-11-05** — **The assistant above the keyboard on the iPhone:** the side panel and the files
  drawer are now as tall as the part of the screen the keyboard leaves, as the rest of the app
  is, so the assistant's message box is no longer hidden under the keyboard.
- **2026-11-04** — **The first line is easier to tap on the iPhone:** the space above a note's
  first line is now part of the text rather than the scroller, so a tap there puts the cursor on
  the first line (the iPhone leaves taps to Safari, which places no cursor outside the text).
- **2026-11-04** — **The Mac app to give away, without TestFlight:** `ios/mac-release.sh` signs
  it with the team's Developer ID, has Apple notarise it through the Xcode sign-in, and zips it;
  anyone can open it without a Gatekeeper warning. It builds outside `~/Documents`, whose iCloud
  file attributes break the signature. No automatic updates yet.
- **2026-11-02** — **Writing Tools and Grammarly on the iPhone and Mac:** the apps' web views
  turn on Apple's Writing Tools in full (`writingToolsBehavior = .complete`, iOS 18 and macOS 15),
  so Proofread and Rewrite change a note in place; the iPhone help says how to use the Grammarly
  Keyboard in the app (its Safari extension doesn't run in apps, and its SDK closed in 2024), and
  to use Source mode if a fix lands beside hidden Markdown.
- **2026-11-02** — **Boards to boxes; the map replaces boards** (F42 step 7, so F42 is done):
  Settings → This collection → **Turn boards into boxes…** (owners) previews, then makes each
  board a box: note cards become part of it, board cards boxes inside it, groups boxes, text,
  link and picture cards new notes (a Weblink for a link), labelled arrows relationships of their
  kind (new kinds added), others *Relates to*, and the cards' places the box's order and its
  Arrange-off positions; boards go to Trash and **Put the boards back** undoes it for 30 days. The
  zip export of a collection placed by relationships writes each top-level box as a `.canvas`
  (marked, so importing it back doesn't make the box twice); importing a `.canvas` there makes a
  box. **New board** has gone from ⌘K (existing boards still open), the side panel has an **In**
  list of a note's places, and the Boards help page is now *Boards and the map*
  (`src/boardBoxes.ts`).
- **2026-11-02** — **The map takes over from boards** (F42 step 6): **Open as map** shows one box
  and what's in it (`?box=`); moves on the map reach everyone with it open (the `map.changed`
  event), and moves made offline wait on the device and go when it's back; **Relationships
  here** lists every place and line as a sentence; ⌘K → **Relate to…** and **Tidy from here**
  (the notes joined to one, laid out to its right); a small map in the corner on a laptop.
- **2026-11-02** — **The folder view retires** (F42 step 5): a collection whose folders became hub
  notes shows only Relationships in the file panel (no Folders switch, no New folder); the others
  keep the switch until they're converted, and **Put the folders back** brings it back.
  Templates have a lens of their own.
- **2026-11-02** — **Exports, import and websites from part-of** (F42 step 4): in a collection
  placed by relationships, **Download collection (.zip)** rebuilds folders from each note's first
  part-of chain (a hub becomes `Kitchen/Kitchen.md`), an import turns the folders it brings into
  hub notes, so a round trip comes back the same, and a published site's page list nests pages
  under the page they're part of (`src/partOfTree.ts`). Collections that mirror real files, and
  AI-XF bundles, keep their paths.
- **2026-11-02** — **The map** (F42 step 3): ⌘K → **The map**, or the map button beside
  Relationships. The explorer's tree as areas: a note holding notes is a box round them, a note
  in two places is drawn in its first with **+1** and a line to the other, and other
  relationships are lines told apart by pattern and end mark (curved, straight or right angles;
  each kind on or off). **Arrange** on (boxes lay out what they hold, the rest slide aside as you
  drag) or off (things stay where they're dropped); **⇶ Tidy** lays it out as Floe does (ELK).
  Drag into a box to put a note there (part-of), ⌥ to add a place, the tray to take it out, hold
  over a note to open it as a box; ⇧-click and **Group**; drag from ○ to relate two notes. Order
  and positions are kept per collection (`map_layout`), not in the notes. Explorer and map select
  together; on a phone the map is pan and pinch. Help: *The map*.
- **2026-11-02** — **Folders to hub notes** (F42 step 2): Settings → This collection → **Use
  relationships instead of folders…** (owners) shows every hub, move and rename first, then turns
  each folder into a hub note (the folder's own `X/X.md` or `index.md` when it has one), gives
  every note in it `part-of`, nests folders as hubs, and moves notes to the top level with unique
  names (*Overview (Kitchen)*), fixing links. Types, daily notes, the Inbox, Templates,
  attachments and board folders stay; GitHub and Mac folder collections keep their files where
  they are. A restore point undoes it for 30 days (**Put the folders back**), keeping edits made
  since. The file panel then opens in Relationships, and **+** in the explorer makes a note under
  another (`src/hubs.ts`, `web/components/FolderHubs.tsx`).
- **2026-11-02** — **The explorer** (F42 step 1): the file panel's tree can show notes by their
  **relationships** instead of folders (a Folders / Relationships switch, remembered per
  collection). The note that names another sits under it, grouped by kind with Parts first;
  `has-part` nests the other way, symmetric kinds don't nest, and any property that links a note
  places it; a note under two things shows in both (*also under …*), rings stop at ↺. Lenses for
  daily notes, the Inbox and loose notes. Drag a note onto another to put it under it (writes
  `part-of`), ⌥ to add a place, onto the empty space to take it out, all with Undo; ⌘K →
  **Place under…** does it from the keyboard. `Relationships.md` can have a Nests column. Help:
  *Placing notes*.
- **2026-11-02** — **Landscapes from Floe, kept up to date** (F41): with Floe connected, ⌘K →
  **Bring in a landscape from Floe…** puts a landscape in a folder (`Architecture/<landscape>`),
  with the types it needs and an overview note holding its diagrams. **Update from Floe** (⋯)
  previews, then rewrites only Floe's part of each note (its keys, and the text between
  `<!-- floe -->` markers, drawn as a quiet *From Floe* label in Live Preview), matched by
  `floe-id`, so what you wrote stays; renames follow with their links, and objects removed in
  Floe are marked `status: removed`, never deleted. Changes to Floe's part are named before Floe's
  version replaces them. Opening the overview asks Floe once a session whether it has changed.
  `/` → **Floe diagram…** puts any diagram in a note, and **Update Floe diagrams** redraws them.
  Reads Floe's own notes export with the connection's read-only token; nothing in Floe changes.
  Design in `docs/design/F41.md`.
- **2026-11-02** — **Skein is now DO Notes** (David Oliver's initials; "Skein" was hard to say):
  the name in the apps, the clipper, Siri, messages and help. Code names, the `commonplace://`
  scheme and bundle ids don't change, so installed apps, tokens and links keep working. Still MIT licensed, and not a commercial product.
- **2026-11-02** — **Siri: Open a note and Ask Skein** (L8 step 5), on the iPhone and the Mac,
  beside Save to Skein: Siri asks which note (or the question) and opens Skein at the note by
  its title in any collection (`/api/find`), or with the question sent to the assistant. They
  open the app, so they use its sign-in and need no token.
- **2026-11-02** — **Send to Longview** (F30 step 4): with a Longview write token added under
  Settings → Connections → Longview (kept apart from the read token, used only for `save_url`), a
  Weblink note's ⋯ menu → **Send to Longview…** saves its address in Longview, with the reason
  typed; never the note. The assistant's connection stays read-only.
- **2026-11-02** — **Two-step sign-in** (F40): Settings → Account → Two-step sign-in adds a
  code app (TOTP, QR code or key, Apple Passwords and the rest) as a second step after the
  password, with ten single-use recovery codes, shown once; turning it on signs out other
  devices; passkeys skip the code. **Passkeys only** drops the password (needs a passkey here;
  the last one can't be removed; a password comes back with a passkey's confirmation).
  `reset-password` on the kit clears both. Also: the **Mac app has its icon** (the icon set had
  only the iPhone's sizes).
- **2026-11-01** — **Comments on notes** (L3): select words, ⋯ → **Comment…**; the words are
  marked, and the thread is in the side panel with Reply and Resolve (Undo). Anchored by Yjs
  relative positions, so it stays on its words while others type; kept beside the note, never
  in the Markdown; exported in `.comments/`, kept in backups and restores; notifications for the
  writer, the thread's starter and anyone @named. Design in `docs/design/L3.md`.

- **2026-11-01** — **Notifications and activity** (F39): a bell in the file panel with an unread
  count and a list (mentions, invitations, changes to notes you follow at most hourly, and
  comments), each opening its note, plus *Since you last looked here* for the open collection.
  Typing `@` lists the collection's people as well as assistants; **⋯ → Follow this note**. The
  iPhone and Mac apps show new ones as alerts when they refresh. Design in `docs/design/F39.md`.

- **2026-11-01** — **Share one note by link** (F38): ⋯ → **Share by link…** makes a read-only,
  unlisted page of the note at `/s/<slug>/`, copied to the clipboard. It's a snapshot, as a
  published site is (no script, the note's pictures and files copied, links to other notes as
  plain words, hidden comments hidden); **Update the page** brings it up to date, **Stop
  sharing** takes it away at once, with Undo (`src/shareLink.ts`).

- **2026-11-01** — **The words inside files, and voice notes.** Search finds words inside PDFs
  (read on the server with `unpdf` when added, and in the background for older ones), photos
  shared or saved from the iPhone and Mac apps (read on the device by Apple's text recognition),
  and voice notes, and shows the note that uses the file (*In Receipt.png: …*); the words are
  kept on the attachment, never written into notes. Quick capture's **Record** makes a voice
  note, transcribed on the device by Apple's speech recognition; it goes to the Inbox with the
  transcript quoted under it (`src/fileText.ts`, `ios/Shared/TextReader.swift`,
  `ios/Shared/VoiceNote.swift`).

- **2026-11-01** — **From your connections**, in the side panel (F33 step 4; F30 step 3): for the
  open note, what each connection the person put in the panel has on it, looked up by the note's
  title (never its text) when it opens or is renamed, and shown as links out. Off for each
  connection until turned on in its Review, which saves at once; Longview and Recall use their
  search tools, any other service a read tool with one text input. Kept ten minutes per note
  (`src/outsidePanel.ts`).

- **2026-11-01** — **Landscapes from Floe, first part** (towards F41): the
  **Architecture** starter types (Landscape, Domain, Actor, System, App, Store, Component; their
  properties are the ones Floe's folder-of-notes export writes) and the set in Setup; an import
  now **adds the starter types its notes name** (`type: system`, any case) when the collection has
  none, and says which (`typesAdded`; `src/transfer.ts`); and `scripts/floe-diagrams.ts`, which
  fills each ```` ```mermaid ```` block starting `%% floe: <landscape> / <diagram>` with that Floe
  diagram (`--list` prints every diagram's line, `--dry-run` writes nothing).

- **2026-11-01** — **Floe** as a connection preset (F33): a read-only Floe token and its address,
  and the assistant lists your landscapes, opens one, and fetches a diagram as Mermaid C4
  (`floe_landscapes`, `floe_landscape`, `floe_diagram`). Floe's address can be preset with
  `FLOE_MCP_URL`.

- **2026-11-01** — **Connect any service** (F33 step 2): Settings → Connections → **Add a
  connection…** looks at an MCP address first and says what it found, or which rule it fails (a
  web page, a sign-in on its own page, tools that all change things); then a token, or no
  sign-in past a warning the person confirms. Its read tools start on, Review opens to choose,
  and **Try it** makes one harmless call. The laptop kit may reach services on the same computer
  (`CONNECTIONS_ALLOW_LOCAL`). A service with no sign-in gets no Authorization header at all.

- **2026-11-01** — **The Skein Clipper** (F37), for Safari and Chrome: a toolbar button and a
  right-click menu save the page (as a Weblink note), the selected words (as a quote linked to
  the page) or a picture to the Inbox, through `POST /api/capture`. In Safari it comes with the
  Mac app and uses its sign-in; in Chrome it's loaded from `clipper/` with a capture token. The
  capture route now accepts requests from other origins, since it signs in by token alone.

- **2026-11-01** — **Quick capture** (F36): a **Save to Skein** widget for the iPhone's home and
  lock screens opens a small form that saves to the Inbox (`commonplace://capture`); on the Mac,
  **⌃⌥Space** from any app and a **✎** menu-bar item open the same form in a floating window
  (each can be switched off in the Mac app's Settings). The form sends text as the share
  extension does (`ios/Shared/QuickCapture.swift`, `ios/Widget/`, `ios/Mac/CapturePanel.swift`).

- **2026-11-01** — **Reminders for dated tasks** (F35). The Skein apps on the iPhone and Mac
  remind you on the day about open tasks with a date (📅) in notes you wrote or last edited, or
  that name you (@Name or [[Name]]), at 09:00 or your own time (Settings → Account →
  Reminders), or the task's own `⏰ 14:30`. **Done** in the alert ticks the task; **Remind me
  in an hour** snoozes it; tapping opens the note. The apps schedule the alerts themselves
  (no push service), refreshed when opened and, on the iPhone, in the background
  (`src/reminders.ts`, `ios/Shared/Reminders.swift`; design in `docs/design/F35.md`).

- **2026-11-01** — **N12, the consolidation pass, is finished.** The last part, a real iPhone,
  passed every journey in the Skein app on David's iPhone 17 Pro Max: opening and the single
  sharing token; writing with the formatting bar and no Safari form bar; ticking a task; links and
  search; sharing a page, a photo and text, and Siri's "Save to Skein", all to the Inbox; offline
  open, edit and merge in Airplane mode; every Settings section in light and dark; VoiceOver
  through the library, a note, a task and the ⋯ menu; and a note edited in Safari. The earlier
  parts (automated accessibility, speed at 10,000 notes, a tested restore, the streamed backup)
  were done 2026-10-13.

- **2026-11-01** — One sharing token per device (L8): the iPhone app's token is named with a
  short code of its own (*iPhone app · 7Q4K*), and before the app makes a new one it revokes any
  others with its name, so tokens it forgot (after signing out, or an emptied keychain) no longer
  pile up in Settings → Connections. The Mac app's already carried the Mac's name.

- **2026-11-01** — **Commonplace is now Skein** (F34), with a new icon: a ball of thread with
  one strand looping out to a gold link, in shades of navy blue. The shown name changed everywhere people see it (the
  web app, the iPhone and Mac apps (the Mac app is now Skein.app), the share sheet, Siri's
  "Save to Skein", help, the tour, messages, the standalone file and the laptop kit); the code,
  bundle ids, addresses and paths keep `commonplace`. `scripts/make-icons.ts` makes every icon
  from `web/icon.svg`, including the iPhone's dark and tinted icons. The name was chosen after a
  gap analysis (`docs/GAP-ANALYSIS.md`) and a search of the alternatives (recorded in F34).

- **2026-11-01** — **Save to Commonplace** with Siri (L8), on the iPhone and the Mac: an App
  Intent (`ios/Intents/SaveToCommonplace.swift`) asks what to save and sends it to the home
  collection's Inbox with the app's capture token, as the share extension does. Its phrases
  (*save to*, *add to*, *note in Commonplace*) need no setup; it's also in Shortcuts, Spotlight
  and the Action button.

- **2026-11-01** — The connections manager, step 1 (F33): Longview and Recall as presets.
  - Each connection's tools are listed from the service and sorted **read**, **doesn't say**
    or **changes things** (`src/connections.ts`); a preset (`src/presets.ts`) says which of its
    tools read, and the rest go by their own annotations. Tools that change things are never
    offered; one that doesn't say is off, and asks before every use when turned on.
  - **Review** beside each connected service chooses its tools. If the service changes a tool the
    person chose, the connection is held, offering nothing, until they look; Review shows what
    it said before and now.
  - Settings → Connections → **Connected services** lists every connection; Longview and Recall
    are added from there. F30's two connections move across on first boot.
  - `tools/list` is followed through its pages.

- **2026-11-01** — No form bar above the keyboard in the iPhone app (L8). The bar iOS puts
  over the keyboard in a web view (up and down chevrons, a tick) is switched off in the app
  (`ios/App/FormBar.swift`), giving the note that row; the keyboard closes by swiping down over
  the text. Safari still shows it. iPhone build 5.

- **2026-11-01** — Longview and Recall as connections (F30 steps 1–2, and Recall).
  - Settings → Connections → **Longview**: its address and a read token, checked with one
    search; a token that could change Longview is refused. **Recall**: Connect Recall… signs in
    on Recall's own page (OAuth with PKCE, Commonplace registering itself), for read access
    only. Each sealed with `SECRETS_KEY`, never sent to the browser; Disconnect removes it (and
    revokes Recall's sign-in).
  - The in-app assistant gets `longview_search`, `longview_entity`, `longview_trend`,
    `longview_ask`, `recall_search` and `recall_read`: in-app only, never over Commonplace's MCP
    server. The web's rule: a search in the person's words runs, anything else asks; after
    one, every change asks (`src/outside.ts`, a small MCP client in `src/mcpClient.ts`).
  - Tests: fake Longview and Recall (`test/fakeMcp.ts`), the whole sign-in, refresh and revoke.
  - Fixed on the way: a server starting while another writes to the database tries its schema
    up to ten times instead of five (it gave up and didn't start), and the storage-guard test
    has the time its second server needs.

- **2026-11-01** — Passkeys: sign in with Face ID or Touch ID (F32).
  - **Settings → Account → Passkeys:** add one on this device, see each with when it was last
    used, remove one (Undo puts it back).
  - **Sign in with a passkey** on the sign-in page, or from the email box's suggestions.
    Passwords keep working.
  - WebAuthn with user verification (`src/passkeys.ts`, `@simplewebauthn/server` and
    `/browser`); only each passkey's public half is stored, per address. Tests sign in with a
    software authenticator (`test/fakeAuthenticator.ts`) and, in the browser, Chrome's virtual
    one.
  - The Mac app has Associated Domains for the cloud (`webcredentials:`, `applinks:`), so
    passkeys and saved passwords work in it, as they now do in the iPhone app.

- **2026-11-01** — Commonplace as a Mac app (L8).
  - A native Mac app (`ios/Mac/`, in the iPhone app's project): the web client in windows and
    tabs, the Mac's menus (Reload, zoom, Back and Forward; the web's own shortcuts reach the
    page), the Mac's file chooser and save panel, other sites in the browser.
  - **Settings** chooses the cloud (the default), this Mac's kit or another address, and
    turns on opening at login.
  - **Share → Commonplace** from Safari, Notes, Photos and the Finder saves to the Inbox, with
    the token the app makes at sign-in (*Mac app* in Settings → Connections).
  - The share extension's work and the token keeper moved to `ios/Shared/`, used by both apps.
  - Help: [The Mac app](help/mac-app.md).

- **2026-11-01** — F31, the relationship builder, is done: all four steps, checked by keyboard
  and with VoiceOver on the iPhone. Design in [design/F31.md](design/F31.md).

- **2026-11-01** — Every relationship in one place, and turned round (F31 step 4).
  - **Relationships** in the side panel lists a note's relationships both ways, each read from
    this note (*Loft · comes after · Roof*), each kind's two directions together; it takes the
    place of the per-property *As …* lists. The links route now returns the note's own relation
    properties too (`relationsFrom`, `src/typeIndex.ts`).
  - Each row's ⋯ (keyboard too): **Change…** (the builder, replacing it), **Swap** (turn it
    round), **Reverse** (the same relationship written into the other note under the other
    direction's name, `comes-after: [[Roof]]` in Loft), **Remove**. One Undo puts both notes
    back (`web/lib/relations.ts`); a row that has changed since it was drawn changes nothing.
  - A relationship kept under the other direction's name exports as that name, with the kind as
    its inverse in `vocab/rels.json`, and comes back on import as the same kind.
  - Fixed on the way: a ⋯ menu opened by keyboard on a laptop now puts focus on its first item
    (it was hidden while being placed); a write from outside the editor to an open note is saved
    at once instead of after the typing pause, so it reads back straight away; the builder
    fetches the note list if it opens before the app's has loaded.

- **2026-10-31** — The relationship builder (F31 step 3).
  - One sentence of three labelled boxes, **[Roof] [comes before] [Loft]**, each a
    type-to-filter list that works by keyboard alone (`web/ui/Combobox.tsx`, the ARIA combobox
    pattern); focus moves on as each is chosen, and the whole sentence is read out as it changes.
  - Either direction of a kind can be chosen, and **Swap** reads it from the other note; it's
    always written into the note it starts from. A new kind can be added from it, with its name
    the other way round. Add, then Undo from the message.
  - Opens from ⌘K, the note's ⋯ menu, `/`, **Add relationship…** under the properties, and a
    board arrow (the arrow's notes and label filled in). It replaces the two-step dialogs.

- **2026-10-31** — A collection's own kinds of relationship (F31 step 2).
  - A **Relationships** note at the top of a collection lists its own kinds as a table: name, the
    name the other way round (— when it reads the same both ways) and meaning
    (`src/relationships.ts`).
  - One list everywhere (`GET /api/vaults/:v/relationships`): the collection's own, then its
    types' relations, then AI-XF's core kinds. **Add relationship…** offers it, and the other
    note's side panel names a relationship the other way round (*comes after*).
  - AI-XF export writes the collection's kinds into `vocab/rels.json` with both names, used or
    not; import adds a bundle's kinds to the note (or makes it), never twice.

- **2026-10-31** — Board arrows by keyboard (F31 step 1).
  - **Reverse the arrow** turns a selected arrow round (ends and sides swap, heads stay), one Undo.
  - **Connect to…** draws an arrow from the selected card to one picked from a list: no drag
    needed (WCAG 2.5.7).
  - **Arrows on this board** lists every arrow as a sentence (*Roof → comes before → Loft*);
    choosing one selects it and brings it into view. It's the board's text alternative.
  - The board's toolbar wraps on the phone instead of running off the screen.

- **2026-10-31** — Commonplace as an iPhone app (L8 step 1, with parts of steps 2 and 4).
  - **A native app** (`ios/`, Swift): Commonplace's own web client, full screen, signed in as on
    the web. Links to other sites open in a Safari sheet; downloads offer the share sheet; the
    server's domain is app-bound, so the service worker runs and the app opens offline.
  - **Commonplace in every share sheet:** a link, some text or up to 10 photos go to the home
    collection's Inbox, with a preview first and VoiceOver labels throughout. No Shortcut to
    build: the app makes its own **iPhone app** token at sign-in (revocable in Settings →
    Connections) and drops it at sign-out.
  - Universal links and password autofill once `APPLE_APP_IDS` is set on the server.
  - Checked end to end on the simulator (`bun scripts/ios-e2e.ts`): the app signs in, makes its
    token, and a shared link, text and photo land in the Inbox, including a page from Safari and
    a photo from Photos shared through the real share sheet.

- **2026-10-31** — AI-XF: ids, and bundles in and out (F9; design in [design/F9.md](design/F9.md)).
  - **Ids:** every new note gets `id:` (from its title, kept for ever: renames and copies don't
    change it), so `[[kitchen-extension]]` always finds the note and Longview can point at it. It's
    kept out of sight in the app; ⋯ or ⌘K **Copy the note's id**. A collection can turn it off.
  - **Export as AI-XF bundle** (Settings, ⌘K, or a folder's menu): canonical concepts, relations
    as typed links mirrored in the body, a manifest that keeps its namespace, and type and rel
    vocabularies. Notes without an id are given one first, after asking. The Testbed collection
    passes the reference validator at Level 3 with no warnings.
  - **Import a bundle:** every key kept; typed links become relation properties; missing types
    are made. `ai-concepts-kb` and `psychology-kb` go in and out again at Level 3 with every link.

- **2026-10-31** — Boards: notes as cards on a whiteboard (F11, all four steps; design in
  [design/F11.md](design/F11.md)).
  - **A board is a `.canvas`** (JSON Canvas), so boards from Obsidian open as they were and
    boards made here open there. ⌘K → **New board**; imported `.canvas` files become boards.
  - **Cards:** notes (the note itself, so an edit anywhere shows on every board), other boards
    (a small map of their cards; click to open), text in Markdown, links, pictures and labelled
    groups that carry their cards. Move, resize from the corners, colour, front and back.
  - **Arrows** from the dot on any side of a card, with labels. An arrow between two notes can
    become a relation property of the first, so the link holds outside the board.
  - **Layouts:** Tidy up, Arrange the group, Mind map from here; each one Undo.
  - **Live and offline:** several people arrange a board at once (different cards' moves all
    stay; others' selections show), Undo takes back only your own changes, and a board opened
    once works offline. 150 cards pan smoothly in the phone emulation.
  - **A note's boards:** the side panel's **On boards** lists the boards a note is on and the
    arrows to and from it there.
  - Boards kept as plain files by earlier versions move into notes at start-up, unchanged.

- **2026-10-31** — Undo stays long enough to use: a message with **Undo** now stays 20 seconds
  (was 8), and any message waits while the pointer is on it or focus is in it. Found walking
  through moving a note between the Mac and the cloud.

- **2026-10-30** — The cloud library on your Mac (F23, commits 5e34de7 and 5c3285a; design in
  [design/F23.md](design/F23.md)).
  - **One menu:** on the Mac, Settings → Connections → *Cloud library* signs in to the
    Commonplace you use on the web; its collections join the menu under *In the cloud*. Notes
    open and change there live, with everyone else, and stay on the Mac for when the cloud can't
    be reached.
  - **Move between them:** *Move to another collection…* moves notes or folders between the Mac
    and the cloud, with pictures, types and history; Undo puts them back.
  - **In the cloud:** a Mac signs in with its own kind of token (`cpd_`, scope `device`), listed
    in Settings → Connections → *Macs signed in*; signing it out closes it at once. New API:
    `/bundle` and `/receive` per collection.
  - Members, renaming, publishing and GitHub stay in the cloud. Deploy the cloud first, then
    update the laptop kit.
  - Tests: 10 e2e, two of the servers at once; 1 browser (the whole sign-in, through the
    consent page, with the test server as its own cloud).
  - Fixed while checking it: the browser can load the sign-in's return address twice at once,
    and the second said the sign-in had expired (now it waits for the first); and a server asked
    for its collections with a device token added its own cloud collections, which loops when a
    server is its own cloud (a device now gets only the collections kept there).

- **2026-10-30** — Folders on your Mac (F22, commit 50d2cf1; design in
  [design/F22.md](design/F22.md)).
  - **Keep a collection in a folder of Markdown** on the Mac (laptop kit): Setup → Kept →
    *Keep in a folder on this Mac…*. The folder is under `COMMONPLACE_FOLDERS` (`~/Commonplace`
    by default), and any editor can open it. Edits there arrive within a second or so (live in
    an open editor); edits here are written to the files.
  - **Two ways:** *Both, kept in step* (a note changed in both places that doesn't merge waits
    under *Changed in both places*) or *The folder is the master copy* (the folder wins;
    *Rebuild from the folder*). Never conflict markers.
  - Renames and moves go both ways; deleted in the folder → Trash; deleted here → the folder's
    `.trash/`. A folder that vanishes or turns up empty pauses the collection.
  - *Export to a folder* for any collection; the collection menu groups *In folders on this
    Mac*; `src/syncCore.ts` holds the file helpers shared with GitHub collections.
  - Help: *Folders on your Mac*. Tests: 10 e2e, 1 browser.

- **2026-10-30** — Aliased links in tables resolve (commit 6b29b13).
  - In a table the alias pipe is written `[[Note\|alias]]`; the link grammar took the backslash
    as part of the target, so the editor's table cells showed such links as unresolved,
    `![[pic.png\|300]]` became a broken link, and backlinks and the graph missed them. The
    grammar now accepts `\|` (markdown, render, publish, dataview, the dataviewjs sandbox).
  - Tests: 1 unit.
- **2026-10-27** — The standalone file catches up with the app, and opens several folders at
  once (release v0.0.73; `standalone/`).
  - **Several folders:** each folder opened is a collection. The select at the top of the file
    panel moves between them, opens another or closes one; each keeps its own place, bookmarks and
    saved searches, and links resolve within their own folder. Chrome and Edge remember every
    folder opened (not just the last) for the start screen, with × to forget one.
  - **The app's editor** replaces the standalone's simpler one: the `/` menu, the formatting bar,
    folding, hover previews, the block handle, the properties panel, icons and covers, spelling
    help. Each note is a Yjs document kept only in the tab.
  - **⌘K** with the commands that work without a server (`offerOnly` in `web/lib/commands.ts`),
    and the note's ⋯ menu from the same list.
  - **Bookmarks, saved searches, Tasks, Today's note, templates and the graph**, answered from the
    open folder by `standalone/api-shim.ts`. The graph's date rules and the task finder moved to
    `src/graphParts.ts` and `src/tasks.ts` so the browser can use them.
  - **Renaming or moving a note updates the links to it**, as the app does.
  - Focus mode, the full-width editor and the theme button.
  - The router can keep its paths in memory (`keepInMemory`), since a file opened from disk can't
    use the address bar for them.
  - Not brought across: the guided tour (it walks the app's screens), and everything that needs
    the server. The file is 3.8 MB (was 3.4).
  - Tests: 7 standalone browser.
- **2026-10-27** — Typing on the iPhone, clear of the keyboard bar (release v0.0.72; found in
  the real-iPhone check, N12).
  - iOS 26 floats a ˄ ˅ ✓ bar over the page above the keyboard, which no web page can hide
    (checked again). A text box being typed in is now scrolled clear of it (`web/main.tsx`,
    `--keyboard-bar`).
  - **Search on a phone** folds away the collection, the GitHub bar and New/Today/Graph while the
    box has focus or words in it, so the box is at the top and the results get the screen.
  - **The GitHub bar on a phone** is compact: how many notes changed (and what's next, small,
    under it), Send and ⋯; the branch's name is on the changes page.
  - Tests: 1 browser extended.
- **2026-10-26** — Easier table editing (release v0.0.71; `web/lib/tableModel.ts`,
  `web/lib/tableWidget.ts`).
  - **Row and Column menus** on the table's bar, for the cell you're in: insert above, below,
    left or right; **move** a row up or down and a column left or right; delete; and **sort** the
    rows by the column, A to Z or Z to A. Amounts sort as numbers (£1,200 after 90), words ignore
    case and markup, empty cells go last, and equal values keep their order. The bar is shorter,
    so it fits a phone.
  - **Paste from a spreadsheet:** a range copied from Numbers, Excel or Google Sheets, pasted
    into a note, becomes a Markdown table (its first row the header); pasted into a cell, it fills
    the cells from there across and down, adding rows and columns as needed. In code it stays as
    copied.
  - **Fixed:** a cell left just before a move or sort could write its old text back over the
    moved cell; a cell now writes back only when its own text was changed.
  - Tests: 3 unit, 1 browser.
- **2026-10-26** — Finding the tour (release v0.0.70).
  - **Help** has **Take the tour** and **What's new** above its topics.
  - **Search and Find a note offer commands:** typing a command's name ("tour", "history")
    lists it beside the notes found, first in Find a note unless a note's title starts with the
    words. Each word must start a word of the command's name or keywords; `/`-menu blocks are
    left out. The standalone file's Find a note is unchanged.
  - Tests: 1 browser.
- **2026-10-26** — Guided tour (release v0.0.69; `web/lib/tour.ts`, `web/ui/Tour.tsx`).
  - A step at a time over the real screen: the page dimmed except round the part being described,
    a card with Next, Back and Skip (Escape ends it, ←/→ move). Laptop and iPhone paths; the
    iPhone one starts with Add to Home Screen (and Safari's address bar at the Top).
  - Offered once on the collection's home page; then ⌘K **Take the tour** and **What's new**,
    which shows the steps for features added since this device last looked and is offered on the
    home page after each release. Kept on the device (`cp:tour`). The tour opens a note and the
    panels as it goes and puts the panels back after.
  - Every step is in one list with the release that added it, so a new feature adds its step.
  - Tests: 3 browser (laptop, What's new, iPhone).
- **2026-10-26** — Editor usability, release 3 (release v0.0.68; `web/lib/format.ts`,
  `web/lib/selectionToolbar.ts`).
  - **Format bar on selection** (laptops): heading, bold, italic, strikethrough, highlight, inline
    code, link and colour, each a command from `commands.ts`; it waits for the mouse to be let
    go, shows what's already applied, and Escape hides it.
  - **Formatting toggles:** ⌘B, ⌘I, ⌘⇧X and ⌘E (and the buttons) wrap the selection or take the
    marks off again; `*` and `**` don't undo each other.
  - **Link…** links the selected words to a note (`[[Note|words]]`) or a web address.
  - Tests: 3 unit, 2 browser.
- **2026-10-26** — Editor usability, release 2 (release v0.0.67; `web/lib/folding.ts`,
  `web/lib/hoverPreview.ts`).
  - **Folding:** a › after each heading and each list item with children folds what's under it
    (a heading down to the next at its level), shown as "⋯ 12 lines"; ⌘⌥[ / ⌘⌥], and ⌘K
    **Fold all headings** and **Unfold all**. A view only: the note doesn't change.
  - **Hover preview:** rest the pointer on a `[[link]]` in the editor or reading view to see the
    start of the note, or of the heading's section. Laptops only for now.
  - Tests: 2 browser.
- **2026-10-26** — Editor usability, release 1 (release v0.0.66; `src/codeHighlight.ts`,
  `web/lib/places.ts`, `web/ui/lightbox.ts`).
  - **`[[` finds headings and aliases:** `[[Note#` lists that note's headings (`[[#` this
    note's), and a note's aliases are suggested, written as `[[Note|Alias]]`.
  - **Word count:** words and reading time at the bottom right of a note on a laptop, or the
    selection's words; properties don't count. Published pages' reading time uses the same count.
  - **Pasted pictures are named after the note** (`Kitchen plan.png`, then `Kitchen plan 1.png`),
    not `Pasted image 2026…`.
  - **Notes reopen where you left them:** cursor and scroll, per device, for the last 200
    notes; forgotten at sign-out.
  - **Code blocks:** coloured by language (JavaScript, TypeScript, Python, SQL, JSON, YAML, HTML,
    CSS, shell) in the editor, reading view and published pages; in Live Preview a language
    picker and Copy on the block, Copy in reading view.
  - **Click a picture to see it on its own** (Escape or a click closes it).
  - Tests: 5 unit, 6 browser. New dependencies (MIT): `@codemirror/lang-javascript`, `-python`,
    `-sql`, `-json`, `-css`, `-html`, `@codemirror/legacy-modes`.
- **2026-10-26** — Full-width editor (release v0.0.65; `web/lib/editorWidth.ts`).
  - The **↔** button beside the view switch, ⌘K **Full-width editor** / **Normal editor width**,
    or Settings → Account → Appearance: every note's text fills the space between the side panels
    and follows them as they open, close or are dragged. Kept on this device; focus mode keeps its
    reading width. A browser test.
- **2026-10-26** — F28 part 2, writing blocks from Confluence (release v0.0.64; `web/lib/look.ts`,
  `web/lib/embeds.ts`, `src/weblinks.ts`, design in [design/F28.md](design/F28.md)).
  - **Emoji:** `:rocket` suggests emoji as you type and writes the emoji itself.
  - **Icon, cover and width:** **Icon…**, **Cover picture…** (upload or a web address) and
    **Wide page** in the note's ⋯ menu and ⌘K, written as `icon:`, `cover:` and `width:`
    properties. The icon shows by the title and in the file list.
  - **Link cards:** a web address on a line of its own shows as a card with the page's title,
    summary, site and picture, in Live Preview and reading view, from the weblinks' safe fetch
    (`/api/vaults/:v/linkcard`, cached a day).
  - Tests: 2 unit, an e2e of the card route, a browser test. New dependency: `unicode-emoji-json`
    (MIT), loaded only when first needed.
- **2026-10-26** — F28 part 1, writing blocks from Confluence (release v0.0.63; `src/blocks.ts`,
  `web/lib/livePreview.ts`, `web/lib/render.ts`, `src/publish.ts`).
  - **Expand:** `> [!note]-` is a callout that opens and closes, closed to start (`+`: open). A
    chevron in Live Preview (a view only, the note doesn't change), `<details>` in reading view
    and on published sites, so it works with no script.
  - **Status:** `:status[On track]{.green}` (the generic directive syntax) shows as a coloured
    label; `/status` asks for the words and colour.
  - **Table of contents:** `[TOC]` on its own line lists the note's headings as links, in Live
    Preview (a click moves to the heading), reading view and published sites.
  - **Dates:** `//` offers today, tomorrow, yesterday, the coming week and a picker; `/date` opens
    the picker. Written as `2026-10-26`.
  - Tests: 2 unit, 3 browser.
- **2026-10-26** — F27, relationships between any notes (release v0.0.62; `src/types.ts`
  `RELS`, `web/lib/propertiesWidget.ts`). **Add relationship** (under the properties, in ⌘K, the
  `/` menu and the note's ⋯ menu) says how a note relates to another, with AI-XF's
  relationships: Part of, Depends on, Supersedes, References and the rest. It picks the notes this
  one already links to first, and writes a property named after the relationship
  (`part-of: "[[Onboarding]]"`), the same one way to write relations as a type's. The other note
  shows the inverse in the side panel (*Has part*, *Depended on by*). It's how to make
  Confluence's parent and child pages without a page tree. Tests: a browser test.
- **2026-10-26** — The journal, F24 release 2 (release v0.0.61; `src/dayone.ts`,
  `web/lib/journal.ts`, design in [design/F24.md](design/F24.md)).
  - **Import from Day One:** on the journal page (or ⌘K), choose Day One's JSON export. It's
    counted first ("Import 359 entries from Day One?"), then each entry goes into its day's daily
    note under `## Journal` at the time it was written, with titles in bold, tags as #tags, and
    photos and files stored and shown where they were. Importing again adds nothing. Checked
    against a real export: 383 entries, 24 empty, 359 imported over 225 days, each reading back
    unchanged.
  - **Reflect on this week** (⌘K) opens the assistant with the last seven days of your journal
    and a request to reflect on them, changing nothing.
  - **Tests:** 3 unit, an e2e import (times across midnight and zones, a photo, a second import,
    a dry run, viewers refused, junk refused), and browser tests of the import and of Reflect.
- **2026-10-26** — Spelling and grammar help, Grammarly-friendly (release v0.0.60;
  `web/lib/writingAids.ts`, `web/components/Editor.tsx`). The editor library switches off spell
  check, autocorrect, capitals and writing suggestions for the whole note, which silenced the
  browser's spell check, the iPhone keyboard's help and Grammarly. They're now on in prose, and
  left off in code blocks, the properties at the top, inline code and links. A switch in Settings
  → Account → Writing (and ⌘K) turns them off, remembered per device. Tests: a browser test of
  where the help is on and off, and the switch. Grammarly itself wasn't available to test here:
  try it on the laptop and with its iPhone keyboard.
- **2026-10-26** — N16, the iPhone formatting bar (release v0.0.59; `web/main.tsx`,
  `web/styles/format-bar.css`). With the keyboard up, the bar under the note showed an empty
  second row: room kept for the home indicator, which the keyboard covers. The app now notes when
  the keyboard takes the screen (`keyboard-up` on the page, from the visual viewport it already
  follows), and the bar then keeps no such room. A browser test checks the rule; the real check is
  on an iPhone.
- **2026-10-26** — `#Type` inline, F26 (release v0.0.58; `web/components/Editor.tsx`, design in
  [design/F26.md](design/F26.md)).
  - In the editor, `#` and the start of a type's name offers **New Person…** after the tags.
    Choose it, type the name (`#Person Sam Okafor`) and press Enter: the note is made from the
    type's template and `[[Sam Okafor]]` is left in its place. An existing note of that name is
    linked instead. Undo brings back what was typed, in one step.
  - A tag typed by hand with a type's name stays a tag: only the menu choice starts this.
  - **Tests:** a browser test on the laptop and the iPhone (make, link, Undo, and a hand-typed
    tag left alone).
- **2026-10-26** — Sign-in for MCP clients, F25 (release v0.0.57; `src/oauth.ts`,
  `web/components/OAuthConsent.tsx`, design in [design/F25.md](design/F25.md)).
  - **claude.ai and the Claude apps:** add Commonplace as a custom connector in claude.ai
    (Settings → Connectors) with the address Connect Claude shows. Claude sends you to
    Commonplace, which asks **Let Claude use your notes?**, with **Read only** as a choice. The
    Claude iPhone and desktop apps then have it too. Claude Code can sign in the same way.
  - **How:** OAuth 2.1 with PKCE, as the MCP authorization spec asks: the well-known metadata,
    dynamic client registration, the consent page, and a token endpoint. Access tokens last an
    hour and refresh tokens change on every use. Only hashes are stored, and no token goes in a URL.
  - **Connections** lists each app that has signed in ("signed in from claude.ai"), and
    **Disconnect** ends it at once, refresh token included. Pasted tokens work as before.
  - **Safety:** the consent page names the app and where it returns to, and asks you to allow only
    apps you've just added. Return addresses must be https, loopback http or an app's own scheme,
    and match what was registered; an untrustworthy request is explained, never redirected.
  - **Tests:** 2 e2e tests (the official MCP client signs in end to end, then refresh, expiry,
    revoking, a client without a secret, read only, and the refusals), a browser test of the
    consent page, and axe on it, laptop and iPhone, light and dark.
- **2026-10-25** — The journal, F24 release 1 (release v0.0.56; `src/journal.ts`, `JournalPage.tsx`,
  `JournalEntry.tsx`, help page `journal.md`).
  - **New journal entry**, from ⌘K, a note's ⋯ menu, or press-and-hold (right-click on a laptop)
    on Today. It opens a short sheet (⌘Enter adds the entry).
  - **Where entries go:** today's daily note in your home collection, under `## Journal` as
    `### HH:MM` and the text, by your device's clock. The daily note is made from your daily
    template if there's none yet. Entries are added live-safely (a function passed to
    `overwriteContent`), so typing in today's note isn't undone.
  - **The Journal page** (under Tasks in the file panel, or ⌘K) shows each day's entries
    newest first, On this day from earlier years, a calendar, and Earlier days.
  - **The assistant and MCP** have `add_journal_entry`, a write tool with a preview.
  - **Websites:** `## Journal` sections are always left off published sites.
  - **Fixed on the way:** the day calendar was an ARIA grid without rows or cells (axe). It's
    now a labelled group.
  - **Tests:** 3 unit, 3 e2e (writing to home, the page and On this day, roles and bad input),
    an MCP call, a publish check, 2 browser tests and axe on the page, laptop and iPhone, light
    and dark. Day One import and Reflect on this week are release 2.
- **2026-10-25** — N15, a review of v0.0.45 to v0.0.54 (release v0.0.55). A code review and a
  security review were run over the range. The security review found nothing that met its bar.
  Everything both reviews raised is fixed, each with a test:
  - **GitHub, held notes** (`src/git.ts`): a held note, or one still being typed, could go back to
    `main`'s version on the PR branch when its earlier push predated recorded blob shas. Push
    now reads those from the branch.
  - **GitHub, publishing to an existing branch** (`src/gitAuto.ts`): choosing a branch that lacks
    some of the collection's files is now refused before anything changes. Before, following it
    sent those notes to Trash.
  - **Reading web pages** (`src/web.ts`): reading a hostile page (thousands of unclosed tags) took
    time quadratic in its size, so about six minutes for 1.5 MB, blocking the one server. It's
    now linear: under a millisecond for the same page.
  - **The assistant's first web request** (`src/ai.ts`): it no longer goes out without asking
    unless it sends only what the person typed, or opens a link a search returned. A first
    request could otherwise carry note text out if a clipped page steered it.
  - **Library name** (`/api/session`): no longer shown before sign-in, since by default it
    carries the first admin's name.
  - **Copy or move between collections** (`src/between.ts`):
    - a move counts the notes' history against the storage guard;
    - an identical picture already there under a renamed name is used, with the embed
      pointing at it, instead of at a different file of the original name;
    - a folder sent into another folder keeps links between its notes that spell out the path;
    - the route uses the shared `vaultCtx` check.
  - **The timeline** (`src/graph.ts`, `web/lib/graph.ts`): an impossible or placeholder date no
    longer counts, and a long span groups months so there are never more than 240 bars. Before,
    one `0001-01-01` drew 24,000 of them.
  - **The graph's Show more:** the graph builds each note's neighbours once per set of links,
    not on every render.
  - **Six iCloud sync-conflict copies** (`theme 2.ts` and others) are deleted, and
    `.gitignore` keeps future ones out.
- **2026-10-25** — Collection setup, the slim F20 (release v0.0.54;
  `web/components/CollectionSetup.tsx`, help page `collections.md`).
  - **Setup** is at the top of Settings → This collection, and a new collection opens there. It
    shows where the collection is kept (this library, or this library with a GitHub copy), who's
    in it (with Invite for owners), and whether it's your home.
  - **Starter-type sets:** Personal, Household, Programme, Department and Reference. Each adds the
    types the collection hasn't got, plus any type their links need. There are 15 new starter
    types (Home, Appointment, Document, Decision, Risk, Action, Stakeholder, Milestone, Team,
    Process, Policy, Service, Article, Topic, Source), with new icons (home, flag, alert).
    `STARTER_SETS` in `src/types.ts`, unit-tested. `addStarters` in `web/lib/types.ts` is shared
    with the New type dialog.
  - **A home collection** for each person (`users.home_vault_id`, `PUT /api/me/home`). It's the
    one chosen, or else the first you own. Share from iPhone defaults to a *Home collection*
    token (no fixed collection) that follows your home when it changes. The app opens there when
    there's no last-used collection.
  - **The collection menu** puts home first, marks it "· home", and groups collections into "In
    this library" and "From GitHub" when you have both.
  - **Tests:** e2e (home, a home token following a change, refusing a collection you're not in)
    and a browser test (adding a set, making a collection home).
- **2026-10-25** — `package.json`'s version is 0.0.53, the release that's out. It had stayed at
  0.0.45, so the MCP server and the standalone file reported the wrong version.
  `test/version.test.ts` now fails when the newest release in this changelog and `package.json`
  differ.
- **2026-10-25** — Your library and its collections (release v0.0.53). A server is now a
  **library** and vaults are **collections**, everywhere people read: the app, the server's
  messages, the AI's and MCP's descriptions, the help, the README and the docs. The library's name
  sits at the top of the file panel and ends the tab title ("Kitchen plan · Personal · David's
  Library"). By default it's the first admin's first name ("David's Library"), and an admin can
  rename it in Settings → Admin (`server_info.library`, `PUT /api/admin/library`). A new
  account's first collection is called *Personal*. When an account is deleted, the collections
  handed to the admin are renamed to say where they came from ("Personal (from Eve)"). The code,
  database, API, URLs, storage keys, backup format and MCP tool names keep "vault", so nothing
  already connected breaks, and ⌘K still finds collection commands by "vault". The help says that
  other editors call a collection a vault. CLAUDE.md and ARCHITECTURE.md explain the two words.
- **2026-10-25** — Third-party notices (`THIRD_PARTY_NOTICES.md`, generated by `bun run notices`
  from `scripts/notices.ts`). It lists every package Commonplace ships or runs: the 158 production
  dependencies and their own dependencies, with each one's licence and full licence text, plus
  what runs alongside (PostgreSQL, pgvector, Bun) and a note on libheif (LGPL-3.0, used only in a
  separate server process). `test/notices.test.ts` fails when a dependency changes without the
  file being regenerated. The README and the standalone file (a comment at its top) link to it.
- **2026-10-25** — Light, dark or Auto (release v0.0.52, `web/lib/theme.ts`). A button beside Trash
  steps through Auto, Light and Dark, and its icon shows the current choice. Auto follows the
  device's setting. The same choice is in Settings → Account (Appearance) and in ⌘K ("Theme").
  Each device remembers its own. A choice sets `data-theme` on the page, and `tokens.css` now
  answers to that as well as to the system setting (a design test checks that both dark blocks
  have the same values). Published sites already worked this way, so the copy `src/publish.ts`
  used to make is gone. Mermaid diagrams, dataviewjs frames and the browser's own bars follow the
  choice. Tested in the browser.
- **2026-10-25** — The README is shorter and opens with a picture: the app on a laptop in dark
  mode beside an iPhone in light mode (`docs/images/hero.webp`, made by `bun run readme:shot`). A
  table of highlights replaces the long feature list, which moved to
  [FEATURES.md](FEATURES.md) unchanged apart from adding the timeline and panel resizing. "How it
  works" now gives the overview and points to ARCHITECTURE.md for the detail.
- **2026-10-25** — You can resize the panels, as in Floe (release v0.0.51, `web/ui/PanelResizer.tsx`). Drag the
  inner edge of the file panel or the side panel to make it wider, for example to give the graph
  in the side panel more room. Each panel can be 200 to 720px wide, and the note always keeps at
  least 360px. Double-click the edge to put the width back. The edge is a separator for the
  keyboard: the arrow keys move it 16px, and Home and End go to the narrowest and widest. Each
  browser remembers the widths. Phones have no handle. Tested in the browser.
- **2026-10-25** — A timeline on the graph (release v0.0.50, F21; `web/components/GraphTimeline.tsx`,
  `noteWhen` in `src/graph.ts`; design in [design/F21.md](design/F21.md)). **Timeline** in the
  graph's bar opens a strip: notes per month as bars on a day scale, and a range with two handles.
  Notes outside fade, or go with Hide the rest; a link shows only when both its notes are in range;
  every note keeps its place in the layout, so nothing moves. Play grows the range a month at a
  time (about ten seconds; pressing the graph pauses it; slower steps with Reduce Motion). The
  handles are sliders with dates as their values (arrows a day, Page Up and Down a month), the
  count and range are read out ("Showing 42 notes, March to June 2025"), and the range is in the
  address. A note's date: a daily note's day, then `date:`, `created:` or `day:`, then its type's
  (`timeline:` in the type, or its first date property that isn't a birthday), then the day it
  was made. Tests: 3 unit, a browser test, axe on the strip. On the way: range sliders no longer
  pick up the text box style; the graph's header says "1 link"; on the phone the header no longer
  moves while a menu is open (moving it scrolled the note, which closed the menu).
- **2026-10-25** — More room for the note on the iPhone (`web/lib/phoneChrome.ts`). Scrolling
  down tucks the note's header up out of view and scrolling up, or reaching the top, brings it
  back; it stays in the page, so focus from the keyboard or VoiceOver shows it, and it never hides
  while something in it has focus. The find button steps aside while the header is away and for
  a moment after each keystroke. Focus mode is in the phone's ⋯ menu: no header, no formatting
  bar, and a Leave focus button. With Reduce Motion, nothing slides. Considered and left out:
  drawing under the status bar in the home-screen app, which would make the clock white on the
  light theme and gains nothing, since the header already pads for it.
- **2026-10-25** — On an iPhone, a GitHub vault's branch bar sits at the top of the Files drawer
  instead of above the note, so the note keeps the whole screen (`BranchBar.tsx`,
  `PanelToggle.tsx`). A dot on the Files button stands in for it, with the reason in its label for
  VoiceOver: accent for changes not on GitHub yet, orange for a clash to settle or paused sending.
  Review changes and Open PR close the drawer. The laptop is unchanged.
- **2026-10-24** — Copy or move notes to another vault (release v0.0.49; `src/between.ts`, the
  `copy_to_vault` tool). In a note's ⋯ menu and a folder's menu: Copy to another vault… and Move
  to another vault…, picking the vault and then the folder there, with Undo. Embedded pictures and
  files come along, as does everything in a folder, and any type the other vault lacks (with its
  saved views). A taken name keeps both; a different file of the same name is renamed and the
  embed follows. A move carries each note's history and creation date and sends the original to
  Trash; files are only copied. A viewer can copy out but not move; the other vault needs edit
  rights. GitHub vaults are vaults like any other. The assistant (and MCP agents) can do it with
  `copy_to_vault`, which always asks first in the app. Tests: 5 end to end and a browser test.
  Also fixed two UI-test counts left stale by v0.0.48 (the help page list and the MCP tool list).
- **2026-10-24** — N14 closed: holding delete in a note on the iPhone keeps deleting again,
  checked on a real iPhone in Safari and the home-screen app with Live Preview on. It went away
  with an iOS update after 18.7 (reported 2026-10-17), with nothing else changed on the phone, so
  it was most likely an iOS bug. The app's own change from that hunt stays (the visual-viewport
  height is written only when it changes, and not while keys are going down); the temporary
  `?cm-off=` debug switch (`web/lib/debugOff.ts`) is gone.
- **2026-10-24** — Laptop guide brought up to date (`laptop/README.md`): the kit rebuilt and
  started from v0.0.49; offline behaviour of the assistant, web search and GitHub vaults (automatic
  sending retries every five minutes and sends when back online), and web search added to what
  leaves the computer.
- **2026-10-23** — The graph, after Capacities (release v0.0.48; `src/graph.ts`,
  `web/lib/graph.ts`, `web/components/GraphCanvas.tsx`, `LocalGraph.tsx`, help page `graph.md`).
  Notes show their type's icon in its colour; links from properties carry the property's name
  (worked out from frontmatter, alphabetical when there are several); links in the text are
  fainter. A Graph tab in the side panel centres on the open note with Show more and Show less,
  and follows you, on the iPhone too. The page shows the whole vault, one note's neighbourhood
  (`?note=`), or a type, folder, tag or saved search (from the type page, the folder menu, the Tags
  tab and saved searches). A bar holds filters (only or hide types, unlinked notes, daily notes,
  busy notes over 25 links, a simplified drawing; kept per vault on the device, with a badge),
  zoom with fit, a PNG export and Show more / Show less. Find in graph moves to a note, and ⌘K has
  "This note in the graph". The view keeps fitting while it settles until you touch it; icons and
  words stay readable when zoomed out. Tests: 5 unit, 1 end to end, a browser test of the tab and
  page, and axe on the graph with filters open (it caught type-coloured chip text below AA).
- **2026-10-23** — The AI assistant can use the web (release v0.0.47; `src/web.ts`). It needs
  switching on in two places: Settings → AI assistants → Change → "may search the web and read
  pages" (off by default), then the globe in a conversation (off at the start of each one; ⌘K → Let
  the AI use the web). `read_web_page` reads any public page through the weblinks fetcher (no
  private addresses) and keeps its readable text. `web_search` uses the person's own Brave Search
  key, added under Settings → AI assistants → Web search, checked with one search and kept sealed.
  Against pages that try to make the model leak notes: after the first web request in a
  conversation, each further one waits for the person, showing the exact search or address (Allow
  or Don't), and so does every change, even to the open note. Links a search returned open without
  asking. MCP agents don't get these tools. Tests: 5 end to end (a fake Brave and local pages)
  and 2 for page text.
- **2026-10-23** — N11 passed: GitHub vaults on the live site with a **fine-grained** token,
  through the UI. The token connected, the copy-in worked, and a push opened a PR on the test
  repo with one note and no other files. Switched to Keep a branch in sync, the next edit went to
  the same PR by itself about 2–3 minutes after typing stopped ("Sent automatically by
  Commonplace"). Hold back, Release and Pause weren't tried live; the e2e tests cover them.
  Lesson: give the token **only** the repositories it's for. The first try picked the public
  repo from the list, and its PR had to be closed.
- **2026-10-23** — GitHub vaults send on their own: F19 (release v0.0.46; `src/gitAuto.ts`,
  `src/schedule.ts`, `web/components/GitHubSending.tsx`). Settings → This vault → Sending to
  GitHub offers four ways: Ask me (as before), Regular review (a PR every hour, day or week at a
  UK time, joining the open one until it's merged), Keep a branch in sync (each note pushed once
  nobody has typed in it for two minutes), and Publish straight to a branch (`main` or another,
  on a schedule or soon after edits; deletions wait for Send now; a warning about deploys). Every
  automatic run merges first and pauses on a clash. It also pauses when GitHub refuses (for
  example a protected branch) or when the sender disconnects or stops being an editor, and the bar
  says why. "Hold back" in Review changes keeps a note out. The bar shows "Next PR at 18:00 · 2
  changes waiting · sends as Sam", with Send now and Pause; ⌘K has both. Commits name other
  editors, with emails only if the owner opts in. Fixed on the way: after your own PR merged, an
  edit to the same note showed as a clash on the next Update. Tests: 12 end to end against the
  fake GitHub (now able to protect a branch) and 3 for UK times across the clock changes. Design:
  [design/F19.md](design/F19.md).
- **2026-10-22** — Commonplace on a laptop (release v0.0.45; `laptop/`,
  `scripts/reset-password.ts`): the app and its own Postgres as a compose project reachable only
  from this computer, with `laptop/commonplace.sh` to start (it makes `SECRETS_KEY` and shows the
  setup token), stop, back up and restore the whole database, update, reset a password and package
  both images into one `.tar.gz` for a computer with no internet or source (for this kind of
  machine, or `linux/amd64`). `COMMONPLACE_LISTEN=0.0.0.0` lets an iPhone on the same Wi-Fi in.
  `laptop/README.md` is an install guide for Mac, Windows and Linux with a FAQ. Tested end to end:
  first account with the token, notes, restart, backup, restore, password reset, kit and load.
- **2026-10-18** — Help (release v0.0.44; `docs/help/`, `web/lib/help.ts`,
  `web/components/Help.tsx`): a user guide of 17 pages with Mermaid diagrams and 35 screenshots
  taken from the real app (`bun run help:shots`). The same Markdown is the Help screen in the app
  (the ? at the bottom of the file panel, ⌘K → Help or Keyboard shortcuts), the Help in the
  standalone file (its 8 pages, pictures inside the file) and pages on GitHub. Mermaid's dark
  theme gets a darker edge-label box, to meet WCAG AA contrast. `test/help.test.ts` checks pages,
  links, pictures and shortcuts; the UI tests open Help on a laptop and an iPhone and in the
  standalone file, and axe checks it in both themes.
- **2026-10-18** — Two demo vaults in `demo/` (`bun run demo` zips them into `demo/dist/`):
  *The Allotment Notebook*, a personal notebook that publishes whole with every website feature on,
  and *Harbour Studio*, a studio's people, projects and meetings as types, publishing only its
  handbook. `test/e2e.test.ts` imports and publishes both and checks every page, and that
  nothing private reaches the site.
- **2026-10-18** — The website builder: F18 step 2 (release v0.0.43; `src/publish.ts`,
  `web/components/SiteSettings.tsx`). Settings → Website gains seven features to switch on, each
  off until chosen and kept in `publish.json`: a page list (beside the text, after it on a phone),
  a contents list of a page's headings, backlinks from published pages, tag pages
  (`_site/tags/…`), last-updated dates, reading time, and a light and dark switch. Pages still
  run no script: the switch is three links that set a cookie for the site. A preview beside the
  switches shows the pages Publish would make, from the notes as they are, to the owner only
  (`/api/vaults/:v/site/preview/…`, framed with no scripts); a feature changes the preview at once
  and the site at the next Publish. Each page's details are worked out at Publish into
  `site_pages.meta`, from the text the page shows, so hidden text and unpublished notes add no
  backlink or tag. Hover previews need script, so they aren't on offer.
- **2026-10-17** — iPhone: holding the delete key should keep deleting (release v0.0.42;
  `web/lib/blockHandle.ts`). On a phone the block handle moved beside the cursor's block on every
  keystroke, measuring the line in the middle of CodeMirror's update, before the text was redrawn;
  it now waits for the editor's measure step. Not yet confirmed on a real iPhone.
- **2026-10-17** — dataviewjs on published sites, and endless loops stopped (release v0.0.41;
  `web/sandbox/loopGuard.ts`, `freezeDataviewJs` in `web/lib/dataviewjs.ts`, `cleanFrozen` in
  `src/publish.ts`). Publish runs each published dataviewjs block in the same sandbox in the
  owner's browser, over the published notes only (it can read only published notes, the site's
  files and views' code), and freezes what it drew into the page; the server keeps only a few
  tags and safe attributes, and links to notes that aren't published become plain words. Every
  loop in a script gets a guard, so one that holds the thread for 5 seconds is stopped with
  "Evaluation Error: … Is there a loop that never ends?" instead of freezing the tab; the app also
  closes a frame that stops answering for 10 seconds.
- **2026-10-16** — dataviewjs (release v0.0.40; `web/sandbox/dvjs.ts`, `src/sandbox.ts`,
  `web/lib/dataviewjs.ts`), in the app and the standalone version: a ```` ```dataviewjs ```` block runs
  in a sandboxed frame with an opaque origin and no network, on Dataview's `dv` API built over the
  same query engine (pages, DataArray with field swizzling, Links, Luxon dates and durations,
  `dv.table` / `list` / `taskList` / `paragraph` / `header` / `span` / `el`, `dv.execute` / `query` /
  `evaluate`, `dv.func`, `dv.io.load` / `csv`, `dv.view`). Links open notes and task boxes tick
  tasks through checked messages; the frame grows to what it draws. Live Preview shows it with an
  Edit code button. Dates now follow the reader's named time zone (`tz`), so a date or file time
  keeps its own summer-time offset. Published sites show dataviewjs as code.
- **2026-10-16** — Dataview `CALENDAR` views (release v0.0.39): `CALENDAR <date> FROM … WHERE …`
  draws a month, Monday first, with a dot for each note on its day. It opens at this month (or the
  nearest one with notes); ‹ › and Today move between months, and choosing a day lists its notes
  under the month (otherwise the month's are listed). Published pages show every month that has
  notes, newest first, without buttons.
- **2026-10-16** — Dataview queries (release v0.0.38; `src/dataview.ts`), in the app, the
  standalone version and published sites: ```` ```dataview ```` blocks with `TABLE`, `LIST` and
  `TASK`, `FROM` folders, tags and links, `WHERE`, `SORT`, `GROUP BY`, `FLATTEN`, `LIMIT` and
  Dataview's functions; inline `` `= expressions` ``; and the `` `$= dv.pages(…).where(…).length` ``
  counts, translated rather than run. Results show in reading view, embeds and Live Preview, refresh
  as notes change, and a task ticked in a result is ticked in its note. The app runs queries on the
  server over a per-vault cache that rereads only changed notes; the standalone file runs them in
  the browser; Publish works them out from published notes only and freezes them into the page.
  Checked against a 3,500-note vault: all 489 blocks and 91 of its 92 inline expressions run (the
  other has a stray bracket), median 104 ms to open a note with its results. No note code runs:
  `dataviewjs` and other `$=` JavaScript show as code; CALENDAR isn't supported yet.
- **2026-10-16** — Mermaid diagrams (release v0.0.37; `web/lib/mermaid.ts`), in the app and the
  standalone version, with the syntax other Markdown editors use: a ```` ```mermaid ```` block draws
  in reading view, in embeds, and in Live Preview off the cursor (a click shows the source). It
  follows light and dark, `%%{init}%%` directives work, and `class A internal-link` makes a node
  open the note it names; a diagram that doesn't parse shows the error above its source. Mermaid
  loads only for a note with a diagram (served at `/vendor/mermaid.js`, or packed inside the
  standalone file, now 2.4 MB). Strict mode, sanitised SVG and a shadow root per diagram keep it
  from running script or restyling the app. Published sites show the source, as their pages run
  no script.
- **2026-10-16** — The standalone version is fast on a large folder (release v0.0.36). On a
  folder shaped like a 3,500-note vault, a keystroke took 7.6 s and now takes one frame, opening
  takes 0.5 s instead of 4.9 s, and switching notes is instant instead of 3.8 s. Link lookups
  (`web/lib/links.ts: resolveLocal`) use an index built once per note list instead of scanning
  every note, which speeds up the full app's Live Preview and links too. Typing no longer
  rebuilds the note list unless tags, type or aliases change; notes are read in parallel; the
  preview and search follow just behind typing. `test/ui/standalone.ui.ts` checks a folder that
  size.
- **2026-10-16** — A standalone version (release v0.0.35; `standalone/`, `bun run standalone`): Commonplace as one
  HTML file that edits a folder of Markdown files with no server or account. It reuses the app's
  editor (Live Preview and the other three modes, wikilinks, embeds, tables, properties), the file
  panel, search, tags, backlinks and outline, and ⌘O. Chrome and Edge save to the files as you
  type; Safari and Firefox keep edits in the tab and download them as a zip.
- **2026-10-15** — The review's remaining findings (release v0.0.34, N13). Being added to a
  vault is now an invitation to accept (Join vault / Decline in the sidebar; owners see and cancel
  pending ones), which grants nothing until accepted, and the reply no longer says whether an
  email has an account. Outgoing fetches (weblinks, assistants) connect to the address that was
  checked, so DNS rebinding can't swap in a private one (`src/egress.ts`). The app sends a CSP
  (no inline script), `frame-ancestors 'none'`, Referrer-Policy, nosniff and HSTS. Offline copies
  are kept per person, and someone else signing in on the same browser clears the last person's.
  Only an owner deletes from Trash for good. The Docker image is pinned and runs as non-root.
  In the app: search shows its errors and can't be repopulated after clearing, vault switches
  can't mix vaults' bookmarks, saved searches or types, the links panel resets per note, folders
  and the title work from the keyboard, the quick switcher and command palette use the shared
  dialog (focus trap and return), and the error screen says what to do. Tests wait on conditions
  instead of fixed sleeps, the HEIC test runs everywhere (a fixture), and each suite has its own
  ports so they can run at once.

- **2026-10-15** — Ready for public review (release v0.0.33). A high-level design
  (`docs/ARCHITECTURE.md`: context, components, data model, key flows, security model, decisions),
  `SECURITY.md`, `CONTRIBUTING.md`, `test/README.md` and an MIT licence; a header on every file and
  a comment on every table; dead code removed; the product described in its own words. Fixes from a
  security review: the private-address check sees IPv4 written inside IPv6 (and guards assistants'
  base URLs too); the assistant asks before changing even the open note once a conversation has
  used another vault; sign-in pauses after ten wrong passwords and a new password signs out other
  devices; signup is off unless set, and production without `SETUP_TOKEN` makes one; zip imports
  expand to at most 256 MB and pass the storage guard; only owners can import `publish.json`; MCP
  batches are capped. The rest followed in v0.0.34 (N13, above).

- **2026-10-13** — Publish a vault as a website (release v0.0.32, F18 step 1). Settings →
  Website (owners): the whole vault or chosen folders, `publish: false` to keep a note out, a
  "what will be public" list, Publish, and "Take the site down" with Undo. Pages live at
  `/p/<random slug>/`, unlisted (`noindex`), in one reading theme from the app's tokens, light
  and dark, with a page list and a top-level `index`/`Home`/`README` note as the home page.
  Publish takes a snapshot (`site_pages`, `site_files`), so edits stay private until the next
  Publish, and Settings lists what a republish would add, change or take down. The tests show a
  note left out, its title and its files can't be reached by any URL, that pages run no script,
  and that the pages pass axe on the laptop and iPhone in both themes (which also fixed callout
  title contrast in the app). The choice is `publish.json` at the vault's top level.

- **2026-10-13** — Links by alias and id (release v0.0.31, F9 step 1 in part): a note's
  `aliases` (a list or one string) and AI-XF `id` are other names a link can
  use, so `[[Sam]]` reaches a note with `aliases: [Sam]` in backlinks, the graph, type pages,
  link resolution and the editor. A real title or path still wins. Kept as a generated column
  (`notes.link_names`, from the frontmatter), so the markdown stays the source.

- **2026-10-13** — A short tour (release v0.0.30, first-run welcome): an empty vault's home
  offers "Add a short tour", five ordinary notes in `Tour/` (`src/tour.ts`) that teach
  Commonplace by being used: properties, ⌘O, ⌘K, `/`, links and backlinks, an embed, a typed
  note (with the Person type, added if missing), focus mode and history. Opt-in, once per
  vault, and deleted like any folder.

- **2026-10-13** — Turn into a typed note (release v0.0.29, from Capacities): select text, or
  put the cursor on a line, then ⌘K "Turn into a typed note…" (or ⋮⋮ → "Make it a note of a
  type…"), pick a type, and the text becomes a note of that type with a `[[link]]` left in
  its place; list and to-do markup stay. An existing note of that name is linked rather than
  made twice.

- **2026-10-13** — Writing: history diff, saved searches, focus mode (release v0.0.28).
  **History** shows what restoring a version would change, as a diff against the note now
  ("Restoring brings back 1 line and takes away 2"), or its full text. **Saved searches**:
  Save in the Search panel keeps a search in the sidebar under Bookmarks, run afresh each time
  (a smart folder); per person, like bookmarks (`saved_searches`). **Focus mode** (⌘K "Focus
  mode"): only the text, at reading width, with typewriter scrolling; Escape or Leave focus
  ends it, and it's remembered on the device. Tests: 4 new UI tests, 1 e2e.

- **2026-10-13** — Accessibility (release v0.0.27, part of N12): axe runs in the UI tests on
  the main screens, laptop and iPhone, light and dark, and passes; a new keyboard-only test
  covers find, edit, Settings and back. Fixed: text contrast (`--faint`, `--accent`,
  `--danger` darkened just enough for 4.5:1), accessible names (editor, task checkboxes,
  property inputs, member role), the view switch as a radio group, the palette and quick
  switcher as a combobox with a listbox, a focus trap in every dialog, and focus landing in
  the note's text (below its properties) when it's opened from the keyboard. Also fixed:
  `fuzzyScore`'s "no match" could be outscored by a bonus, so the palette, quick switcher, `/`
  menu and choice dialogs never filtered anything out; and the palette now matches each word in
  any order ("account settings").

- **2026-10-13** — Speed at 10,000 notes (release v0.0.26, part of N12): `bun run bench` builds
  a 10,000-note vault and checks each endpoint against a budget. Fixed what it found: type pages
  (32 s → 13 ms) and the graph (failed → 150 ms) now resolve links with an equality join over
  each note's link names (`notes.linkKeys`) instead of a suffix test against every note; backlinks
  use it too. Imports, GitHub copies and restores refresh Postgres's statistics every 1,000
  notes, and new indexes on lower(path) and lower(title) keep lookups indexed: importing 10,000
  notes went from 61 s to 12 s.

- **2026-10-13** — Backups you can restore (release v0.0.25): `/api/backup` now streams the
  zip a piece at a time (a 472 MB backup peaked at 315 MB of server memory, which had 148 MB at
  rest), and `scripts/restore.ts` restores one into an empty database: notes, files, empty
  folders, history, Trash and members whose accounts exist. A new e2e test restores a backup
  and compares it note for note. Also: the boot-time schema now retries if it deadlocks with a
  server still writing (as the old instance can during a deploy).
- **2026-10-13** — GitHub vaults against real GitHub (release v0.0.24, N11): a scripted trial
  on a real private repo passed every step. Fixed what it found: a pull request GitHub refuses
  after the branch is pushed no longer strands the vault (the branch is recorded first, and
  Open pull request tries again). GitHub's refusals are logged without the token, and push
  errors stay in the dialog.

- **2026-10-12** — N9 storage guard, instead of storage autoscaling (release v0.0.23): the
  database disk stays a fixed 1 GB with autoscaling off on purpose, and the server guards it
  (`src/storage.ts`). At 80% admins see a warning when they open Commonplace; at 90% new notes,
  files, imports, GitHub copies and agents' edits are refused with a 507 that says why, while
  typing in open notes carries on, so the disk never fills (Render suspends a full database).
  Agents and GitHub syncs now keep one version per ten-minute burst rather than one per call,
  each note keeps its newest 100 versions (pruned at boot and every six hours), and a note is
  at most 5 MB however it's written. `DB_DISK_GB` defaults to 1. Tests: 3 new (176 in all).
  Also: the backlog was taken stock of and restructured (finished designs in `docs/design/`,
  this changelog split out, F9 rewritten around F16, a decided order for Next).

- **2026-10-12** — F17 one Settings screen (release v0.0.22): Account and Vault settings are
  now one **Settings** screen (`web/components/Settings.tsx`) with sections Account, This vault,
  AI assistants, Connections (Claude, GitHub, Share from iPhone) and Admin (admins only). On a
  laptop the sections are listed beside the open one; on the iPhone the list comes first and a
  section opens in its place, with a way back. The gear opens This vault, the account button
  Account, and ⌘K has one command per section ("github token", "members", "api key" find them).
  `openSettings()` (`web/lib/settings.ts`) opens it from anywhere: "New vault from GitHub" no
  longer carries its own copy of the connect form but opens Settings → Connections over the
  dialog, which carries on once connected. The rule and a checklist line are in
  [PRINCIPLES.md](PRINCIPLES.md) §2; server messages and docs now say "Settings → …". The audit
  found nothing else to move: the remaining controls (sort, edit or read mode, panels, task
  and graph filters, the AI panel's assistant) change the view, and type definitions are
  markdown. Also fixed: the vault home could say "This vault is empty" for a moment before its
  notes and folders arrived. Tests: 3 new UI tests (62 in all).

- **2026-10-12** — F14 GitHub vaults, all four steps (release v0.0.21):
  - **Copy in:** from the vault picker ("New vault from GitHub…") or ⌘K. Connect a fine-grained
    token (Account → GitHub: checked with GitHub, sealed with `SECRETS_KEY`, shown only as its
    last four characters), then pick a repo, branch and folder; the folder list shows how many
    notes each holds. Only markdown, canvases and attachments come in (not dot-folders), within
    the import limits. It reads through the Trees and Blobs APIs rather than the zipball, so a
    big code repo with a small `docs/` costs only the docs.
  - **The bar and Review changes:** the bar shows the branch, "N notes changed", any clashes and
    the PR's state, on the laptop and the iPhone. Review changes lists notes and files that were
    added, edited, moved (an added file identical to a deleted one) or deleted, each with a diff
    against GitHub (the AI chat's diff, now `web/ui/Diff.tsx`) and Revert.
  - **Pull request:** the form is filled in from the changed notes. Co-authors (others who edited
    them) appear as `Co-authored-by:` lines you can see and remove before sending. The push is
    one commit (blobs, a tree on the base tree, a commit and a ref) and opens the PR. Later edits
    show as "Push N more changes" and land on the same PR. The PR's state is checked at most
    once a minute.
  - **Update from main:** files unchanged here update in place; notes changed on both sides
    merge line by line (`src/merge3.ts`, diff3); real clashes keep your text and wait under "To
    settle" with Keep mine or Take main's (and block pushing until settled). On a pushed branch
    the next push is a merge commit, so the PR shows only your changes. After the PR is merged,
    the update ends the branch.
  - **Cancel the branch:** a confirmation names how many changes go back. Every note returns
    through `overwriteContent` (reason `github-revert`, so its edits stay in history), added
    notes go to Trash, and the pushed branch is deleted unless a PR is open.
  - **Tests:** 9 end-to-end tests against `test/fakeGitHub.ts` (an in-memory git with real blob
    SHAs, which also proves the token is never in a URL), 6 merge unit tests, and 3 browser tests.
  - **Also:** the capture token now defaults to the vault you're in, and the screenshot script
    uses a fresh browser per device and theme.
- **2026-10-12** — F12 step 2, the `+` and `⋮⋮` block handle (release v0.0.20):
  `web/lib/blocks.ts` works out blocks from the syntax tree each time (a list item with its
  children, a heading's line, a paragraph, a table, a code block, a quote or callout).
  `web/lib/blockHandle.ts` draws the handle.
  - **Where it shows:** on a laptop it follows the pointer in the left margin, which is now 52px
    there; reading view matches, so nothing jumps. On the phone just the ⋮⋮ sits by the
    cursor's block.
  - **`+`:** adds a line below (a new item in a list) with the `/` menu open.
  - **⋮⋮ menu:** Turn into… (text, headings, lists, to-do, quote, callout), Colour…, Duplicate,
    Copy link to heading, and Delete with Undo, which puts the text back where it was even if
    the note changed since.
  - **Drag:** moves the whole block with a drop line, reindenting a list item to the level it
    joins and keeping one blank line between paragraphs. A mouse drag starts after 5px, a finger
    after a 400ms press. A move is one change, so one ⌘Z puts it back. It's refused while
    another person's cursor is inside the block.
  - **Shared code:** `menuAt()` in `web/ui/Menu.tsx` opens the shared menu from outside React.
  - **Tests:** 12 unit tests, plus three browser tests: a drag while someone else types, then
    Undo; `+` with Turn into and Delete; a long-press drag on the phone.
- **2026-10-12** — F10 coloured text and highlights (release v0.0.19):
  - **Reading:** every form people's notes carry: Highlightr's `<mark style="background: #…A6;">`
    and `<mark class="hltr-…">` (checked in its source), Editing Toolbar's `<font color>` and
    `<span style="background:">` (checked in its source), hand-written `<span style="color">`,
    and Hilo's `=={red}…==`. They show in reading view and in Live Preview, where the tags hide
    off the cursor's line.
  - **Safety:** the sanitiser still forbids `style`; a hook keeps only `color` and `background`,
    only on span, mark and font, and only plain colour values. A test proves an overlay or
    `url()` can't get through.
  - **Theme-aware:** palette colours (and Highlightr's defaults) are drawn with shades for light
    and dark from tokens.
  - **Writing:** ⌘⇧H, ⌘K → Colour…, or the phone bar's **A** colours the selection (or the word
    at the cursor) as a highlight or text in six colours, or removes colour. It writes
    Highlightr's `<mark style="background">` and `<span style="color">`, which other Markdown
    editors show with no plugin.
- **2026-10-11** — F8 tables cell by cell (release v0.0.18): in Live Preview each cell edits in
  place (its markdown while editing, rendered otherwise); Tab and Shift-Tab move, Enter goes
  down, Tab or Enter at the end adds a row; a bar over the table adds rows and columns either
  side, deletes them, aligns a column and opens the markdown. Every change rewrites the table
  with aligned pipes (wide characters counted, `|` escaped) as one minimal edit, so it merges
  with live typing and one Undo reverses it; what's being typed in a cell is folded into a row or
  column change, never lost. Also: the server's shutdown flush is capped at 10 s (Render kills a
  slow process at 30 s), and the browser tests restart headless Chrome every 20 pages, which
  stops painting after forty-odd in one run.
- **2026-10-11** — Weblinks as notes (release v0.0.17, from Capacities): a link shared from the
  iPhone, or saved with ⌘K → Save a web link, becomes a Weblink note (a starter type, added on
  first use) with the page's Open Graph title, description, site and picture (saved as an
  attachment), and the inbox to-do links to it. The address kept is where the link leads after
  redirects, and saving it again finds the same note. Safe fetching (`src/weblinks.ts`): http(s)
  on ports 80/443 only; private, loopback, link-local (cloud metadata), CGNAT and unique-local
  addresses refused, re-checked at every redirect; 8 s, 1.5 MB HTML, 5 MB picture. Checked live:
  BBC News and GitHub save with pictures; 169.254.169.254 and 10.0.0.1 are refused.
- **2026-10-11** — Small wins (release v0.0.16):
  - **Tasks:** every `- [ ]` in the vault (not in code or frontmatter), open, done or all, by
    note or by due date (`📅 YYYY-MM-DD`, with overdue in red); ticking one ticks its line,
    merged with typing, and refuses if the line has changed.
  - **Unlinked mentions:** notes that say a note's title as a whole word, outside links and
    code, with one-click Link that keeps the words written (`[[Boiler|boiler]]`). After
    Capacities' "related content".
  - **Bookmarks (F7):** per person, from ⋯ or ⌘K, at the top of the sidebar beside Tasks.
  - **Sorting (F7):** the file tree sorts by name, last changed or newest.
  - **Create as a type:** following a link to a missing note asks "A note, or a Person…" when
    the vault has types.
- **2026-10-11** — F16 step 6, the AI organiser knows types (release v0.0.15):
  - **New tools** (also on MCP): `list_types`; `set_type`, which checks choices against the
    type's options and requires links to be `[[wikilinks]]`; `create_type`; and `merge_notes`,
    which folds the duplicate's text and missing properties in, relinks every note, and sends
    the duplicate to Trash. Each previews its change.
  - **Approval:** typing the open note applies at once; anything else waits for approval.
  - **Instructions:** the assistant's instructions list the vault's types and properties, with
    rules not to invent values and to leave a property out when the note doesn't say.
  - **Tried on relaxAI's DeepSeek-V4-Pro:** asked to file a six-note inbox, it read each note,
    proposed Dune as a Book (author, Read, rating 5), Sam as a Person (Trade, phone) and Shah
    Interiors as an Organisation, and suggested a Recipe type for the three bakes, all waiting
    for approval; £0.012.
- **2026-10-11** — F2 notes inside notes, with F16 step 5 link cards (release v0.0.14):
  - **Embeds:** `![[Note]]` shows the note, and `![[Note#Heading]]` just that section, in a framed
    box whose title opens it, in Live Preview (a block widget; click it to edit the line) and in
    reading view. They nest three deep; a loop says "Already shown above"; a missing note or
    heading says so. Tasks inside an embed are shown, not ticked.
  - **Link cards:** a `[[link]]` alone on its line, to a typed note, shows the type's icon and
    colour, the title and up to three of its properties. Inline links and untyped notes stay
    links. A type can turn cards off (`cards: false`, a checkbox in the type editor).
  - **AI:** `split_note` now leaves an embed, so the original still reads in full.
  - **Fixed:** after six full page loads, the seventh could stall, because the back/forward
    cache kept event streams open and used up the browser's six connections to the site. Streams
    now close on `pagehide`, and a restored page reloads.
- **2026-10-11** — F4 works offline on the iPhone (release v0.0.13):
  - **The app opens with no signal:** a service worker (`web/sw.js`) is network first for
    everything, with a cached copy of the app and the reads it needs to start (session, vaults,
    note lists, note metadata, types, pictures). It never caches writes, the event stream, AI,
    search or exports.
  - **Notes open and take edits offline:** every opened note keeps its Yjs state on the device
    (`y-indexeddb`, the 200 most recent), and is editable as soon as that copy loads, server or
    not. Edits merge when the socket reconnects.
  - **Copies can't merge with the wrong note:** they're named with this database's `instance`
    id (`server_info`), so a replaced database never merges with them.
  - "You're offline" and "Back online" toasts, and an Offline badge in the sidebar.
  - Signing out forgets the copies and the cached reads.
  - Tested by stopping the server: the app opened from the device, took an edit, kept it across a
    reload, and synced it once the server came back, with no duplicated text.
  - Not yet: creating, renaming or moving notes offline (they say the server can't be reached).
- **2026-10-11** — F16 type editor and starter types (release v0.0.12):
  - **Type editor:** a type's own note opens with a form: icon, colour, and its properties (name,
    kind, choices for a Choice, target type and "more than one" for a link), reordered or removed
    with Undo. Each change saves on its own and merges with live typing (`PUT …/types/:name`),
    keeping the template and any other keys. Renaming a property offers to rename it in the
    notes that have it.
  - **Renaming a type** (`POST …/rename`) carries every note's `type:`, other types' links to it,
    and its saved views with it.
  - **Starters:** New type offers Person, Organisation, Meeting, Project, Book and Idea, each with
    sensible properties and a template. Adding one also adds the starters its links need.
- **2026-10-11** — F16 types, steps 1–4 (release v0.0.11), after Capacities:
  - **Format:** a type is a note in `Types/` (properties, icon, colour, and its body as the
    template); a note is typed by `type:` in any common form; relations are wikilinks in
    properties, so they're ordinary links. `notes.type_name` is a generated, indexed column.
  - **Sidebar and chip:** a Types section above Folders (with types notes use but nobody has
    defined yet, to "Define it"). A chip above each title opens the type's page or changes the
    type, keeping every property.
  - **Properties panel:** shows the type's properties even when empty, with a menu for selects, a
    picker of the right type's notes for relations, and a type menu.
  - **Type pages:** table, cards or list; filter, sort, group; Recent, Untagged and No backlinks;
    cells set properties live-safe (`PATCH …/properties`); "New Person" uses the template; views
    are saved as `Types/Person.base` (a subset of the `.base` format) and export with the vault.
  - **Relations from the other side:** backlinks grouped by property ("As attendees").
  - **Days thread themselves:** a daily note lists what was made and changed that day, and every
    note links to the day it was made.
  - Lists by default on a phone.
- **2026-10-11** — F5 semantic search with relaxAI (release v0.0.10): `EMBEDDING_PROVIDER=relaxai`
  embeds with `Mistral-7b-embedding` (UK datacentre, £0.20/M), cut from 4096 to 1024 dims and
  renormalised (Longview's measurement, re-checked here: same best match at both widths).
  relaxAI's similarities are bunched, so its search floor is 0.6 *and* within 0.04 of the best
  hit, and Related needs 0.75. Measured on a real vault with the live API: meaning-only queries
  ("keeping the house warm", "travel plans") found the right note, and Related paired Boiler
  with Central heating service, not with Pancakes. Search and Related only compare vectors from
  the current provider, so results stay right while a switch re-embeds. Chose relaxAI over the
  planned Voyage to keep everything UK-hosted, as in Longview.
- **2026-10-11** — AI costs in £ and a daily £ limit (release v0.0.9), for every provider:
  `src/prices.ts` holds list prices checked 2026-10-11 (relaxAI in £; Anthropic and OpenAI in $
  at 0.75), counting prompt-cache reads at a tenth and writes at 1.25×. Each assistant has a
  price (the list price, or its own) and a daily limit (£1 by default); every model call is
  recorded in `ai_usage` and the limit is checked before each one, so a turn stops cleanly when
  it's reached and nothing more goes to the provider until the next day (London time) or the
  limit is raised. A limit needs a price, so unknown models must be given one. The cost line
  shows £; it turns amber at 80% of the limit. OpenAI's default model moved to gpt-6.1-sol.
- **2026-10-11** — relaxAI as a named provider (release v0.0.8), as Longview uses it: Civo's UK
  datacentre, OpenAI-compatible, default DeepSeek-V4-Pro (Nemotron-3-Super and
  DeepSeek-V41-Flash offered). 32k max_tokens for its reasoning models; conversation cost shown
  in £ from Longview's price table. Checked against the live API on 2026-10-11: streamed tool
  calls and tool-result round trips work on all four chat models; Kimi-K26 still answers but is
  no longer listed.
- **2026-10-11** — F13 bring your own AI (release v0.0.7): `/boyai` (or ⌘K, Account → AI
  assistants) adds an assistant with your own key: Anthropic, OpenAI, or any OpenAI-compatible
  base URL. Keys sealed with AES-256-GCM under `SECRETS_KEY`, never returned or shared, sent only
  in headers. **`@name`** in a note opens the chat under that line (a bottom sheet on the
  iPhone); ✓ keeps it as a folded `> [!ai]-` callout, ✗ discards. **⌘J** (or the side panel's
  AI tab, opened with F15's top-right toggle) is a conversation that follows you between notes;
  ✓ saves it to `AI/`. Librarian, author and organiser: new tools `rewrite_note`,
  `set_properties`, `move_note`, `split_note` (also on MCP). Changes to the open note apply live
  (merged with typing, kept in Version history); anything else returns as a pending change with
  a line diff to **Apply** or **Discard**, and every applied change gets Undo. It drives the app
  through the command list (`open_note`, `run_app_command`, Go and View commands only). Streams
  over SSE, stateless on the server; 12 model calls per turn at most; token counts shown
  (prices aren't, since they change). Tested end to end with a fake provider
  (`test/fakeAi.ts`). Not done from the plan: the assistant's own cursor colour in the note.
- **2026-10-11** — F15 sidebar toggle (release v0.0.6): the ▯| button at the top left of every
  screen shows and hides the file panel, and |▯ at the top right the links panel; both slide
  (the column widths are registered CSS properties, so they animate and the note widens
  smoothly), are remembered per laptop (`cp:left`, `cp:right`), and leave the tab order when
  hidden. **⌘\\** and "Show or hide the file panel" in ⌘K; search and tag clicks open it
  first. On the phone the same icon opens the drawer. `web/ui/PanelToggle.tsx`.
- **2026-10-11** — Milestone B, L1 MCP server (release v0.0.5): `POST /mcp` (Streamable HTTP,
  stateless JSON) with personal MCP tokens (`cpm_…`, read-only or read and write, revocable,
  bearer only); tools `list_vaults`, `search_notes`, `read_note`, `list_notes`, `list_tags`,
  `create_note`, `append_to_note`, `edit_note`, defined once in `src/tools.ts` for F13 to reuse.
  Runs as the user with their roles; every write saves the previous text as a version and merges
  with live typing. Account → Connect Claude; `docs/MCP.md`. Tested with the official MCP SDK
  client. Fixed on the way: a refused write left an unhandled rejection that crashed the server.
- **2026-10-11** — Milestone A, a daily driver (release v0.0.4):
  - **F6 Move to…** for notes and folders (`chooseDialog`), sharing one move-with-Undo path
    with dragging (`web/lib/moving.ts`).
  - **F3 Templates** (`Templates/`, `{{title}}`, `{{date}}`, `{{time}}`, `{{date:FORMAT}}`):
    Insert template… merges properties into the note's own; New note from template; Today
    uses `Templates/Daily.md`; daily notes get ‹ › and a month calendar in the side panel.
  - **One command list** (`web/lib/commands.ts`) behind the **⌘K palette**, the note's ⋯ menu,
    and the editor's **`/` menu** (F12 step 1: blocks, callout, table, code, divider, link,
    tag, date, picture, template, property; not in code, frontmatter or URLs). ⌘O stays the
    note switcher.
- **2026-10-11** — Quick capture from the iPhone (from the brainstorm): an Apple Shortcut in the
  share sheet posts links, text and photos to `POST /api/capture` with a per-person capture token
  (hashed, revocable, `Authorization: Bearer` only); they land as to-dos in an inbox note,
  appended through the live room so they never undo typing. Photos are converted server-side in
  a child process (HEIC → JPEG, 2048 px, EXIF upright; size-capped for the 512 MB instance).
  Account → Share from iPhone makes tokens and shows the steps; `docs/IPHONE-SHORTCUT.md`.
  Principle §10 (built to become iOS and desktop apps) and L8 added. Shortcut steps still to be
  checked on a real phone.
- **2026-10-11** — N10 one design language (`4da1fad`, release v0.0.2; v0.0.1 is the rollback
  point before it): shared `web/ui/` kit (Modal, Menu as popover or phone action sheet, the
  app's own confirm, prompt and Undo toasts) replacing all 25 browser dialogs; Undo instead of
  confirms for Trash, empty folders, members and version restore; `web/styles/` split per area
  on tokens (type scale, radii, motion with reduced-motion, layers, focus ring, tap size);
  44 px phone targets, folder ⋯ menus, one Edit/Read toggle on the phone. Enforced by
  `test/design.test.ts`; `bun run screens` for visual checks. Spacing is on a 4 px grid by
  convention but not yet tokenised.
- **2026-10-10** — F1 edit properties in place: text, number, date, checkbox and list (pills)
  values, add with a type, rename, remove, Edit YAML, and **⋯ → Add property** for notes with no
  frontmatter. Each edit rewrites only that property's lines (`web/lib/frontmatter.ts`), so
  comments and formatting elsewhere survive and edits merge with live typing. 5 browser tests,
  6 unit tests.
- **2026-10-10** — N8 iPhone photos (library and camera) upload as JPEG, checked on a real phone.
- **2026-10-10** — N1 Trash: deleted notes keep their history for 30 days and can be restored;
  live edits are flushed first. N2 photos shrink to 2048 px JPEG in the browser; admin page shows
  storage. N3 off-site backup: bearer-token `/api/backup` and a daily GitHub Action (Render's own
  PITR is 3 days on Hobby; exports kept 7). N4 `bun run test:ui` (13 headless-Chromium tests);
  it found that Live Preview links stayed "unresolved" until the note list loaded, now fixed.
  N5 plain-text outline. N6 vault home with only folders. N7 `render.yaml` drift documented,
  `SETUP_TOKEN` cleared.
- **2026-10-10** — Postgres 17 → 18 (L5): local Docker on `pgvector/pgvector:pg18`; production
  upgraded in place on Render, now Postgres 18.6 with pgvector 0.8.6, confirmed by the boot log.
  Failed live saves now retry instead of dropping unsaved edits (`ae68cb0`)
- **2026-10-10** — Drag and drop notes and folders, with mouse and long-press touch (`c01fff3`)
- **2026-10-10** — New folder button; empty folders persist and round-trip through zip (`660ab5d`)
- **2026-10-10** — Simultaneous creates return 409, not 500 (`74abddb`)
- **2026-10-10** — Live Preview renders frontmatter and tables; picture picker (`6b74b54`)
- **2026-10-10** — Live Preview and Source mode (`d446204`)
- **2026-10-10** — Setup token for the first admin; deployed to Render (`158af13`)

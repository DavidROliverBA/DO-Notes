# Backlog

What to work on next in DO Notes (code name `commonplace`). Each item says why it matters, what "done" looks like, and
where the evidence is (a file and line, a commit, or something observed). Decisions already made
are recorded at the bottom, so they don't get re-argued.

Every item is judged against [PRINCIPLES.md](PRINCIPLES.md) (easy to use, one design language,
style and grace); its "done when" includes that checklist.

Sizes are rough: **S** an evening, **M** a few days, **L** a week or more.

Add new ideas under **Ideas** in a line or two; promote them to **Next** once it's clear what
done looks like. Finished items go to [CHANGELOG.md](CHANGELOG.md), and a finished item's
design moves to [design/](design/) (F12, F14, F16, F17, F19, F21, F22, F23, F24, F25, F26, F28 so far).

**Contents**

- [Now: risks and rough edges](#now-risks-and-rough-edges)
- [Next: in this order](#next-in-this-order)
- [Later](#later)
- [Ideas](#ideas)
- [Decided against](#decided-against)

---

## Now: risks and rough edges

Things that could lose data, stop the service, or that are visibly wrong today. These come
before features.

- **N13 — Use what was built but never tried for real (S, David).** Each of these passed its
  tests but hasn't been used on a real device or with a real model:
  - a collection's own assistant setup (instructions, memory, skills, whole-folder reading;
    v0.0.82) on a real book with a real model;
  - folders on the device (v0.0.80): the Mac's folder picker and reopening after a restart, and
    an iCloud Drive folder on the iPhone;
  - the Mac's Help menu (v0.0.81);
  - the phone review's layout with the keyboard up (v0.0.79);
  - the Safari clipper on the iPhone, and bringing in cards from Recall (v0.0.75).

  **Done when** each has been used once and what went wrong is fixed or listed here.
- **N14 — Browser tests that fail now and then (S).** v0.0.83 fixed six, 2026-11-23 and 24 more,
  and 2026-11-25 two with a known cause: "Siri's links (L8 step 5)" (the app could stay on `/`
  after a find with no match) and "own kinds of relationship (F31)" (the test chose Add
  relationship before the note's text had arrived, when it does nothing). Still without a cause,
  each seen once on CI before 2026-11-15: "writing blocks (F28) > Live Preview…" and "small wins >
  following a link to a missing note…"; the two-page board drag can miss its wait under heavy
  load, and the drag of a note from the file panel onto a board missed once in ten local runs
  (2026-11-25; steadied, cause not proven). Locally, headless Chrome died once in the middle of a boards test (2026-11-25); the tests
  now start another, so only that test fails.
  On 2026-11-27 two folder tests (F22) failed on GitHub, once each, and passed when run again:
  a file written just before a sync wasn't seen as changed.
  **Done when** main's CI passes ten runs in a row without a re-run.

---

## Next: in this order

**Decided 2026-11-15.** The order of 2026-11-01 (get it into hands, be nudged, capture from
anywhere, share and talk, trust, then place notes by relationships: F35 to F42, with the
[gap analysis](GAP-ANALYSIS.md) behind it) is finished except TestFlight, and is in the
CHANGELOG, as are the map and explorer's six follow-ups (built as v0.0.84, merged in v0.0.92). What's next:

1. **TestFlight (S, L8)** — the iPhone and Mac apps install from an invitation and update
   themselves, so the family can have them too. David creates the App Store Connect record with a
   name of its own, such as *DO Notes by David Oliver* (the home screen still says DO Notes;
   "DoNotes" is taken, see *The name* below), bundle id `com.davidroliver.commonplace`; then
   `ios/testflight.sh`.
2. **L9 Local and Library**, steps 1 and 2 first (a first run with no server, and nothing
   leaving the device, shown and tested).

**Waiting until there's a reason:** the rest of F20 (once real collections show what repeats);
F18 steps 3–4 (themes and extras for published sites); F33 steps 3 and 5 (any OAuth service,
an admin policy); imports from Notion, Apple Notes and Confluence; email in; drawing and
handwriting; L4, L6 and L7 (more than one server); Android and Windows apps.

**The name (decided 2026-11-02): DO Notes** (David Oliver's initials; "Skein" was hard to say),
shown everywhere people look; a work edition would get its own name. Code names stay
`commonplace`, and the ball-of-thread icon stays. **Trademark check, 2026-11-02** (a first look,
not legal clearance): no live mark for DO NOTES, DONOTES or DO NOTE in classes 9 or 42 in the US
listings; the UK register (which includes EU-derived and international marks) has only "Do you
Note?" (UK00913228416, class 9, dead). Dead: IFTTT's DO NOTE (US, classes 9 and 42, abandoned
2016). In use but not registered: **DoNotes: AI Note Taking app** (Vybe Tech, App Store) and
"DoNote" in Focus Studios' Echo AI. Fine for a free, open-source project and TestFlight; a
public App Store release would need another listing name. Still to run: the UK register for
`DONOTES` and `DONOTE`.

### F20 — Vault types and setup: who it's for, where it's kept, what's switched on

**The slim part is done** (v0.0.54): Setup at the top of Settings → This collection (where it's
kept, people, home, starter types), the five sets below as **starter-type sets** (15 new starter
types), a home collection per person (Share from iPhone's "Home collection" token follows it), and
the collection menu grouped by where each is kept. **Still to do**, when a few collections show
what repeats: the presets themselves (`kind`, `setup` jsonb), Features switches, Change type, Save
as a new type, Close the programme, the assistant knowing the type, and the People rules.

**Size** M · **Evidence** a vault today is a name, members and an optional GitHub repo
(`db/schema.sql` `vaults`); every vault starts the same and every feature shows everywhere.
Decided 2026-10-25.

A vault's **setup** is four choices, all in one place, Settings → This vault → **Setup**:

1. **People:** just me, or invited people (owner, editor, viewer as now).
2. **Where it's kept:** cloud (the server's database), cloud + GitHub, or a Mac vault (F22).
3. **Features:** journal (F24), website, AI assistant, search by meaning, and the timeline's date
   rules (F21).
4. **Starter types:** type notes added for the vault's kind, ordinary notes that can be removed.

A **vault type** is a named preset of those four. A preset, not a mode: choosing one fills in the
setup, and every choice stays changeable. Built in:

| | Personal | Household | Programme | Department | Reference |
|---|---|---|---|---|---|
| **For** | You alone | A few people sharing a home's notes | Work with a start and an end | A team's long-running knowledge | Material to read and publish |
| **Starter types** | Person, Book, Idea | Person, Home, Appointment, Document | Project, Meeting, Decision, Risk, Action, Stakeholder, Milestone | Team, Person, Process, Policy, Service, Meeting | Article, Topic, Source |
| **People** | Just me | Invited | Invited | Invited, many viewers | Invited, many viewers |
| **Journal** | On | Off | Off | Off | Off |
| **Website** | Off | Off | Off | Off | On |
| **Timeline dates** | Daily notes | Appointments, documents | Milestones, meetings, decisions, within start and end dates | Meetings | When made |

- **Change type** at any time: the new preset applies to the choices you haven't changed
  yourself; missing starter types are added; nothing is removed.
- **Save as a new type** keeps a setup as your own type (for example "Client engagement"),
  private to you. Shown with the built-in ones when making a vault.
- **Programme: Close the programme.** Everyone keeps read access; it drops to the bottom of the
  switcher. Reopen puts it back.
- **The switcher groups vaults** by where they're kept and their type, each with its icon.
- **A home vault:** one vault marked home, where Share from iPhone, quick journal entries and
  "copy to my notes" go unless you choose otherwise.
- **The assistant knows the vault's type**, so it can offer what fits (a RAID summary in a
  Programme, "reflect on this week" in Personal). Same tools as now.
- **Stored on the vault** (additive columns: `kind`, `setup` jsonb), never in a note, so notes stay
  plain Markdown; the export's `vault` record carries it, and import restores it.
- People: going from invited to just me means removing the others, with a warning; a Personal
  vault asks "this is a personal vault, invite anyway?" rather than refusing.

**Done when** a vault can be made from each built-in type and from a saved one, its type changed
and customised in Setup, the switcher groups vaults, the home vault receives shares, and it works
on the laptop and the iPhone in both themes. Help: a new page, `vaults.md`.

### F18 — Publish a vault to the web: a site builder with themes and features to switch on

**Size** L, in four steps that each ship on their own · **Evidence** nothing is public today;
it takes over the old L2 (share one note by link): publishing one note is a site of one. Hosted publishing services are the model to
beat: a whole vault as a site, each note its own page, with links, graph and search.

Turn a whole vault (or chosen folders) into a **website**: each note is its own page at a
readable address (`/p/<site>/<note-path>`), `[[wikilinks]]` become links between pages, and
pictures come along. It's built with a **builder**: pick a theme, then switch each feature on or
off and customise it, with a live preview beside the controls, before anything goes public.

**What's chosen in the builder:**
- **What's published:** the whole vault, or folders, with a `publish: false` property to keep any
  note out. Links to notes that aren't published show as plain text, never as a dead link or a
  leak of the title. A "what will be public" list to check before the first publish.
- **Theme:** a few to start (for example a clean reading theme, a notebook, a wiki or docs
  layout, a minimal blog), each a set of design tokens, so they stay in the design language.
  Customise: accent colour, fonts from the type scale, site title, logo, home page note.
- **Features, each on or off:** navigation sidebar (folder tree), table of contents, backlinks,
  hover previews, tags pages, search, graph, light and dark switch, "last updated" dates, an RSS
  feed for a folder, reading time. Some have options of their own (graph: local or whole site).
- **Who can see it:** public, or unlisted (not indexed by search engines; the default), with a
  site password as a later option.

**How it's served (decided 2026-10-12):** by this server, from a **snapshot taken when you
press Publish**: the chosen notes and pictures are rendered and stored as they were, so edits
stay private until you publish again. The builder shows "N notes changed since you published"
and what a republish would add, change or take down.
Members' emails, other people's private vaults, comments, history and properties marked
private are never in a page. The builder sits under Settings → This vault (F17).

**Site settings are a file in the vault (decided 2026-10-12):** `publish.json` at the vault's
top level holds the theme, features, options and what's included. The builder edits it; it
goes out with an export, comes back with an import, and in a GitHub vault (F14) it's committed
like any other file. The snapshot records which version of it was published.

**Steps** (step 1 done 2026-10-13, v0.0.32: `src/publish.ts`, Settings → Website; see the
CHANGELOG):
1. ~~Publish a vault with one theme: choose folders, exclude notes, unlisted link, unpublish.~~
   Still to do from step 1's list: properties marked private (pages show no properties yet), and
   a "publish this note" toggle in the note's ⋯ menu.
2. ~~The builder: feature toggles with the live preview.~~ Done 2026-10-18, v0.0.43: page list,
   contents, backlinks, tag pages, last updated, reading time, light and dark switch. Hover
   previews need script, which pages don't run, so they're left out; search, graph and RSS are
   step 4.
3. Themes and customisation (colours, fonts, logo, home page).
4. Extras: search, graph, RSS, and a **custom domain as an option (decided 2026-10-12)**: you
   enter a domain such as `notes.example.com`, the builder shows the DNS record to add, the
   domain is added to the hosting service (by its API, or a step the admin does), and requests
   for that host are served the site. Without one, the site lives at `/p/<site>/`.

**Open question:** whether a custom domain can be added through the host's API with the
service's key, or must stay a manual admin step (the host issues the certificate either way).

**Done when** each step works on the laptop and the iPhone in both themes, the published pages
pass the accessibility checks in [PRINCIPLES.md](PRINCIPLES.md), and a test proves an excluded
note, its title and its attachments can't be reached by any URL.

### F33 — Connections: connect any service that meets the bar, with guidance

**Size** L, in six steps · **Evidence** asked for 2026-11-01, after F30 connected Longview and
Recall by hand · **Design** [design/F33.md](design/F33.md) (agreed 2026-11-01) · **Step 1 built 2026-11-01** (the core, Longview and Recall as presets, Review; see the CHANGELOG)

One connections manager for any MCP service that meets a stated bar (Streamable HTTP, a public
`https` address or the same Mac on the kit, OAuth with PKCE, a token, or no sign-in past a
warning), connected through a guided dialog: the address, what was found, signing in, choosing
its tools, a test. **Read-only** (decided 2026-11-01): tools that change things are never
offered. Read tools follow the web's send-out rule, for the assistant and in a **From your
connections** side-panel section (which sends only the note's title and type, once turned on).
A change to a service's tools holds it until reviewed. Longview and Recall become presets.
Everyone may add connections. Never offered over Commonplace's MCP server. Six steps.

### F30 — Longview as a connection: its knowledge base in the assistant, read-only

**Size** M for steps 1–2; steps 3–4 after F9 · **Evidence** asked for 2026-10-31; the overlap
measured that day (Longview's ideas inbox, I9: of ~20 news stories in 68 AI-tagged Recall cards,
9 were already in Longview, four by the same URL); Longview's read-scoped tokens
(`MCP_READ_TOKENS`, Longview backlog N11); the existing connection pattern (`src/web.ts`,
`user_search`, `src/secrets.ts`, `src/egress.ts`)

Longview is a memory of the AI world: events, entities, trends, all cited. Commonplace is where
personal notes about that world live. Today the only join is an AI client connected to both MCP
servers at once (L6 option A). Wanted: Longview as a connection in Commonplace, so the in-app
assistant can answer from it and a note can show what Longview knows about the things it mentions.

**Read-only by design.** The token is one of Longview's read tokens, so the tools that change
Longview (`save_url`, the source editors, candidate writes) aren't even offered to it. Nothing
in Commonplace can change Longview until step 4, which is a separate opt-in.

1. ~~**The connection (S)**~~ and 2. ~~**Longview tools for the in-app assistant (M)**~~ —
   built 2026-11-01 with Recall alongside (see the CHANGELOG and ARCHITECTURE: `src/outside.ts`):
   Settings → Connections → Longview (address and read token, write tokens refused) and Recall
   (OAuth, `kb:read`), and `longview_*` / `recall_*` tools for the in-app assistant only.
3. ~~**"In Longview" in the side panel**~~ — done 2026-11-01 as F33 step 4 (any connection, Longview included). **Was:** for the open note, the Longview events
   about the entities it names. `[[longview-ai/<id>]]` references (AI-XF namespaces, F9) open
   the event on Longview's search page.
4. ~~**Send to Longview (S, opt-in)**~~ — done 2026-11-02 (`src/sendLongview.ts`). **Was:** on a Weblink note, send its URL to Longview's `save_url`.
   Only the public URL goes, never the note. Needs a write token, kept as a second, separate
   credential, so a read-only connection stays read-only.

**Not now:** a general "connect any MCP server" connection. Recall came second (2026-11-01) and
fits the same small client, but each server's tools are still chosen and reviewed by hand
(`src/outside.ts`): an arbitrary server means trusting tools nobody has reviewed.

**Done when** a person connects Longview with a read token, the assistant answers "what does
Longview have on Gemini 4 Carbon?" with cited events, a write tool isn't available on that
connection, the token never reaches the browser or a log, and disconnecting removes it.

---

## Later

### L4 — More than one server instance

**Size** L · **Evidence** rooms and event streams live in server memory (`src/collab.ts`,
`src/events.ts`); `render.yaml` pins one instance

Only needed if one instance stops being enough. It needs a shared channel (Postgres
`LISTEN/NOTIFY` or Redis) for Yjs updates and events, plus sticky sessions or per-note routing.

### L6 — Federating several Commonplace instances: investigate and decide

**Size** S to decide; the work that follows is mostly F9 (the MCP server, once L1, shipped in v0.0.5) · **Evidence** AI-XF v0.5 §9
(namespaces, `namespace/id` references, `federation.ai-xf.yaml`, §9.8 serving a federation over
MCP); Longview's federate mode (`longview/docs/AI-XF.md`, pinned bundles, trust not inherited);
one instance already holds many vaults with per-vault roles (`src/vaults.ts`)

**Why more than one instance at all.** Within one household or team, separate vaults in one
instance already give separate spaces and permissions. Separate instances only make sense across
an ownership or trust boundary: a personal instance and a work one that must stay on work
infrastructure, or two families sharing selected notes. Federation should respect that
boundary, not erase it.

| Option | What it gives | Cost and risk | Provisional verdict |
|---|---|---|---|
| **A. Agent-level, over MCP** — each instance runs its own MCP server (`/mcp`, built); an AI client connects to several | Claude can search, read and answer across instances in one conversation | Small: the MCP server exists, so this needs only the spike below. No server-to-server trust: each instance keeps its own auth and data never moves | **Do it first.** It's the cheapest way to get the main benefit, and the safest for work data |
| **B. App-level, over AI-XF** — an instance subscribes to another's published bundle (read-only, refreshed on a schedule, under its namespace) | Cross-instance search, `[[ns/id]]` links and backlinks in the Commonplace UI | Medium: F9 steps 3–4 plus a subscription, refresh, and display of foreign notes as read-only. Copies the other side's data, so only for what its owner chose to publish | **Do after F9**, if A proves the need |
| **C. Server-to-server over MCP** — one instance calls another's MCP tools | Live cross-instance queries from the app | MCP is designed for AI clients calling tools, not app-to-app data access; it adds a protocol hop with no gain over B's HTTPS + bearer token | **No.** Use AI-XF over HTTPS for app-to-app |
| **D. Live multi-master sync** — vaults replicated between instances, edits merged | One vault editable in two places | Large: cross-server identity, auth, Yjs sync across servers, conflict and deletion semantics. Little gain over sharing a vault in one instance | **No** |

**Questions the investigation must answer:**
- Is there a real second instance? If every use is one household, this stays shelved, and
  multiple vaults are the answer.
- For A: does one MCP server per instance (with per-user bearer tokens) work well enough in
  Claude Code and claude.ai with two or three connected at once? Measure on a real question that
  spans both.
- For B: what does a publisher choose to share (a vault, a folder, a tag), and how is that kept
  from leaking private notes? AI-XF §7.5 withheld markers apply.
- Trust: a federated note must show where it came from and must not inherit the other side's
  verification (AI-XF §7.3a, §9.4).

**Done when** the conclusion (adopt A, A then B, or shelve) is written here with the evidence
from a spike: two local instances, one MCP server each, and one question answered across both.

### L7 — Scaling and high availability

**Size** S to decide · **Evidence** the comparison of 2026-10-11 (Render and Supabase pricing
and Postgres docs); the move to Railway on 2026-11-06

**Where DO Notes is today:** one web service and one Postgres 18 with pgvector on Railway
(since 2026-11-06; it measured faster than Render and costs about $5 a month against $13), with
the daily GitHub backup (N3). `render.yaml` stays in the repo as one way to deploy your own.

**The real limit is the app, not the database.** DO Notes runs as one server because live
editing keeps open notes in memory (L4). High availability on the database alone doesn't make
the app highly available; if the one web server is down, so is DO Notes. Do L4 first if uptime
ever matters, and database HA alongside it.

**Decided:** not Supabase (2026-10-11, see *Decided against*: DO Notes uses none of its bundle,
and its three-node HA was in alpha), and Railway over Render (2026-11-06).

**Still open:** a named trigger (users, data size, an outage) for a standby database, done
together with L4, and what Railway offers for one, which hasn't been looked at. Until then,
stay as is.

### L8 — DO Notes as an iPhone app and a desktop app

**Size** L · **Evidence** PRINCIPLES.md §10; the capture Shortcut (2026-10-11) is the first
non-browser client; Safari can't receive shares (WebKit bug 194593)

Wrap the same web client rather than rewrite it: a **native Swift** shell for iOS (`ios/`;
Capacitor decided against, below) and **Tauri** for macOS and Windows.

1. ~~**iOS app (M)**~~ — built 2026-10-31 (see the CHANGELOG and ARCHITECTURE §7.12): the web
   client in a `WKWebView`, the share extension (links, text, photos), the icon, deep links
   and universal links. On David's iPhone (paid team, 2026-11-01), `APPLE_APP_IDS` set on
   the server, passkeys working in it. **Still to do:** TestFlight, and files other than photos in
   the share sheet.
2. ~~**Offline in the app (S)**~~ — checked on David's iPhone 2026-11-01 (N12): open, edit
   and merge offline all work. **Was:** the server's domain is app-bound, so the service worker runs;
   check offline open, edit and merge on the real iPhone (N12's 3b).
3. **Desktop app (M):** the Mac app is built (2026-11-01), as a native Swift app instead of
   Tauri (`ios/Mac/`, sharing the iPhone app's code; see the CHANGELOG): windows and tabs,
   menus, Settings for the server (cloud, kit or another), open at login, a share extension.
   **Still to do:** dragging files onto the Dock icon, and Windows (Tauri, if ever). A signed
   and notarised build to give to others was done 2026-11-04 (`ios/mac-release.sh`); it doesn't
   update itself yet.
4. **Device tokens (S):** the app makes and drops its own capture token ("iPhone app") at sign-in
   and sign-out; still to do, a full-scope device token if the app ever needs to work without
   the web's cookie.
5. **Siri and Shortcuts (S each):** ~~**Save to Commonplace**~~ built 2026-11-01 (an App
   Intent in `ios/Intents/`, on the iPhone and the Mac: what you say goes to the Inbox). ~~**Open a
   note**~~ and ~~**Ask DO Notes**~~ built 2026-11-02: both open the app (commonplace://find and
   commonplace://ask), so they need no token beyond the app's sign-in. **Not done, on purpose:**
   an answer Siri reads out without opening the app, which would need a token that can read
   notes and run the assistant from outside the app.

**Done when** the iPhone app is on TestFlight with a share extension that saves into the
inbox, the desktop app runs on macOS, both sign in with revocable device tokens, and neither
needed a feature the web app doesn't have.

### L9 — Two ways to run DO Notes: Local (never a server) and Library (the server)

**Size** L · **Evidence** David, 2026-11-15; folders on the device (v0.0.80, ARCHITECTURE §7.14)
already open a folder with no server, but the apps still start at the server's sign-in, and the
folders view is the smaller standalone client (no AI, history, sharing, Review or reminders)

Make the split plain, in the apps and in the words used for it:

- **Local:** the Mac and iPhone apps on their own. Notes are Markdown files in folders on the
  device or in iCloud Drive. No account, no sign-in, and no request leaves the device unless the
  person turns one on (an AI provider with their own key). It must work for good with no server
  anywhere, not as a fallback for when the server is away.
- **Library:** the server, reached from the same apps and the web. For what one device can't do:
  several people in the same collection at once, sharing and publishing, connections and agents
  (MCP), and more knowledge than a laptop or phone holds (search and AI over all of it).

Steps, each shippable on its own:

1. **Local first run (S).** A fresh install opens on *Open a folder*, with *Sign in to a library*
   as the other choice; no server address is needed to use the app. A build with no
   `LIVE_HOST` works.
2. **Nothing leaves the device, shown and tested (S).** A test that runs Local with the network
   off and fails on any request; Settings says in a line what is on the device and what, if
   anything, is sent out.
3. **Fill the gaps in Local (M to L).** Decide, feature by feature, what Local gets: version
   history (kept beside the folder or in the app's storage), Trash on delete, tasks and
   reminders, the journal, Review, saved articles, search over a large folder (an index on the
   device), and the phone polish the library client has (swipes, the + button).
4. **AI in Local (M).** Apple Intelligence on the device by default; a provider with the
   person's own key as an option, called from the app, never through a server.
5. **Between the two (M).** Copy or move a folder into a library collection and back, keeping
   links and attachments, so starting Local never locks anyone out of the Library.
6. **One code base or two (decide first).** Today the Library client and the Local client share
   components but differ in storage (`web/` and `standalone/`). Decide whether Local stays the
   web client in a web view over the app's file bridge, or is rewritten. **Rust only for the
   clients** was weighed on 2026-11-15 and decided against (see *Decided against*):
   - *For:* one fast, memory-safe core for parsing, indexing, search and merging on every
     platform; a single binary with no runtime, which suits Local; good libraries (`yrs` reads
     today's Yjs documents, `tantivy` for search, `notify` for watching folders).
   - *Against:* it's a full rewrite of the editor, which is the product (CodeMirror live
     preview has no Rust equal, least of all for touch typing, dictation and VoiceOver on the
     iPhone); Apple's share sheet, widgets, Siri, Safari extension, passkeys and Apple
     Intelligence need Swift whatever is chosen, so it can't be Rust only; the Library still
     needs a browser client, so there would be two clients to keep alike; and it stops
     features for months for one maintainer.
   - *Decided:* keep the web client and Swift shells. If a folder outgrows what the page can
     index, add a small Rust core (index, search, merge) behind the app's bridge, not a rewrite.

**Done when** a new Mac or iPhone with no network can install DO Notes, open a folder and do a
day's work (write, link, search, tasks, journal) with nothing sent anywhere; the same app signs
in to a library for shared collections; and help says which is which in one short page.

---

## Ideas

One line each. Promote to **Next** with a "done when".

- **Listen (F47; `docs/design/F47.md` is the design and progress list):** agreed 2026-11-29; steps 1, 2, 3 and 6 done (step 2 waits on the apps' rebuild and a try on the phone).
  Notes read aloud with Apple's voices (live, Listen on the toolbar) and Kokoro's Emma in the agent
  helper (Record with Kokoro, in Share & export). Being built.
- **The assistant by ACP and MCP only (F46; `docs/design/F46.md` is the design and progress
  list):** decided 2026-11-27. DO Notes stops calling AI providers; an agent on the Mac is driven
  over ACP from the side panel, and uses DO Notes over MCP. Apple Intelligence goes too. One
  choice open (a helper, or the Mac app without its sandbox); nothing built.
- **Writing books (F45; `docs/design/F45.md` is the plan and progress list):** a collection set
  up as a fiction or non-fiction book; each chapter's facts as its properties; boards of the
  characters and the plot's threads drawn from them; an assistant that starts from the whole
  book and drafts, critiques and checks, with a limit for each writing session. Steps 1 to 5
  are live (v0.0.107); step 6 (a real book) is under way.
- **OKF and AI-XF in every note (F44; `docs/design/F44.md` is the plan and progress list):**
  all four steps are built: the knowledge fields on every type, kinds on links in the text,
  the assistant (fills in fields, suggests relationships, checks notes; Mark as verified), and
  a check of the whole collection. Left over: fetching a web source that isn't saved as a
  Weblink, and trying the assistant's part with a real model.
- **Boards, next (F43; `docs/design/F43.md` is the plan and progress list):** freeform boards
  return and the map retires (David, 2026-11-21, reversing F42's "the map replaces boards").
  All seven steps are built: New board and the Boards lens, the fluid feel, a note beside the
  board, groups and arrow styles, board tools for agents, the map retired (boxes open as
  boards), and step 7 (a card library, PDF and highlight cards, shapes, boards in the standalone
  file and on published sites). Then the graph view went too (v0.0.103): a note's related notes
  open as a board. Not done: a PDF's pages as printed, boards in Share by link, related notes
  and PDF text in the standalone file. The map's server side (`src/map.ts`, the
  `map_layout` table, `src/boardBoxes.ts`) stays, for the layout a box's board starts from and
  for Put the boards back.
- **Apple Intelligence, next (after the first slice, 2026-11-05):** tools through Swift's `Tool`
  protocol (search as it goes, not only before); Private Cloud Compute (32k tokens, needs Apple's
  entitlement) for the full assistant; Siri answering with it without opening the app.
- **Hover preview on the iPhone (S):** a long press or a Preview button in the link's Open ↗
  bubble (release 2 did laptops).
- **Editor usability, later (each needs a design first):** image alignment and captions (no
  standard Markdown); a side-by-side diff in Version
  history; upload progress for dropped files; inline comments are L3.
- **Import from Confluence (M, after F28):** a space or a page and its children, through
  Confluence's REST API with an API token in a header; parent pages become `part-of`
  relationships (F27), page properties become properties, @people become Person notes, macros map
  to F28's blocks, comments go in a section at the end. AI-XF's E11 experiment
  (`ai-xf-format/experiments/e11-migration`) has a mapping to start from.

- The assistant's web, next: another search provider (or the provider's own search for Anthropic and OpenAI), PDFs, and a remembered globe setting per assistant
- Three editions, as Longview has: the private repo (**DO Notes**, personal, deployed, with
  backups) feeds the public one (`DO-Notes`, a snapshot per release, MIT licensed, not a
  commercial product), which a work edition could start from in its own repository, with its own sign-in and hosting. Nothing from the work edition comes back.
- Folder and tag colours in the sidebar, stored per vault (other editors keep these in plugin
  settings, not in notes; see F10)
- Import from Apple Notes or Notion
- Per-vault theme or accent colour (F18's themes are tokens too; share them)
- **Recall cards linked to Longview (S; 2026-10-31):** cards come in from Recall as notes
  (v0.0.75) and the assistant reads both (F30); still to do, link a card's companies and models
  to Longview by AI-XF reference (`longview-ai/<id>`). The shape is in Longview's ideas inbox, I9.

From the brainstorm of 2026-10-11 (sizes rough; each must meet [PRINCIPLES.md](PRINCIPLES.md)):

- **Media as objects (M, after F16, from Capacities):** pictures and PDFs get a page of their own,
  with properties, backlinks ("used in 3 notes") and a place for notes about them
- **Another name for the `type` key (S, from F16):** for an imported vault where `type:`
  already means something else; a vault option in Settings → This vault
- **Presence (S):** who's in the vault and which note they're in, and "follow" someone's cursor
- **Typography settings (S):** font and size choices, within the design language's scales, in
  Settings → Account
- **Email in (M):** forward an email to a private address and it lands in the Inbox
- **Drawing and handwriting (L):** a sketch or Apple Pencil writing kept in a note

---

## Decided against

- **Staying on Render (2026-11-06):** the server and database moved to Railway, which measured
  faster and costs less than half. Entries below that mention Render record what was true then.

- **Rust only for the Mac and iPhone clients (L9, 2026-11-15):** the web client and Swift shells
  stay. A Rust client would mean rewriting the editor, which is the product, where Rust's UI
  toolkits are weakest (touch typing, dictation, VoiceOver); Apple's share sheet, widgets, Siri,
  Safari extension, passkeys and Apple Intelligence need Swift anyway; the Library still needs a
  browser client, so there would be two to keep alike; and speed isn't today's limit. If a
  folder outgrows what the page can index, add a small Rust core (index, search, merge with
  `yrs` and `tantivy`) behind the app's bridge.

- **Capacitor for the iPhone app (L8, 2026-10-31):** a native Swift shell instead. The share
  extension is Swift either way, the app is one web view, and Capacitor would add a Node
  toolchain, plugins and a build step for nothing the web client doesn't already do.

- **A ready-made Share from iPhone shortcut, for now (2026-10-31):** tried a shortcut file built in
  code and signed with `shortcuts sign` (no address or token in it; iOS asks for a setup code
  when it's added). Signing and the import sheet worked, but on macOS 27 **Add Shortcut** returned
  to the question instead of adding it, with nothing in the log, and Apple documents neither the
  format nor import questions. The approach others use is a shortcut built once in the app and
  shared as an iCloud link with an import question; the real fix is the iPhone app's share
  extension (L8). Building it by hand stays.

- **A Confluence-style page tree (2026-10-26):** pages are never both a page and a folder of
  child pages. A page says it's `part-of` another (F27, AI-XF's relationship), and the other
  shows it under Has part, so the structure lives in the Markdown, not in an order the app keeps.
- **Dragging table rows and columns (2026-10-26):** the Row and Column menus move them a step at a
  time, the same on a phone, where dragging inside a grid fights scrolling. (Wide tables already
  scroll sideways inside the note.)
- **Layouts and columns, and tables with merged cells (2026-10-26):** Markdown can't say either,
  so they'd be HTML other editors show badly. An import flattens layouts into one column and
  writes a merged table as plainly as it can.

- **Hover previews on published sites (F18, 2026-10-18):** they need script, and published pages
  run none (the CSP allows none, so nothing on a page can act as the app). Links go to the page.
- **Database storage autoscaling (2026-10-12):** kept off on purpose. While Commonplace is in
  development there's no reason to pass 1 GB, and storage never shrinks once added, so a
  runaway write would quietly raise the bill for good. The server guards the disk itself
  instead (`src/storage.ts`: new data refused at 90%, one version per agent burst, 100 versions
  a note, 5 MB a note). Revisit when real use approaches the limit; then raise `DB_DISK_GB`
  with the disk.
- **Copying a GitHub repo in from its zipball (F14, 2026-10-12):** the Git Trees and Blobs APIs
  fetch only the chosen folder and file types, give each file's sha for later updates, and let
  size limits apply before anything is downloaded.
- **A monthly schedule for F19 (2026-10-12):** a month of changes is too big a PR to review,
  and the branch drifts far from `main`. Hourly, daily or weekly.
- **A new PR every period while one is open (F19, 2026-10-12):** one open PR at a time; a new
  period's changes are added to it until it's merged.
- **A second way to write relations (F9, 2026-10-12):** AI-XF typed links (`links: [{rel,
  to}]`) are an export and import format, not an editor of their own; F16 relation properties
  are how notes are linked.
- **Writing AI-XF canonical frontmatter on every save (F9, 2026-10-12):** it would reorder
  frontmatter people wrote by hand; canonical form is written on export only.

- **Writing colours as `=={red}…==` or classes (2026-10-12):** Commonplace writes HTML
  (`<mark style="background: …">`, `<span style="color: …">`) because it shows in other Markdown editors,
  Typora and any HTML viewer with no plugin; the cost is that editors don't render markdown
  inside, so colour wraps plain text. Hilo's syntax and Highlightr's classes are read, not
  written, as they need a plugin to show.
- **Moving the database to Supabase** (2026-10-11) — Commonplace doesn't use Supabase's bundle
  (auth, storage, realtime, APIs); on the database alone Render is cheaper at this size, includes
  point-in-time recovery, offers HA that Supabase doesn't on Pro, keeps app and database on one
  private network, and runs Postgres 18 (unconfirmed on Supabase). Comparison in L7.
- **`alter extension vector update` at boot** — Render's upgrade already moved pgvector to 0.8.6,
  but the server's default version is 0.8.1, so a bare update tries to downgrade and fails; the
  deploy crashed on start (`1786788`, reverted in `0bd265b`). Leave extension versions to Render.
- **HTML5 drag and drop for the file tree** — iPhone Safari doesn't support it reliably; the tree
  uses pointer events with a long press on touch (`web/lib/useTreeDrag.tsx`).
- **Empty folders kept only in the browser** — they'd vanish on reload and be invisible to other
  members; they live in the `folders` table instead.
- **React StrictMode** — its double-mounted effects open and close each note's live socket twice
  (`web/main.tsx`).
- **Rebuilding a note's Yjs state from its text** — duplicates text when an offline client
  reconnects; external writes are diffed in (`src/ydoc.ts`, see `CLAUDE.md`).

---
title: AI agents
---
# AI agents

DO Notes has no AI of its own, and calls none. You bring an **agent**: an AI program you run yourself, such as Claude. The agent reads and changes your notes with DO Notes's own tools, as you, and only where you could. There are two ways to use one:

- **In the side panel, on your Mac.** DO Notes starts the agent on your Mac and you talk to it beside your notes. See *An agent in the side panel*.
- **From the agent's own app, anywhere.** Connect DO Notes to Claude (or another agent) and work from there: on the web away from your Mac, and on the iPhone, this is the way. See *Connecting Claude*.

DO Notes holds no key or login for an agent. How it signs in, and what it costs, is between you and whoever makes it.

## An agent in the side panel

This needs two things on your Mac, once:

1. **An agent that speaks ACP** (the Agent Client Protocol), such as Claude's.
2. **The agent helper**, a small program that starts the agent for DO Notes and passes its messages on. Settings → **Agents** shows one line to copy and paste into Terminal; it fetches the helper from your DO Notes and installs it. Tick **Also install Kokoro** for [Record with Kokoro](writing.md) (about 750 MB). The helper needs [Bun](https://bun.sh); the line says how to get it if it isn't there. It shows a **pairing code**. Paste the same line again to update it; Settings says when there's a newer one. With the laptop kit, `./commonplace.sh helper` (or `helper --kokoro`) does the same.

Then Settings → **Agents** → type the pairing code. The helper listens on your Mac only, starts only the agents named in its own settings file, and works only with a browser you've paired. **Unpair this browser** undoes it.

This works in the DO Notes Mac app and in Chrome. Safari won't let a page reach a program on your Mac, so there the panel says no helper is running.

![Settings, Agents: this browser paired with the helper](images/agents-on-this-mac.webp)

Open the side panel's **AI** tab (`⌘J`) and the agent starts. Ask it to find, write or tidy, as you would a person who knows the collection:

- You see its reply as it writes, a line for each thing it does, and its plan when it makes one.
- When it asks before doing something, choose from the answers it offers (allow once, always allow, reject).
- Its own menus (which model, how carefully it works) sit above the conversation, and typing `/` lists its commands.
- **Stop** ends what it's doing. The tick keeps the conversation as a note in *AI*; the other button starts a new one.

![An agent in the side panel: its plan, a search, its answer and a question before it writes](images/agent-panel.webp)

The agent is given the collection you're in, and only that one. It's told which note you have open with each message. Its access lasts for the conversation, up to twelve hours, and shows in Settings → **Connections** as *Agent on this Mac*, where you can end it. Change collection and a new conversation starts for that one.

If the helper names more than one agent, a menu at the top of the panel chooses between them.

> [!note] Where there's no agent
> In a browser that isn't paired, or on the iPhone, the panel says so and offers to open Settings. A button that hands a job to the agent (below) shows its request there instead, with **Copy the request**, so you can paste it into your agent's own app.

## Jobs the buttons hand to the agent

Some buttons do one thing with AI. Each opens the side panel with a request, and the agent does the work there, where you can see each step:

| Button | Where | What the agent does |
|---|---|---|
| **Fill in knowledge fields…** | a note's ⋯ → Knowledge | Gives the note a description, a status, its sources and, if it says so, a date it goes stale |
| **Suggest relationships…** | a note's ⋯ → Knowledge | Proposes how the note relates to others, and adds the ones you agree to |
| **Check against sources…** | a note's ⋯ → Knowledge | Reads the note and its sources, says what isn't borne out, and marks it verified only if all of it is |
| **Summarise article** | a saved article's ⋯ → Add | Writes a Summary above your Notes: a few sentences, key points and tags |
| **Quiz me** | Review | Asks you about a saved article, a question at a time |
| **Fill in** | the Book page | Reads chapters and records what each says (see [Writing a book](books.md)) |
| **Work through these** | the Check page | Takes a list from the collection's check a few notes at a time |

You can also just ask in your own words. An agent marks a note as checked by its model, never as reviewed by you; **Mark as verified** in a note's menu is always your own word.

## Instructions, memory and skills for a collection

A collection can give an agent more to go on, kept as ordinary notes in it. An owner switches each on in Settings → **This collection** → **AI agents**:

- **Instructions:** one note an agent reads when it starts work in the collection, and follows. Say what the collection is, how you like things written, and what to do or never do. It starts as *Assistant/Instructions*.
- **Memory:** one note an agent adds a dated line to when you tell it something worth keeping ("remember that the narrator is called Edith"), and reads when it starts. Change or delete lines in the note itself. It starts as *Assistant/Memory*.
- **Skills:** a folder (*Assistant/Skills* to start) where each note is a job done your way: its title is the skill's name, and a `description` property, or its first line, says when to use it. An agent loads one when what you ask matches it, or when you name it ("use Proofread on chapter 3"). A *Proofread* skill is made as an example.
- **Read whole folders:** lets an agent read every note in a folder, or the whole collection, in one go and in order, so it can answer about a whole book. Settings shows how big the collection is. A model can only hold so much, so ask for one folder where that's enough.

Switching one on makes its note if it isn't there, and **Open** goes to it. You can point each at another note or folder. Switching one off deletes nothing.

Every agent working in the collection uses the same notes, so anyone who can edit them can change what an agent does there. That is why only an owner chooses them.

## Connected services: Longview, Recall and others

Settings → **Connections** connects DO Notes itself to other services, to read from them:

- **Longview**, your knowledge base of AI news: paste its address and one of its **read tokens**, then **Connect**. DO Notes refuses a token that could change Longview.
- **Floe**, your architecture landscapes: paste Floe's MCP address and a **read-only** token. To keep a whole landscape in a collection and up to date, see [Import](import-export.md).
- **Recall**, what you've saved to read: **Connect Recall…** signs in on Recall's own page, for read access only. To keep your cards in DO Notes, open the collection they should go to and choose `⌘K` → **Bring in cards from Recall…**.
- **Any other service** that speaks MCP over the web: **Add a connection…**, paste its address and press **Look**. DO Notes says what it found, or why it can't be connected.

What they're for:

- **From your connections**, in the side panel: in a service's **Review**, tick **Look up the open note in the side panel**, and whenever you open a note the panel shows what that service has on it, as links that open outside DO Notes. It sends the note's **title**, never its text, so it's off until you turn it on for each service. Results are kept for ten minutes per note.
- **Send to Longview**: under Longview, open **Send Weblink notes to Longview…** and paste one of its **write tokens**. Then a Weblink note's ⋯ menu has **Send to Longview…**: only the address goes, never the note.

**Review** lists what a service offers, in three groups: tools that read (which DO Notes may use), tools that don't say whether they only read (off until you turn one on), and tools that change things (which can't be turned on: DO Notes only reads). If a service later changes what one of your chosen tools says it does, DO Notes stops using that service until you look at **Review** again. **Disconnect** removes the token.

Your agent doesn't use these connections: connect Longview, Recall or Floe to the agent itself if you want it to read them.

## Connecting Claude

Claude can search, read and write your notes as you, over MCP. Settings → **Connections** → **Connect Claude** shows how:

- **claude.ai and the Claude iPhone and desktop apps:** in claude.ai, open Settings → Connectors → **Add custom connector** and paste the address Connect Claude shows. Claude sends you to DO Notes, which asks **Let Claude use your notes?** Press **Allow**, or tick **Read only** first. Only allow an app you've just added yourself.
- **Claude Code and other agents** can sign in the same way, or use a personal token made on the same screen, which shows the command to run.

A connected agent can also add pictures (up to 25 MB each, the same kinds you can paste), then write a note that shows them, so a note with diagrams arrives in one go.

An agent has your roles: it can't see collections you can't, and it can't write where you're a viewer. Every connection is listed under Connect Claude, and **Disconnect** (or **Revoke**, for a token) ends it at once.

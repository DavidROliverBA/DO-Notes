---
title: The standalone file
standalone: true
---
# The standalone file

`commonplace.html` is the DO Notes editor in one file. Open it in a browser, choose a folder of Markdown files, and edit. You can open several folders at once. There's no account, no server and no upload: your notes stay on your computer.

Download it from the project's releases on GitHub.

![The standalone file's start screen](images/standalone-welcome.webp)

![The standalone file with a folder open](images/standalone.webp)

## Which browser

| Browser | How it saves |
| --- | --- |
| **Chrome** and **Edge** | They open the real folder and save each change to its file half a second after you stop typing. The start screen lists the folders you've opened before, to **Reopen** in one click (× takes one off the list; its files are left alone). |
| **Safari** and **Firefox** | They can't write to a folder, so the folder (or some files) is read into the tab. **Download changes** saves the changed notes as a zip to unzip over the folder. Closing the tab with changes not downloaded asks first. |

## Keeping up with the folder

A folder open in Chrome or Edge is looked at again whenever the window comes back to the front (and, in recent versions, as files change): notes added, changed, moved or removed by another program show without opening the folder again. The DO Notes apps for the Mac and iPhone open folders the same way and follow them all the time.

## Several folders at once

Each folder you open is a collection. The menu at the top of the file panel lists the open ones: choose one to move to it, **Open another folder…** to add one, or **Close** to put one away (in Safari and Firefox, closing a folder with changes not downloaded asks first). Each folder keeps its own place, bookmarks and saved searches, and a link always finds its note in the folder it's written in.

## What it has

- The same editor as the app: Live Preview, Source, side by side and Reading; the `/` menu for blocks, the formatting bar over selected words, folding headings, a preview of a linked note when you rest the pointer on it, dragging blocks by their handle, the properties panel, an emoji icon and a cover picture; links and `[[` completion, embeds, callouts, [tables](writing.md), tasks and tags; [Mermaid diagrams and Dataview queries](queries.md).
- `⌘K` for every command that works here, and `⌘O` to open a note by name. Following a link to a note that doesn't exist makes it, beside the note it was in.
- A file panel with folders, or with **Relationships**: the switch above the tree shows notes under what they're part of instead ([Placing notes](placing.md)), where dragging a note onto another, or **New note under**, writes `part-of` in its file. Also search (words and `#tags`) and a tag list, and above the folders: **Tasks**, your **bookmarks** (⋯ → Bookmark) and **saved searches** (Save, beside the results).
- **Today** opens or makes today's note in `Daily/` (from `Templates/Daily.md` when there is one), with the previous and next day beside its title. **Templates** are the notes in a `Templates/` folder: ⌘K → New note from template, or the `/` menu's Insert template.
- **Tasks** lists every `- [ ]` in the folder; ticking one there ticks it in its note.
- **Boards**: a `.canvas` file in the folder (JSON Canvas, as Obsidian writes them) opens as a board of cards, groups and arrows, and the **Board** button (or ⌘K → **New board**) makes one. Write cards, put the folder's notes on it (**+** → **Note or board…**, the card library, or drag from the file panel), draw and label arrows, add shapes, and tidy up; every change is saved to the `.canvas` file. A note shows on its card and opens from the card's title; it's written in its own page, not on the card. PDFs' words and pasted pictures on cards need the DO Notes server.
- Backlinks, outgoing links and the outline in the side panel.
- Focus mode, the full-width editor, and the light, dark or automatic theme (the button beside Help).
- Pasted or dropped pictures are saved in `attachments/`.
- Rename, move and delete notes. Renaming or moving a note updates the links to it in the other notes.

## What only the app has

```mermaid
flowchart TB
  subgraph Both
    E["Editor, links, embeds, tables,<br/>queries, diagrams, tags, search<br/>boards, Tasks, daily notes, templates<br/>bookmarks, saved searches, ⌘K"]
  end
  subgraph "Only the app"
    A["Sharing and live editing · types and type pages<br/>the journal · search by meaning<br/>version history and Trash · AI agents<br/>websites · GitHub collections · the iPhone app"]
  end
```

Hidden folders (such as `.git`) and `node_modules` are skipped. Bookmarks and saved searches are kept in the browser, by the folder's name.

> [!tip]
> The standalone file and the app read the same Markdown. A folder you edit in one opens in the other: export a collection as a zip and open it in the standalone file, or import a folder you've been editing into a collection.

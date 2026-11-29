---
title: Placing notes
---
# Placing notes

A folder puts a note in one place. Most notes belong to more than one thing: the tiles note is part of the kitchen project *and* about a supplier. **Relationships** in the file panel shows your notes placed by what they say about each other instead, so a note shows wherever it belongs.

## Folders or relationships

At the top of the folder tree, switch between **Folders** and **Relationships**. The choice is remembered for each collection on this device, and nothing about your notes changes when you switch.

## How notes are placed

A relationship is a property that links another note, such as `part-of: [[Kitchen project]]` (see [Properties and types](types.md)). In **Relationships**:

- **The note that names the other sits under it.** Tiles says it's part of the Kitchen project, so Tiles is under Kitchen project. A budget that *depends on* the project sits under it too.
- **Children are grouped by kind,** Parts first: *Parts*, *Depended on by*, *Referenced by* and so on. A note with only one kind under it shows no heading.
- **Some kinds go the other way.** *Has part* is *Part of* written in the other note, so it gives the same tree.
- **Some kinds don't place anything.** *Relates to* and *Contradicts* read the same both ways, so neither note is above the other.
- **A note under two things shows under both,** with *also under …* beside it. If notes go round in a ring (A part of B, B part of A), the ring stops where it repeats, marked ↺.
- **Any property that links a note places it,** even one that isn't a kind of relationship: `supplier: [[Howdens]]` puts the note under Howdens, in a group called *Supplier*.

To see what's part of a note as cards you can arrange, choose **Open as board** in its ⋯ menu (see [Boards](boards.md)).

Below the tree, **Lenses** hold what isn't a relationship: **Boards**, **Daily notes**, the **Inbox**, and **Loose notes**, the notes not placed under anything yet.

## Moving is saying

- **Drag a note onto another** to put it under that note. This writes `part-of: [[That note]]` in it, replacing the part-of it had. On a phone, press and hold, then drag.
- **Hold ⌥ (Option) as you drop** to put it under the other note *as well*, keeping its other places.
- **Drop it on the empty space** below the tree to take it out: its part-of is cleared.
- **⌘K → Place under…** (also in the note's ⋯ menu, under **Organise**) does the same from the keyboard, and on the iPhone.

Each move is an ordinary change to the note's properties, so it's in the note's history, reaches everyone else straight away, and has **Undo**.

## Your own kinds

A collection's own kinds of relationship are in its `Relationships.md` note (see [Properties and types](types.md)). Add a **Nests** column to say how one places notes: `yes` (the note that names the other goes under it), `reversed` (the other way round) or `no` (it doesn't place anything).

## Turning folders into hub notes

When you'd rather place notes by relationships for good, **Settings → This collection → Use relationships instead of folders…** (owners) turns each folder into a **hub note**:

- **The folder `Kitchen/` becomes the note *Kitchen*.** If the folder has its own note (`Kitchen/Kitchen.md` or `Kitchen/index.md`), that note is the hub.
- **Every note in it says `part-of: [[Kitchen]]`,** and a folder inside another becomes a hub that's part of the outer one.
- **Notes move to the top level,** so each name must be unique: two notes called *Overview* become *Overview (Kitchen)* and *Overview (Garden)*, and links to them are changed to match.
- **The app's own places stay as folders:** Types, daily notes, the Inbox, Templates, attachments, and folders that hold only boards.
- **A collection that mirrors real files** (from GitHub, or a folder on your Mac) keeps every file where it is: hub notes are added inside their folders, and only part-of changes.

You see every hub, move and rename before anything changes. Afterwards the file panel shows only **Relationships**: the Folders switch and **New folder** go, new notes have no folder, and **+** on a note in the explorer makes a new note under it. Templates have a lens of their own.

**Put the folders back** (in the same place in Settings, for 30 days) undoes it. A note someone has edited since keeps the edits; only the part-of and the renamed links go back.

## Exports and websites

Once a collection uses relationships instead of folders:

- **Download collection (.zip)** rebuilds folders from part-of, so the notes open in Obsidian and other editors in folders as before: each note goes in the folders of its first part-of chain, and a hub note becomes `Kitchen/Kitchen.md`. Notes that aren't part of anything stay at the top.
- **Importing** a zip or a folder into it turns the folders it brings into hub notes too, so an export comes back the way it went.
- **A published website's** list of pages nests each page under the page it's part of, instead of in folders.

A collection that mirrors real files (from GitHub, or a folder on your Mac) keeps its files where they are, so its exports do too.

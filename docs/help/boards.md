---
title: Boards
---
# Boards

A board is a whiteboard for notes: cards you place wherever you like, groups, and arrows between them. One note can be on many boards, and an edit to it shows on all of them.

**Make one** with ⌘K → **New board**, or the board button beside **New** in the file panel. Every board is listed under **Boards** in the file panel's Lenses.

## Writing and arranging

| To | Do this |
| --- | --- |
| Write a new card | Double-click the empty board and type |
| Write on a note's card | Double-click the card, or select it and press Enter, or the pencil in the toolbar. It's the note's own editor, so links and other people's typing work as usual. Click the board to finish |
| Read or write a long note | Click the card's title: the note opens to the right of the board, which stays in view. Drag the bar between them for more room; **✕** closes it, and the arrows open the note in full |
| Put a note on the board | Drag it from the file panel, or **+** → **Note or board…**, or from the **card library** (below) |
| See how notes on the board relate | A note you put on the board is joined to the notes already there, by any relationship or link between them, in either direction. A relationship's kind is the arrow's label; a plain link has no label |
| Say how two notes relate | Draw an arrow from one note's card to another's. The board asks how they relate: choose a kind (part of, depends on, supports…) and it's written into the first note as a [relationship](types.md), so it holds everywhere, not only on this board. **Just an arrow** or Escape leaves a plain arrow |
| Paste | With the board selected, paste a picture, a web address or text: each becomes a card where the pointer is |
| Fold a card to its title | The arrow on its title bar, or ⌘K → **Fold or unfold the cards** |
| Draw a shape | **+** → **Shape**: a rounded box, an ellipse or a diamond, ready to write on, for a flow chart or a sketch. It's a text card drawn differently, so it takes colours and arrows like any card. Select text cards and the arrange menu → **Shape** changes them; **Rectangle** makes a plain card again |
| Size a card to its text | Select it, then the arrange menu → **Fit to its text** |
| Turn a text card into a note | Select it, then the arrange menu → **Make it a note…** |
| Line cards up | Drag one near another: it lines up with the other's edges or middle, and a dashed line shows which. Or turn on **Snap to the grid** in the toolbar |
| Name or colour a group | Double-click its label to name it. Select it and choose a colour from the toolbar: its frame and label take it |
| Tidy a group | Select the group, then the arrange menu → **Arrange the group** (or **Tidy up**) lays its cards out in rows inside it. **Fit the group to its cards** resizes the frame and moves nothing |
| Change how an arrow looks | Select it (or several), then **Arrow style** in the toolbar: solid, dashed or dotted; curved, straight or right-angled; one way, both ways or no arrowheads. The colour menu colours it |
| See a note's type, tags and properties | They're in a line at the bottom of its card (the first four properties). The toolbar's **Tags and properties on cards** button hides or shows them |

## A note and everything related to it

**Related notes as a board**, in a note's ⋯ menu (or ⌘K), makes a board with the note in the middle: what it links to or has a relationship with to its right, what links to it to its left, and an arrow for each, labelled with the kind of relationship. The board is made beside the note, named after it with *(related)*, and opens again the next time you ask.

On any board, select a note's card and choose **Add related notes** (the toolbar, the arrange menu or ⌘K): every note related to it that isn't on the board yet arrives in columns to its right, with the arrows between them. Do it again on one of those to walk outwards through your notes, a step at a time. Up to 40 arrive at once.

## PDFs and highlights

Put a PDF on a board with **+** → **PDF…**, or paste one. Its card shows the PDF's words, page by page, so you can read it beside your notes; the card's title opens the PDF itself, as printed. (A scanned PDF has no words to show.)

To pull something out of it, select the words on the card and choose **Highlight card**. They go onto a yellow card of their own to the right, quoted, with the PDF's name and page, and an arrow back to the PDF. Each new highlight goes under the last. Highlight cards are ordinary text cards: move them, group them, join them to notes, or turn one into a note with **Make it a note…**.

## The card library

The book button in the board's toolbar opens the **card library** down the right side: every note and board in the collection, most recently edited first. Type to find one by its name, folder or tag. Drag it onto the board, or press its **+** to put it in the middle of what you're looking at. A note already on the board is ticked; choose it and the board moves to its card. **Not on this board** hides the ticked ones. The library stays open until you close it.

## A board for a box

A **box** is a note that other notes are part of (see [Placing notes](placing.md)). Any box can be opened as a board of what's in it:

- **Open as board**, in the box's ⋯ menu (or ⌘K), or under *Part of* in a note's side panel. The first time, the board is made beside the box, with the box's name; after that the same board opens.
- Settings → This collection → **Turn boxes into boards…** (owners) makes a board for every box at once, after showing what each will hold. **Take the new boards away** undoes it for 30 days: the boards go to Trash.

| In the box | On its board |
| --- | --- |
| A note | A card showing that note |
| A box inside it | A group with its name, holding its own notes |
| A relationship between two of its notes (depends on, supports…) | An arrow with the relationship as its label |

Nothing is taken away. Every note keeps what it's part of, so the file panel's **Relationships** places them as before; the board is one more way to look at them. Once made, the board is yours to arrange: it doesn't follow later changes to what's part of the box, so add a new note by dragging it on.

## The map has gone

Boards do what the map did, so the map and **Open as map** have left the menus (November 2026). What the map drew came from the notes themselves, and is all still there: turn the boxes into boards to see it again.

If a collection's boards were turned into boxes while the map was here, Settings → This collection → **Put the boards back** restores them exactly, for 30 days after that was done.

## Boards from other editors

Boards are `.canvas` files, the [JSON Canvas](https://jsoncanvas.org) format that Obsidian and other Markdown editors use.

- **Importing** a `.canvas` brings it in as a board.
- **Exporting** a collection that uses relationships writes each top-level box as a `.canvas` file too, unless it has a board of that name already, so it opens as boards in Obsidian. Importing that zip back doesn't bring those in twice.

A board has history and Trash like any note, works offline, and merges when two people move different cards. A note's side panel lists the boards it's on.

---
title: Boards and the map
---
# Boards and the map

**The map replaces boards.** It does what boards were for (cards you arrange, groups, arrows, one note in many places), but from the notes' own relationships, so nothing on it is lost when you leave it: see [The map](map.md). **New board** has gone from ⌘K.

## Turning boards into boxes

Settings → This collection → **Turn boards into boxes…** (owners) shows what will happen to each board, then turns it into a **box** on the map:

| On the board | On the map |
| --- | --- |
| The board | A box: a note with the board's name |
| A note card | That note, now part of the box (it keeps any other places it has) |
| A board card | That board's box, inside this one |
| A group | A box inside the box, named after the group |
| A text card | A short note with its text, in the box |
| A link card | A Weblink note, in the box |
| A picture | A note showing the picture, in the box |
| An arrow with a label | A relationship of that kind (added to the collection's kinds if it's new) |
| An arrow without a label | *Relates to* |
| Where the cards were | The box's order, and their places when Arrange is off |
| Colours | Dropped: types give the colour |

The boards go to Trash. **Put the boards back**, in the same place in Settings, undoes it all for 30 days; a note someone has edited since keeps the edits.

## Boards from other editors

Boards are `.canvas` files, the [JSON Canvas](https://jsoncanvas.org) format that Obsidian and other Markdown editors use.

- **Importing** a `.canvas` into a collection that uses relationships turns it into a box straight away. In other collections it stays a board until you turn boards into boxes.
- **Exporting** a collection that uses relationships writes each top-level box as a `.canvas` file too, laid out as on the map, so it still opens as boards in Obsidian. Importing that zip back doesn't make the boxes twice.

## Boards you still have

A board you haven't turned into a box still opens and works as before: cards, arrows, groups, layouts, live editing and offline, with history and Trash like any note. A note's side panel lists the boards it's on under **On boards**, and the places it's in under **In**.

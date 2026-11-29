---
title: Links and embeds
standalone: true
---
# Links and embeds

Links turn a pile of notes into a web of ideas. DO Notes keeps track of every link in both directions.

## Linking to a note

Type `[[` and start typing a note's name, then pick it from the list.

| Write | It links to |
| --- | --- |
| `[[Tomatoes]]` | The note *Tomatoes*, wherever it is |
| `[[Tomatoes\|our tomatoes]]` | The same note, shown as "our tomatoes" |
| `[[Tomatoes#Blight]]` | The *Blight* heading in that note |
| `[[Garden/Plants/Tomatoes]]` | A note by its full path, when two share a name |

A link can also use one of the note's `aliases` (a property listing other names for it). The list after `[[` finds notes by their aliases too, and picking one writes `[[Tomatoes|Love apples]]`, so the link still shows the name you chose.

After the note's name, type `#` to choose one of its headings: `[[Tomatoes#` lists *Tomatoes*' headings, and `[[#` lists the headings of the note you're in. (Not in the standalone file.)

`⌘`-click a link to follow it, or put the cursor in it and tap **Open ↗**. In Reading view, click it. To glance at a note without leaving this one, rest the pointer on the link for a moment: the start of the note (or of the heading, for `[[Note#Heading]]`) appears beside it. (On a laptop; not in the standalone file.)

A link can say how this note relates to the other one: `(supports:: [[Survey]])`, or put the cursor in the link and tap **Kind…**. See *On the link, in the text* in [Types](types.md). (The standalone file shows the kind, but has no **Kind…** button: type it.)

A link to a note that doesn't exist yet is shown faded. Follow it to make the note, and you can choose whether it's a plain note or one of your [types](types.md). The link works as soon as the note exists.

Renaming a note updates every link to it. (In the standalone file, links aren't updated.)

## Backlinks, mentions and related notes

The **Links** tab of the side panel shows, for the open note:

- **Outline**: its headings. Click one to jump there.
- **Backlinks**: the notes that link here.
- **Outgoing links**: the notes this one links to, including ones not made yet.
- **Mentions**: notes that use this note's name without linking to it. **Link** turns a mention into a link.
- **Related**: notes closest in meaning, found by search. (App only.)

![The Links tab: backlinks and unlinked mentions](images/links-panel.webp)

## Notes inside notes

Put `!` before a link to show that note, or a part of it, in place:

- `![[Kitchen plan]]` shows the whole note.
- `![[Kitchen plan#Tasks]]` shows only the *Tasks* section.
- `![[photo.png]]` shows a picture, and `![[talk.mp3]]` a player.

A picture or file is found by its name, so `![[photo.png]]` works wherever the file sits. A path
that starts with `./` or `../` is read from the note's own folder, as on a published site:
in `Projects/Plan`, a picture at `./diagrams/01.png` is `Projects/diagrams/01.png`, and one at
`../attachments/map.png` is `attachments/map.png`. Extra `../` stop at the top of the collection.
The same holds everywhere a note is shown: editing, reading, a `cover:` picture, journal entries,
an agent's replies and cards on a board (from the board's own folder).

Embeds can go three deep, and a note that embeds itself is cut off rather than looping.

A link to a typed note on a line of its own shows as a **card**, with the note's type and key properties.

![An embedded section and a person's card](images/embeds.webp)

## Related notes as a board

To see a note with everything around it, choose **Related notes as a board** in its ⋯ menu (or ⌘K). The note goes in the middle of a new board; the notes it links to or names in a relationship go to its right, and the ones that link to it to its left, each joined by an arrow that says the kind of relationship. From there it's an ordinary [board](boards.md): move things, add notes, write beside them. To go a step further out, select any note's card and choose **Add related notes**. (App only.)

This took the place of the graph view in November 2026.

## Saving web pages

Save a page with the DO Notes Clipper (Safari or Chrome), from the iPhone's share sheet, or with ⌘K → **Save a web link**. It becomes a **Weblink** note in *Weblinks*: the page's title, summary and picture, then your **Notes**, then the **Article** itself, with its headings, tables and pictures, its author and date, and how long it takes to read. The clipper keeps the page as you see it, so articles you're signed in to are kept too; a link from the iPhone or ⌘K is fetched by DO Notes, so only public pages come with their article. A page that's mostly links, such as a news front page, is kept as a link only.

**Review** (in the file panel, or `⌘K` → *Review saved articles*) brings saved articles back to remind you of them: the next day, then in three days, a week, two weeks, a month and longer, each time you press **Remembered**. **Again** shows it tomorrow, and **Stop** takes it out. Each card shows the article's summary and key points; **Quiz me** has your [agent](ai.md) ask you about it in the side panel, a question at a time. Up to ten new articles join each day, so a big import comes in gently. When each comes back is yours alone: someone else in the collection has their own review.

The article is someone else's writing, so it's left off your [website](website.md) and shared links; your Notes still show. An agent can [summarise an article](ai.md) when you ask (⋯ → **Add** → **Summarise article**), and your Recall cards can be [brought in](ai.md) the same way.

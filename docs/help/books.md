---
title: Writing a book
---
# Writing a book

A collection can be set up for writing a book, fiction or non-fiction. Each chapter then records what it says as properties (who is in it, where, which threads of the plot it moves), and the pictures and your AI agent both work from those.

A collection can hold one book or a whole series: each book is a folder.

## Setting a collection up as a book

Settings → **This collection** → **Book**, then **Set up as a fiction book** or **Set up as a non-fiction book**. Each choice lists what it will add before you press it:

| | Fiction | Non-fiction |
|---|---|---|
| Types | Chapter, Character, Place, Thread | Chapter, Concept, Argument |
| A chapter records | point of view, when, where, the characters in it, the threads it moves | its claim, the concepts it uses, the arguments it moves |
| Kinds of relationship | ally of, rival of, family of, loves, mentors, works for | builds on, contrasts with, example of |

It also adds a note called **What to pull out**, in a folder called Book, and switches on the [AI agents'](ai.md) instructions, memory, skills and reading of whole folders for the collection. The instructions note is the book's rules: its voice, its point of view, and what must never be broken.

Everything it adds is an ordinary note, so you can change any of it. A type, kind or note that is here already is left as it is, and nothing is removed. Press **Add what's missing** later to bring back anything you deleted.

> [!tip] What a chapter records is up to you
> The facts a chapter records are the properties of the [type](types.md) Chapter. Add a property there (a mood, a word count target) and every chapter has it.

## A manuscript that's here already

Under **Give a folder's notes a type**, choose the folder your chapters are in and press **Give them the type…**. Every note in the folder that has no type becomes a Chapter. Only the type is added to its properties; the text isn't touched. A note that already has another type is left alone, and **Undo** takes the change back.

The same works for the other types: choose Character and the folder your character notes are in.

## What each chapter says

**Book** in the file panel (or `⌘K` → **Book: chapters and their facts**) lists the chapters in order, each with a summary and its other facts, and one of three states:

| State | Meaning |
|---|---|
| Not filled in | Nothing has read this chapter yet |
| Up to date | Its facts were filled in from the text as it is now |
| Text changed since | The chapter has been edited since its facts were filled in |

**Fill in** on a chapter, or **Fill in all chapters** at the top, hands the job to your [agent](ai.md) in the side panel: it reads each chapter and writes its facts into the chapter's properties, where you can watch it work. With no agent on this Mac, the panel shows the request to copy into your agent's own app.

The agent is told to record only what the chapter itself says. A character, place or thread is chosen from the notes of that type; one the chapter names that has no note yet is written as a link, and listed under **Named in chapters, with no note yet**, where **Make these notes** creates them.

> [!note] What you write is yours
> A fact you write or change yourself is never overwritten: filling in again only changes facts that are still as the agent left them. So correct a wrong summary or cast list in the chapter's properties, and it stays corrected.

The note **Book/What to pull out** says how each fact should be judged (who counts as being in a chapter, how long a summary is). Change it to suit the book.

## The book as pictures

The Book page has two buttons at the top, each of which draws a [board](boards.md) from the chapters' facts and opens it. `⌘K` has them too, under **Book**.

| | Fiction | Non-fiction |
|---|---|---|
| Who relates to whom | **Character relationships** | **Concept map** |
| What runs through the chapters | **Plot threads** | **Lines of argument** |

**Character relationships** puts the characters in a ring. An arrow with a label is a relationship one of their notes states (add one with **Add relationship** on the character's note: *mentors*, *rival of*). A dashed line with no arrowhead joins two characters who share chapters, and says how many.

**Plot threads** gives each thread a row, with the chapters that move it as cards in order across the row, each with its summary. A chapter that moves two threads sits in both rows, one above the other, so the chapters where threads meet line up.

They are ordinary boards, kept in the Book folder: move cards, add your own, draw arrows. Press the button again after more writing and the board is brought up to date. Cards stay where you put them, what you added stays, and only what was drawn for you changes.

## The agent knows the book

In a collection that is a book, an [agent](ai.md) can fetch the book in outline: the characters, places and threads (or concepts and arguments) with a line each, and every chapter in order with its facts. So it can answer "where did we last see Marta?" or "which threads are still open?" without reading the whole book each time.

For the words themselves, it fetches the chapter you're working on and the one before it, in full. It also follows the collection's instructions note, which is the book's rules.

The outline is only as good as the facts: a chapter marked *Not filled in* or *Text changed since* is flagged to the agent, which is told to read it before relying on its line. Fill the facts in after a day's writing and the outline stays true.

> [!note] What it costs
> The outline goes with every message, so a long book makes each one cost a little more: roughly the length of one long chapter for a whole novel. The full text of the manuscript is never sent unless you ask for something that needs it.

## Drafting, critiquing and checking

Three commands in `⌘K` hand a job to the agent in the side panel. With a chapter open they work on that chapter.

| Command | What the agent does |
|---|---|
| **Book: draft from here** | Reads the chapter and the one before it, then writes the next passage in the book's voice. It shows the draft; it's added to the chapter only when you say so |
| **Book: critique this chapter** | Reads it as an editor would: what the chapter does, the three things that most need work (quoting the words), anything that contradicts earlier chapters, and one thing to keep. It doesn't rewrite |
| **Book: check continuity** | Checks the chapter, or with no chapter open the whole book from its outline, against the book's rules and what earlier chapters establish, and lists each problem with where it comes from |

Each job is a **skill**: a note in the collection's skills folder (Assistant/Skills, unless you chose another) with the steps written out. Edit the note and the job changes for this book. You can also just ask in your own words; the agent picks the skill up by name.

In a non-fiction book the same three are about the argument: drafting never invents a source, the critique states the chapter's claim and what a sceptical reader would object to, and the check looks for terms and claims that disagree.

## Stopping

**Stop treating this as a book** takes the book's own tools away. The notes, types and kinds of relationship all stay.

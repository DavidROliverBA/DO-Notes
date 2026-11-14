---
title: Sharing and live editing
---
# Sharing and live editing

## Members and roles

Each collection has its own members, and each member has a role:

| Role | Can |
| --- | --- |
| **Owner** | Everything an editor can, plus invite and remove people, change roles, publish the collection as a website, rename it and delete it. |
| **Editor** | Read, write, make, move and delete notes and folders. |
| **Viewer** | Read only, everywhere. |

## Inviting someone

1. Settings → **This collection** → **Members**.
2. Enter their email and pick a role.
3. They see the invitation at the top of their file panel, with **Join collection** and **Decline**. If they don't have an account yet, it waits for them.

Nobody can see the collection until they accept. An owner can cancel an invitation, or remove a member (with Undo), and anyone can leave a collection they've joined with **Leave collection**.

```mermaid
sequenceDiagram
  participant O as Owner
  participant C as DO Notes
  participant P as The person invited
  O->>C: Invite by email, as editor
  C-->>P: Invitation in their file panel
  P->>C: Join collection
  C-->>O: They're a member
```

## Editing together

Several people can be in one note at once. You see each other's cursors and selections, with names, and the people in the note at the top. Changes merge letter by letter, so nobody's typing is lost, and **Undo** undoes only your own changes.

If you lose your connection, keep typing: the note merges with everyone else's changes when you're back online. The dot at the top right of the note is green while it's live, and says **Offline** (or **Connecting**, if that takes a while) when it isn't.

## Comments

Select some words in a note, then **⋯** → **Comment…** (or ⌘K → Comment), and write your comment; `@Name` tells someone. The words are marked in the note, and the comment appears under **Comments** in the side panel, where anyone who can edit can **Reply** or **Resolve** it (with Undo). A comment stays on its words while people edit around them. Resolved comments fold away under *N resolved*, with **Reopen**.

Comments are kept beside the note, never in its Markdown, so the note's text stays as you wrote it. Viewers can read them. An export of the collection includes them in a `.comments` folder, one file per note, and backups keep them.

## Notifications

The **bell** at the bottom of the file panel shows how many things are new for you, and lists them, newest first; choosing one opens its note.

- **Mentions:** someone writes `@` and your name (or links `[[Your Name]]`) in a note you can see. Typing `@` in a note lists the collection's people as well as your AI assistants; choosing a person writes `@Name`, and they're told.
- **Invitations:** you're invited to a collection, or someone accepts your invitation.
- **Notes you follow:** **⋯** → **Follow this note**, and you're told when someone else changes it (at most once an hour). **Stop following** is in the same place.
- **Comments:** someone comments on a note you wrote, or replies to your comment.

You're never told about what you did yourself. **Since you last looked here**, under the list, shows the notes others made or changed in the open collection; **Mark this collection seen** starts it again from now.

The DO Notes app on your iPhone and Mac shows these as alerts too, whenever it refreshes (when you open it, and on the iPhone now and then in the background), so one can arrive a little after it happened.

## Share one note by link

To let someone read one note without inviting them or publishing a website: open the note, **⋯** → **Share & export** → **Share by link…**, and **Make a link**. The link is copied; anyone who has it can read the note, without signing in, but nobody can edit it. It isn't listed anywhere, and search engines are asked to leave it out.

- It's the note **as it is now**: later edits stay private until you choose **Share by link…** → **Update the page**.
- **Links to your other notes** show as plain words, since nothing else is shared; pictures and files the note shows come with it.
- Hidden comments (`%%…%%`) stay hidden, as on a website.
- **Stop sharing** (in the same place) takes the page away at once; **Undo** puts it back at the same link.

Anyone who can edit the note can share it; viewers can open the link once it exists.

Every shared page uses the note's `title` and `subtitle` properties for its heading, shows its `cover_image` (or `cover`) picture first, and carries the details link previews read (title, description, picture, date), with full addresses for its pictures.

## Publish to Medium

Medium no longer lets new apps post stories, but it can import one from a link. To publish a note there: open it, **⋯** → **Share & export** → **Publish to Medium…** (or ⌘K, "Medium").

1. The dialog first lists **what Medium will lose** from this note (below). Fix what matters in the note, or carry on.
2. **Share and open Medium** shares the note by link, in a form Medium reads well, copies the link and opens Medium's import page in a new tab. If that page doesn't open, on Medium choose **Stories** → **Import a story**.
3. On Medium: paste the link, choose **Import**, then **See your story**. Check it over, then **Publish**.
4. Back in the dialog, paste the story's Medium address and **Save the address**: it's kept in the note as the `medium_url` property. Next time, the dialog says the note is already on Medium, since importing again makes a second story rather than updating the first.

**Keep the note shared after publishing.** Medium dates the story to when the note was written (its `date` or `created` property) and links back to the shared page as the original, so stopping sharing breaks that link. Updating the page later doesn't change the story: edit it on Medium.

What Medium keeps: the title, the subtitle, the cover picture, paragraphs, bold and italics, links, lists, quotes, code blocks and pictures. It has two heading sizes, so on the page made for Medium the note's top two heading levels become Medium's large and small headings, and deeper ones bold text.

What Medium loses, and the dialog warns about:

- **Tables**: Medium has none. A picture of a table travels better.
- **Headings below the second level** become bold text.
- **Mermaid diagrams** arrive as code, and **Dataview queries** as what they show now, at best.
- **Embedded notes** show as plain words (only this note is shared), and embedded sound, video or documents don't come across.
- **Callouts** become plain quotes.
- **Pictures** that aren't JPG, PNG or GIF, or are over 25 MB. Pictures narrower than 1192 px can't fill Medium's wide layouts.

Only editors can publish a note to Medium, as with sharing by link.


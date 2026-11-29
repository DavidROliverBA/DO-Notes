---
title: Publish a website
---
# Publish a website

An owner can publish a collection, or some of its folders, as a website: pages that anyone with the link can read, with no account.

![A published page with the page list, contents and backlinks](images/published-page.webp)

## How it works

```mermaid
flowchart TB
  N["Your notes (private)"] -- Publish --> S["The website: a copy"]
  N -- "you keep editing" --> E["Your notes change;<br/>the website doesn't"]
  E -- "Publish again" --> S
```

Publishing takes a **copy**. Your edits stay private until you publish again, and Settings lists what a new Publish would add, change or take down.

- A link to a note that isn't published shows as plain words, so its name doesn't leak.
- A note with `publish: false` in its properties is never published.
- A daily note's `## Journal` section is always left out, so your [journal](journal.md) stays private.
- Pictures and files are published only if a published page shows them.
- The site's address has a random part, and search engines are asked to leave it out. Anyone you give the link to can read it.

## Boards

A [board](boards.md) in a published folder is a page too, drawn as it's laid out: its cards, groups, shapes and arrows with their labels. A note's card shows the note and its title links to the note's page, if that note is published; a note kept off the site is a card that says *A note that isn't published*, without its name. Pictures on cards are published with it. The drawing is still text, so it can be read, selected and searched in the page, and its links work.

A site's pages run no script, so a board there doesn't pan or zoom: it's shown at its own size and scrolls in its frame when it's bigger than the page. A PDF's card shows the file's name as a link. Where a note and a board in the same folder share a name, the page is the note's.

## Publishing

1. Settings → **Website**.
2. Choose what to publish: the whole collection, or some folders.
3. Switch on the features you want, and check the **preview**.
4. Press **Publish**. The site's link appears, with **Copy link**. After a change, the button says **Publish changes**.

![Settings → Website: what's published and what has changed](images/website-settings.webp)

## Features

| Feature | What it adds |
| --- | --- |
| Page list | Every page in its folders, beside the text (after it on a phone) |
| Contents | A list of the page's headings, when it has two or more |
| Backlinks | The published pages that link to this one |
| Tag pages | Tags become links to a page for each tag |
| Last updated | When the note last changed |
| Reading time | About how long the page takes to read |
| Light and dark switch | Light, Dark and Auto buttons in the header |

![The features, with a preview of the site](images/website-builder.webp)

A top-level note called **Home**, **index** or **README** is the site's home page; otherwise the home page lists every page.

Your choices are kept in a file called `publish.json` at the top of the collection, so they go with an export or a GitHub repository.

## Taking it down

**Take the site down** removes it at once. **Put it back as it was** undoes that, and publishing again later uses the same address.

> [!note] What a published page can't do
> Pages run no scripts. Mermaid diagrams show as their text, and Dataview results are worked out when you press Publish, from the published notes only.

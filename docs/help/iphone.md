---
title: On the iPhone
---
# On the iPhone

## The DO Notes app

The **DO Notes** app shows the same DO Notes as the web, full screen, and adds **DO Notes** to every app's share sheet. Install it from the TestFlight invitation, open it and sign in as you do on the web: that's all. Links to your DO Notes open in the app, and links to other sites open in a Safari sheet over it. Exports and downloads offer the share sheet, so you can save them to Files or send them on. The app leaves out the bar Safari puts above the keyboard (the arrows and the tick), so your note has that row; to put the keyboard away, tap **Hide keyboard** at the right end of the bar above it.

## Folders on this iPhone

The app can also open a folder of Markdown notes that lives on the iPhone or in iCloud Drive, with no server involved. In the file panel, open the collection list and choose **Folders on this iPhone…** (the sign-in screen offers it too), then **Open a folder** and pick one in Files. The notes stay where they are, as plain files: nothing is uploaded.

- Typing is saved to the file as you go.
- A file that another app adds, changes, moves or removes shows within a couple of seconds, without opening the folder again. That includes changes iCloud Drive brings in from your Mac.
- If a note changes in its file while you're typing in it, both sets of changes are kept when they're on different lines. If they're on the same lines, what you typed stays and the other version is saved beside it as a note named *… (changed elsewhere …)*.
- The app opens the same folder next time. **Open another folder** adds more; the list at the top of the file panel moves between them.
- **Back to your library** (on the folders page) returns to your collections on the server.

What works there is what [the standalone file](standalone.md) has: the editor, links, search, tags, tasks, the graph, templates and today's note. Sharing, history, AI and the other things a server does are in your library only.

## Or add it to the home screen

Without the app, open DO Notes in Safari, then **Share** → **Add to Home Screen**. It opens full screen, like an app.

If you stay in Safari instead, its address bar sits above the keyboard in the Compact and Bottom layouts. **Settings → Apps → Safari → Tabs → Top** moves it out of the way. The small ˄ ˅ ✓ bar above the keyboard is the iPhone's own: no web page can hide it, so DO Notes keeps the box you're typing in clear of it. In the file panel, **Search** folds away the collection and buttons above it while you type, so the box is at the top and the results have the screen; clear the words to bring them back. On a GitHub collection the panel's bar is one compact line; tap **notes changed** for the branch and the changes.

## The phone layout

The note fills the screen. The file panel slides in from the left (the button at the top left) and the side panel from the right. Above the keyboard, a bar has Undo, Redo, heading, formatting and list buttons, **Indent** and **Outdent** for nesting a list (the keyboard has no Tab), then link and tag (each opens its picker), colour and the picture button, which picks from Photos or takes a photo. Its right edge fades while there are more buttons to scroll to. At the bottom right, **Find** opens any note and **+** above it starts a note, today's note or a journal entry; at the bottom left, **Back** goes back a page. On Tasks, swipe along a task to tick it; on a page that is a list, pull down from the top to fetch it again. The app follows the iPhone's text size (Settings → Display & Brightness → Text Size). Swiping back from the left edge closes an open panel first; a sheet closes when you pull its heading down. In the properties, in code and on a line of `---`, quotes and dashes stay as you typed them, whatever the keyboard's Smart Punctuation would make of them. A note's properties start folded to one line (**3 properties · Show**); **Show** opens them until you close the note.

![A note on the iPhone](images/phone-note.webp)

![The file panel on the iPhone](images/phone-files.webp)

Press and hold a note or folder in the file panel to drag it. The view switch at the top of a note goes between editing and reading.

### More room for the note

- Scroll down and the bar at the top tucks away; scroll up a little, or back to the top, and it returns.
- The round find button steps aside while the bar is away and while you type, and comes back when you pause.
- **Focus mode**, in a note's **⋯** menu, hides the top bar and the formatting bar too. Tap **Leave focus** at the top right to come back.
- On a GitHub collection, the branch bar is at the top of the file panel; see [Import, export and GitHub](import-export.md).

## Offline

Every note you've opened is kept on the phone. With no signal, the app still opens, you can read and edit those notes, and your changes merge with everyone else's when you're back online. Signing out removes them from the phone.

## Spelling, grammar and Grammarly

The iPhone's own spell check, autocorrect and suggestions work in a note's text (not in code, properties or links, where a "fix" would break something). To turn them off, use ⌘K → **Turn off spelling and grammar help**, or Settings → Account → Writing.

- **Apple's Writing Tools** (on an iPhone with Apple Intelligence): select some text and choose **Writing Tools** → **Proofread** or **Rewrite**. In the app, the changes are made in place in the note.
- **Grammarly** works in the app through the **Grammarly Keyboard**: install Grammarly from the App Store, then Settings → General → Keyboard → Keyboards → **Add New Keyboard** → Grammarly, and turn on **Allow Full Access** (it needs that to check your writing). In a note, switch to it with the 🌐 key. Grammarly's Safari extension works only in Safari, not in the app or the home-screen version.
- **If a Grammarly fix lands in the wrong place**, usually next to **bold** text or a link, choose **Source mode** in the note's **⋯** menu: it shows every character, as the keyboard sees them.

## Apple Intelligence

With Apple Intelligence turned on, an assistant can use the model built into the iPhone: free, no key, and your notes go to no AI company. See *Apple Intelligence* in [AI assistants](ai.md).

## Share from other apps

**With the app:** tap **Share** in any app (Safari, Photos, Notes…) and choose **DO Notes**. It shows what it's about to save; tap **Save**. A link, some text or up to 10 photos go to the Inbox in your [home collection](collections.md) as to-dos to file later. The app sets this up when you sign in, with a token called **iPhone app** and a short code of its own (such as *iPhone app · 7Q4K*) in Settings → **Connections** → **Share from iPhone**. Revoke it there and sharing stops until you next open the app, which makes a new one; sign out in the app and it stops at once. Each iPhone keeps one token: when it makes a new one, it revokes its old ones.

**The DO Notes Clipper in Safari:** the app brings the clipper to Safari on the iPhone too. Turn it on in Settings → Apps → Safari → **Extensions** → **DO Notes Clipper**, and allow it on all websites. Then, on any page, tap the **page menu** (the icon at the left of the address bar) → **DO Notes Clipper** → **Save page**: the page goes to your Inbox as a Weblink note with its **whole article**, as you see it, so articles you're signed in to are kept too. Selected words can be saved as a quote. It uses the app's sign-in, so there's nothing to set.

**Without the app:** Settings → **Connections** → **Share from iPhone** sets up an Apple Shortcut, so **Save to DO Notes** appears in every app's share sheet. Links, text and photos you share land as to-dos in an inbox note, in your [home collection](collections.md) unless you pick another. A shared web link can also become a **Weblink** note, with the page's title, summary and picture, and the whole article when it's a public page (the clipper on the Mac also keeps pages you're signed in to).

![Setting up Share from iPhone](images/phone-share-setup.webp)

## The widget

Add the **Save to DO Notes** widget to your home screen or lock screen (press and hold an empty spot, tap **Edit** → **Add Widget**, and choose DO Notes). Tap it and DO Notes opens with a small form: type a few words and tap **Save**, and they go to the Inbox as a to-do. Or tap **Record** for a voice note: speak, tap **Stop**, and DO Notes writes down what you said on the phone itself; **Save** puts the recording in the Inbox with your words under it, so you can read it without playing it, and search finds it.

## Save with Siri

With the app, say **"Hey Siri, save to DO Notes"** (or *add to DO Notes*, *note in DO Notes*). Siri asks what to save, and puts what you say in the Inbox in your [home collection](collections.md), as a to-do to file later. It uses the same sign-in as sharing, so open the app and sign in once first. **Save to DO Notes** is also in the Shortcuts app, Spotlight and the Action button's settings, where you can type it instead.

**"Open a note in DO Notes"** (or *find a note in DO Notes*): Siri asks which note; say its title, and DO Notes opens at it, from any of your collections (the same title first, then one starting with your words, then one containing them). **"Ask DO Notes"**: Siri asks for your question, and DO Notes opens with it sent to your assistant in the side panel, which answers from your notes as it does when you type. Both open the app rather than answer in Siri, so they use the app's sign-in and nothing else. In Shortcuts they're **Open a Note** and **Ask DO Notes**.

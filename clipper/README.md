# DO Notes Clipper

A browser extension (Manifest V3) that saves the page (with its whole article), the selected words
or a picture to the Inbox in DO Notes, through the same `POST /api/capture` the iPhone's share sheet uses (F37). Plain
JavaScript, so it loads as it is: there's no build.

- **Safari:** the Mac app carries it (`ios/project.yml` → `SafariClipper`) and so does the iPhone
  app (`SafariClipperIOS`, the same handler and files). It asks the app for its capture token by
  native messaging (`ios/SafariClipper/`), so there's nothing to set. Safari on the iPhone has no
  right-click menu: the popup is the way in there.
- **Chrome:** Extensions → Developer mode → Load unpacked → this folder. Options: the DO Notes
  address and a capture token (Settings → Connections → Share from iPhone → Create token).
  Saving them asks Chrome for permission to reach that address, and only that one.

A page goes with a copy of itself as the browser has it (`snapshotPage`: scripts, styles and
handlers taken out, pictures at the address the browser chose), so DO Notes keeps the article of
a page you're signed in to (`src/article.ts`). `clip.js` builds the form and sends it (`test/clipper.test.ts`); `background.js` is the
right-click menu and the popup's worker. The token is only ever sent in the Authorization
header. The capture route accepts other origins because it signs in by token alone
(`route(…, { tokenOnly: true })` in `src/api.ts`).

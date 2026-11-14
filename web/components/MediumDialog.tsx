// Publish to Medium: Medium closed its API to new writers, so the way in is its "Import a story",
// which reads a public page. This dialog says first what Medium will lose from the note (worked
// out by the server: GET /medium), then shares the note by link in a form Medium reads well
// (F38's share page, drawn for Medium), copies the link and opens Medium's import page. The
// person finishes on Medium; nothing here drives Medium's website. Once the story is out, its
// address is kept in the note as the `medium_url` property, so the next open says it's there.

import { type FormEvent, useEffect, useState } from "react";
import { api } from "../lib/api";
import { setProperties } from "../lib/types";
import { Icon } from "../ui/Icon";
import { Modal } from "../ui/Modal";
import { toast, toastError } from "../ui/overlays";

/** Medium's import page. Not documented, so the dialog also gives the way there (Stories → Import a story). */
export const MEDIUM_IMPORT = "https://medium.com/p/import";

interface ShareState {
  shared: boolean;
  live: boolean;
  url: string | null;
  pageUrl: string | null;
  stale: boolean;
  medium: boolean;
}
interface Check {
  warnings: string[];
  mediumUrl: string | null;
  share: ShareState;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function MediumDialog({ vaultId, noteId, title, onClose }: { vaultId: number; noteId: number; title: string; onClose: () => void }) {
  const [check, setCheck] = useState<Check | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [again, setAgain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ link: string; copied: boolean; opened: boolean } | null>(null);
  const [address, setAddress] = useState("");
  const [addressError, setAddressError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api<Check>(`/vaults/${vaultId}/notes/${noteId}/medium`).then(
      (c) => (setCheck(c), setAddress(c.mediumUrl ?? "")),
      (e) => setError(message(e)),
    );
  }, [vaultId, noteId]);

  async function go() {
    setBusy(true);
    setError(null);
    try {
      const s = await api<ShareState>(`/vaults/${vaultId}/notes/${noteId}/share`, { method: "POST", body: { tz: tz(), medium: true } });
      const link = new URL(s.pageUrl ?? s.url!, location.origin).toString();
      let copied = false;
      try {
        await navigator.clipboard.writeText(link);
        copied = true;
      } catch {
        // Shown in the dialog to copy by hand.
      }
      const w = window.open(MEDIUM_IMPORT, "_blank");
      if (w) w.opener = null;
      setCheck((c) => c && { ...c, share: s });
      setDone({ link, copied, opened: !!w });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function copyAgain(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      toast("The link is copied");
    } catch (e) {
      toastError(e);
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!check) return;
    const next = address.trim();
    if (next && !/^https:\/\/[^\s/]+\.[^\s]+$/i.test(next)) return setAddressError("Paste the story's address from Medium, starting https://");
    setAddressError(null);
    if (next === (check.mediumUrl ?? "")) return;
    const before = check.mediumUrl;
    setSaving(true);
    try {
      await setProperties(vaultId, noteId, { medium_url: next || null });
      setCheck({ ...check, mediumUrl: next || null });
      toast(next ? "The Medium address is saved in the note (medium_url)" : "The Medium address is taken out of the note", {
        undo: () =>
          setProperties(vaultId, noteId, { medium_url: before }).then(() => {
            setCheck((c) => c && { ...c, mediumUrl: before });
            setAddress(before ?? "");
          }, toastError),
      });
    } catch (err) {
      setAddressError(message(err));
    } finally {
      setSaving(false);
    }
  }

  const shared = !!check?.share.shared && check.share.live;
  const steps = (
    <ol className="medium-steps">
      <li>Paste the link {done?.copied === false ? "below" : "(it's copied for you)"} into Medium's import box</li>
      <li>
        Choose <b>Import</b>, then <b>See your story</b>
      </li>
      <li>Check it over and fix anything that didn't come across</li>
      <li>
        <b>Publish</b>
      </li>
    </ol>
  );
  const keepShared = <p className="muted small">Medium links back to this page and dates the story to when the note was written. Keep the note shared after publishing: stopping sharing breaks that link.</p>;

  return (
    <Modal title="Publish to Medium" onClose={onClose}>
      <div className="dialog medium-dialog">
        {!check && !error && <p className="muted">Checking “{title}” for Medium…</p>}
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        {check && check.mediumUrl && !again && !done && (
          <div className="notice medium-already">
            <p>
              “{title}” is already on Medium:{" "}
              <a href={check.mediumUrl} target="_blank" rel="noopener noreferrer">
                {check.mediumUrl}
              </a>
            </p>
            <p className="small">Importing it again makes a second story on Medium, not an update. To change the story, edit it on Medium.</p>
            <div className="dialog-actions">
              <button type="button" onClick={() => setAgain(true)}>
                Import again…
              </button>
            </div>
          </div>
        )}
        {check && (!check.mediumUrl || again) && !done && (
          <>
            <p className="dialog-message">
              Medium takes stories from a link. DO Notes {shared ? "updates this note's shared page" : "shares this note by link"}, as it is now and in a form Medium reads well, then copies the link and opens Medium's import page.
            </p>
            <section aria-labelledby="medium-loses">
              <h3 id="medium-loses" className="medium-head">
                What Medium will lose
              </h3>
              {check.warnings.length ? (
                <ul className="medium-warnings">
                  {check.warnings.map((w) => (
                    <li key={w}>
                      <Icon name="alert" />
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted small">Nothing that we can see: the title, subtitle, text, lists, quotes, code, links and pictures all come across.</p>
              )}
            </section>
            <section aria-labelledby="medium-then">
              <h3 id="medium-then" className="medium-head">
                Then, on Medium
              </h3>
              {steps}
              <p className="muted small">
                If the import page doesn't open, on Medium choose <b>Stories</b> → <b>Import a story</b>.
              </p>
              {keepShared}
            </section>
            <div className="dialog-actions">
              <button type="button" onClick={onClose}>
                Cancel
              </button>
              <button type="button" className="primary" disabled={busy} onClick={() => void go()}>
                {busy ? "Sharing…" : shared ? "Update the page and open Medium" : "Share and open Medium"}
              </button>
            </div>
          </>
        )}
        {done && (
          <div className="notice medium-done" role="status">
            <p>
              <b>The page is shared{done.copied ? " and its link is copied." : "."}</b> {done.opened ? "Medium's import page is open in a new tab." : ""}
            </p>
            <div className="medium-link">
              <input readOnly value={done.link} aria-label="The page's link" onFocus={(e) => e.currentTarget.select()} />
              <button type="button" onClick={() => void copyAgain(done.link)}>
                <Icon name="copy" /> Copy
              </button>
            </div>
            {!done.opened && (
              <a className="button primary" href={MEDIUM_IMPORT} target="_blank" rel="noopener noreferrer">
                Open Medium's import page
              </a>
            )}
            {steps}
            {keepShared}
          </div>
        )}
        {check && (
          <form className="medium-address" onSubmit={(e) => void save(e)}>
            <label className="field">
              <span className="field-label">Once it's published, paste the story's Medium address here to keep it with the note</span>
              <input type="url" inputMode="url" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="https://medium.com/@you/your-story" spellCheck={false} autoCapitalize="off" />
            </label>
            {addressError && (
              <div className="error" role="alert">
                {addressError}
              </div>
            )}
            <div className="dialog-actions">
              <button type="submit" disabled={saving || address.trim() === (check.mediumUrl ?? "")}>
                {saving ? "Saving…" : address.trim() || !check.mediumUrl ? "Save the address" : "Take the address out"}
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}

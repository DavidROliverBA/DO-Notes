// One live session (Yjs document, its socket and its copy on this device) per open note. React may
// run a useMemo twice or throw a render away, and a session made there opens a socket and an
// IndexedDB connection at once: so the same key always gets the same session back, and when one
// is put to use (`claim`), any made for a render that never reached the screen is closed.

export interface Closable {
  close(): void;
}

const open = new Map<string, { value: Closable; claimed: boolean }>();

/** The session for `key`, made by `make` the first time. */
export function sessionFor<T extends Closable>(key: string, make: () => T): T {
  const had = open.get(key);
  if (had) return had.value as T;
  const value = make();
  open.set(key, { value, claimed: false });
  return value;
}

/** Use the session for `key` (from an effect); returns the clean-up that closes it. */
export function claimSession(key: string): () => void {
  const mine = open.get(key);
  if (mine) mine.claimed = true;
  for (const [k, s] of open) if (!s.claimed) (s.value.close(), open.delete(k));
  return () => {
    if (!mine) return;
    mine.value.close();
    if (open.get(key) === mine) open.delete(key);
  };
}

/** For tests: how many sessions are open. */
export const openSessions = () => open.size;

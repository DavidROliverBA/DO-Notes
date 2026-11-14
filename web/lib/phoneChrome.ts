// On a phone, the note gets the screen while you read or write: scrolling down tucks the note's
// header away and scrolling up (or reaching the top) brings it back, as Safari does; the find
// button steps aside while the header is away and for a moment after each keystroke. NoteView
// says what's happening, and `chrome-hidden` and `typing` go on `.app` for styles/phone.css.
//
// The classes are written straight onto the element, not through App's state: they flip as you
// scroll and around every burst of typing, and each flip used to render the whole app again.

let state = { hidden: false, typing: false };
let app: HTMLElement | null = null;
const apply = () => {
  app?.classList.toggle("chrome-hidden", state.hidden);
  app?.classList.toggle("typing", state.typing);
};
const set = (next: Partial<typeof state>) => {
  if (Object.entries(next).every(([k, v]) => state[k as keyof typeof state] === v)) return;
  state = { ...state, ...next };
  apply();
};

/** App's `.app` element, given after each of its renders (React rewrites the class list when
 *  one of its own classes changes, so these are put back). */
export function bindChrome(el: HTMLElement | null): void {
  app = el;
  apply();
}

export const setChromeHidden = (hidden: boolean) => set({ hidden });

let typingTimer: ReturnType<typeof setTimeout> | undefined;
/** A keystroke in the note: the find button stays out of the way until typing pauses. */
export function noteTyping(): void {
  set({ typing: true });
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => set({ typing: false }), 1500);
}

export function resetChrome(): void {
  clearTimeout(typingTimer);
  set({ hidden: false, typing: false });
}

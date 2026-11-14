// The one test for "is this the phone layout?", shared by App, Menu, Settings, NoteView and TypePage
// so JavaScript and CSS switch at the same width.

import { useEffect, useState } from "react";

/** The phone layout's breakpoint; matches the `@media` in styles/phone.css. A phone on its side is
 *  wider than 820px but only about 400px tall: it keeps the phone layout (drawers, sheets), not
 *  three laptop columns in a strip. */
export const NARROW = "(max-width: 820px), (max-height: 500px) and (pointer: coarse)";

/** True while the window is phone-width (drawers, bottom sheets). */
export function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => matchMedia(NARROW).matches);
  useEffect(() => {
    const mq = matchMedia(NARROW);
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return narrow;
}

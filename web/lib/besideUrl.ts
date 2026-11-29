// A note open beside a board (F43 step 3): the board's own address with ?open=<note id>.

import { useEffect, useState } from "react";
import { currentSearch, noteUrl } from "./router";

const read = (): number | null => {
  const n = Number(new URLSearchParams(currentSearch()).get("open"));
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** The note the address asks to have open beside the board, kept up to date as the app navigates. */
export function useBesideParam(): number | null {
  const [value, setValue] = useState(read);
  useEffect(() => {
    const on = () => setValue(read());
    window.addEventListener("cp:navigate", on);
    window.addEventListener("popstate", on);
    return () => (window.removeEventListener("cp:navigate", on), window.removeEventListener("popstate", on));
  }, []);
  return value;
}

/** A board's address, with a note open beside it or (null) without. */
export const besideUrl = (vaultId: number, boardId: number, open: number | null) => `${noteUrl(vaultId, boardId)}${open ? `?open=${open}` : ""}`;

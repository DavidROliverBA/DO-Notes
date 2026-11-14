// The one menu: a popover by its button on a laptop, an action sheet from the bottom on a phone.
// Drawn in a portal so a scrolling sidebar can't clip it. Closes on a choice, Escape, or a tap
// outside; arrow keys move between items.
//
// Items can be lines (`separator`) and submenus (`submenu`, one level). On a laptop a submenu
// flies out beside its row: on hover after a moment, or on click, Enter or →; ← or Escape goes
// back. Moving the pointer diagonally towards an open submenu doesn't close it. On a phone,
// choosing a submenu row swaps the sheet's list for the submenu, with "‹ Back" at the top.

import { type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useNarrow } from "../lib/useNarrow";
import { Icon } from "./Icon";

export interface MenuItem {
  label: string;
  icon?: string;
  onSelect?: () => void;
  /** A link instead of an action (downloads). */
  href?: string;
  /** The link opens in a new tab (another site). */
  external?: boolean;
  danger?: boolean;
  hidden?: boolean;
  /** A line between items (label and actions unused). */
  separator?: boolean;
  /** Opens these items instead of acting (one level deep). */
  submenu?: MenuItem[];
}

/** A line between items. */
export const MENU_SEPARATOR: MenuItem = { label: "", separator: true };

/** `items` may be a function, read each time the menu opens (for menus built from live state). */
/** `trigger` replaces the icon with your own content (a labelled chip); `className` styles it. */
export function Menu({ label, icon = "more", items, size, trigger, className }: { label: string; icon?: string; items: MenuItem[] | (() => MenuItem[]); size?: number; trigger?: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const shown = open ? (typeof items === "function" ? items() : items) : [];

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`${className ?? "icon-btn"} menu-button${open ? " open" : ""}`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        title={label}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(!open);
        }}
      >
        {trigger ?? <Icon name={icon} size={size} />}
      </button>
      {open && button.current && (
        <MenuPopover
          label={label}
          items={shown}
          anchor={button.current}
          onClose={(refocus) => {
            setOpen(false);
            if (refocus) button.current?.focus();
          }}
        />
      )}
    </>
  );
}

/** Hidden items out, then lines only between items (none first, last or doubled). */
function visible(items: MenuItem[]): MenuItem[] {
  const out: MenuItem[] = [];
  for (const i of items) if (!i.hidden && (!i.separator || (out.length && !out.at(-1)!.separator))) out.push(i);
  while (out.at(-1)?.separator) out.pop();
  return out;
}

type Point = { x: number; y: number };
/** Whether the pointer, moving from `a` to `b`, is heading into `r` (inside the triangle from
 *  `a` to the near edge of `r`), so crossing other rows on the way doesn't switch submenus. */
function aiming(a: Point, b: Point, r: DOMRect): boolean {
  const edge = Math.abs(a.x - r.left) < Math.abs(a.x - r.right) ? r.left : r.right;
  const p1 = { x: edge, y: r.top - 8 };
  const p2 = { x: edge, y: r.bottom + 8 };
  const side = (p: Point, q: Point, s: Point) => (q.x - p.x) * (s.y - p.y) - (q.y - p.y) * (s.x - p.x);
  const d1 = side(a, p1, b);
  const d2 = side(p1, p2, b);
  const d3 = side(p2, a, b);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}

const OPEN_DELAY = 150; // ms of hover before a submenu opens
const AIM_GRACE = 300; // ms a submenu stays while the pointer heads for it

/** The open menu itself, placed by `anchor`: under it (or above when there's no room), lined up
 *  with its right edge, or its left with `align: "left"`. */
export function MenuPopover({ label, items, anchor, align = "right", onClose }: { label: string; items: MenuItem[]; anchor: Element; align?: "left" | "right"; onClose: (refocus?: boolean) => void }) {
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right?: number; left?: number; maxHeight: number } | null>(null);
  // The open submenu: its row's index, and whether to focus its first item (keyboard).
  const [sub, setSub] = useState<{ index: number; focus: boolean } | null>(null);
  const pop = useRef<HTMLDivElement>(null);
  const flyout = useRef<HTMLDivElement>(null);
  const narrow = useNarrow();
  const shown = visible(items);
  const close = onClose;
  const subRef = useRef(sub);
  subRef.current = sub;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hovered = useRef(-1);
  const last = useRef<Point | null>(null);
  const openSub = sub && shown[sub.index]?.submenu ? shown[sub.index] : null;
  const rowOf = (i: number) => pop.current?.querySelector<HTMLElement>(`[data-index="${i}"]`) ?? null;

  useLayoutEffect(() => {
    if (narrow) return;
    const r = anchor.getBoundingClientRect();
    const x = align === "left" ? { left: Math.max(8, r.left) } : { right: Math.max(8, innerWidth - r.right) };
    const below = innerHeight - r.bottom;
    const height = pop.current?.offsetHeight ?? 0;
    // A window shorter than the menu: it scrolls within the room on its side, 8px from the edge.
    setPos(
      below < height + 16 && r.top > below
        ? { bottom: innerHeight - r.top + 4, maxHeight: r.top - 12, ...x }
        : { top: r.bottom + 4, maxHeight: below - 12, ...x },
    );
  }, [narrow, anchor]);

  // Focus the first item once the menu shows: a popover is hidden until it's placed, and a
  // hidden item can't take focus.
  const placed = narrow || pos !== null;
  useEffect(() => {
    if (placed && !pop.current?.contains(document.activeElement)) pop.current?.querySelector<HTMLElement>(".menu-item")?.focus();
  }, [placed]);

  // On a phone the sheet's list changes in place: focus its first row (Back) going in, and the
  // submenu's row coming back.
  const cameFrom = useRef(-1);
  useEffect(() => {
    if (!narrow || !placed) return;
    const row = sub ? null : rowOf(cameFrom.current);
    (row ?? pop.current?.querySelector<HTMLElement>(".menu-item"))?.focus();
  }, [narrow, sub?.index]);

  useEffect(() => () => clearTimeout(timer.current), []);

  /** Back from the submenu to its row. */
  const back = () => {
    const s = subRef.current;
    if (!s) return;
    cameFrom.current = s.index;
    setSub(null);
    if (!narrow) rowOf(s.index)?.focus();
  };

  useEffect(() => {
    const inside = (t: Node) => !!(pop.current?.contains(t) || flyout.current?.contains(t));
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!inside(t) && !anchor.contains(t)) close();
    };
    const key = (e: KeyboardEvent) => {
      const inSub = !!flyout.current?.contains(document.activeElement) || (narrow && !!subRef.current);
      if (e.key === "Escape") {
        e.stopPropagation();
        if (subRef.current) back();
        else close(true);
      } else if (e.key === "ArrowLeft" && inSub) {
        e.preventDefault();
        back();
      } else if (e.key === "ArrowRight" && !inSub) {
        const row = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("[data-index]");
        const i = row && pop.current?.contains(row) ? Number(row.dataset.index) : -1;
        if (i >= 0 && shown[i]?.submenu) {
          e.preventDefault();
          setSub({ index: i, focus: true });
        }
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const box = flyout.current?.contains(document.activeElement) ? flyout.current : pop.current;
        const all = [...(box?.querySelectorAll<HTMLElement>(".menu-item") ?? [])];
        const i = all.indexOf(document.activeElement as HTMLElement);
        all[(i + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length]?.focus();
      }
    };
    const scroll = (e: Event) => {
      const t = e.target as Node;
      if (flyout.current?.contains(t)) return;
      if (pop.current?.contains(t)) {
        if (!narrow) setSub(null); // its row moved away
        return;
      }
      close();
    };
    const resize = () => close();
    document.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", resize);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", resize);
    };
  }, [anchor, narrow, items]);

  // Hover (laptop): a submenu row opens after a moment; another row closes it, unless the
  // pointer is on its way into the open submenu.
  const settle = () => {
    clearTimeout(timer.current);
    const i = hovered.current;
    if (i >= 0 && shown[i]?.submenu) {
      if (subRef.current?.index !== i) setSub({ index: i, focus: false });
    } else if (i >= 0) setSub(null);
  };
  const onMove = (e: ReactPointerEvent) => {
    if (narrow || e.pointerType === "touch") return;
    const row = (e.target as Element).closest<HTMLElement>("[data-index]");
    const i = row ? Number(row.dataset.index) : -1;
    const p = { x: e.clientX, y: e.clientY };
    const prev = last.current;
    last.current = p;
    if (i === hovered.current && timer.current === undefined) return;
    hovered.current = i;
    const s = subRef.current;
    if (s && i === s.index) {
      clearTimeout(timer.current);
      timer.current = undefined;
      return;
    }
    if (s && prev && flyout.current && aiming(prev, p, flyout.current.getBoundingClientRect())) {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => ((timer.current = undefined), settle()), AIM_GRACE);
      return;
    }
    if (!s && !(i >= 0 && shown[i]?.submenu)) {
      clearTimeout(timer.current);
      timer.current = undefined;
      return;
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => ((timer.current = undefined), settle()), OPEN_DELAY);
  };
  const intoFlyout = () => {
    clearTimeout(timer.current);
    timer.current = undefined;
    hovered.current = subRef.current?.index ?? -1;
  };

  const entry = (item: MenuItem, i: number, inSub: boolean): ReactNode => {
    if (item.separator) return <div key={`sep-${i}`} className="menu-sep" role="separator" />;
    const idx = inSub ? {} : { "data-index": i };
    if (item.submenu) {
      const expanded = sub?.index === i;
      return (
        <button
          key={`${i}-${item.label}`}
          type="button"
          className={`menu-item has-submenu${expanded && !narrow ? " expanded" : ""}`}
          role="menuitem"
          aria-haspopup="menu"
          aria-expanded={expanded}
          {...idx}
          onClick={(e) => {
            clearTimeout(timer.current);
            timer.current = undefined;
            // Enter or Space (detail 0) moves focus in; a click leaves it on the row.
            if (expanded && !narrow && e.detail !== 0) return;
            setSub({ index: i, focus: e.detail === 0 });
          }}
        >
          {item.icon && <Icon name={item.icon} />}
          {item.label}
          <span className="menu-chevron">
            <Icon name="chevron" size={16} />
          </span>
        </button>
      );
    }
    return item.href ? (
      <a key={`${i}-${item.label}`} className={`menu-item${item.danger ? " danger" : ""}`} href={item.href} role="menuitem" {...idx} onClick={() => close()} {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
        {item.icon && <Icon name={item.icon} />}
        {item.label}
      </a>
    ) : (
      <button
        key={`${i}-${item.label}`}
        type="button"
        className={`menu-item${item.danger ? " danger" : ""}`}
        role="menuitem"
        {...idx}
        onClick={() => {
          close();
          item.onSelect?.();
        }}
      >
        {item.icon && <Icon name={item.icon} />}
        {item.label}
      </button>
    );
  };

  const subItems = openSub ? visible(openSub.submenu!.map((s) => ({ ...s, submenu: undefined }))) : [];
  const sheetList: ReactNode =
    narrow && openSub ? (
      <>
        <button type="button" className="menu-item menu-back" onClick={back}>
          <Icon name="chevron-left" />
          Back
        </button>
        {subItems.map((item, i) => entry(item, i, true))}
      </>
    ) : (
      shown.map((item, i) => entry(item, i, false))
    );

  return createPortal(
    // React events bubble out of portals to the button's ancestors (a tree row that toggles
    // or drags); stop them at the menu.
    <div className="menu-layer" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      {narrow ? (
        <div className="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
          <div ref={pop} className="menu sheet" role="menu" aria-label={openSub ? openSub.label : label}>
            {sheetList}
            <button type="button" className="menu-item menu-cancel" onClick={() => close(true)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <div ref={pop} className="menu popover" role="menu" aria-label={label} style={pos ?? { visibility: "hidden", top: 0, right: 0 }} onPointerMove={onMove}>
            {shown.map((item, i) => entry(item, i, false))}
          </div>
          {openSub && sub && (
            <Flyout key={sub.index} ref={flyout} label={openSub.label} row={rowOf(sub.index)} focus={sub.focus} onPointerEnter={intoFlyout}>
              {subItems.map((item, i) => entry(item, i, true))}
            </Flyout>
          )}
        </>
      )}
    </div>,
    document.body,
  );
}

/** A submenu beside its row: to the right, or the left when there's no room; inside the window,
 *  scrolling when it's taller than the window. */
function Flyout({ ref, label, row, focus, onPointerEnter, children }: { ref: RefObject<HTMLDivElement | null>; label: string; row: HTMLElement | null; focus: boolean; onPointerEnter: () => void; children: ReactNode }) {
  const [pos, setPos] = useState<{ top: number; left: number; maxHeight: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const menu = row?.closest(".menu");
    if (!el || !row || !menu) return;
    const r = row.getBoundingClientRect();
    const m = menu.getBoundingClientRect();
    const w = el.offsetWidth;
    const maxHeight = innerHeight - 16;
    const h = Math.min(el.scrollHeight + 2, maxHeight);
    let left = m.right - 2;
    if (left + w > innerWidth - 8) left = m.left - w + 2; // no room on the right: the other side
    left = Math.max(8, Math.min(left, innerWidth - 8 - w));
    const top = Math.max(8, Math.min(r.top - 5, innerHeight - 8 - h));
    setPos({ top, left, maxHeight });
  }, [row]);
  useEffect(() => {
    if (pos && focus) ref.current?.querySelector<HTMLElement>(".menu-item")?.focus();
  }, [pos !== null]);
  return (
    <div ref={ref} className="menu popover submenu" role="menu" aria-label={label} style={pos ?? { visibility: "hidden", top: 0, left: 0 }} onPointerEnter={onPointerEnter}>
      {children}
    </div>
  );
}

// A menu opened from code (the editor's block handle lives in CodeMirror, outside React):
// menuAt(el, label, items) shows it by `el`; <MenuHost /> (in <Overlays />) draws it.
type Floating = { id: number; anchor: Element; label: string; items: MenuItem[]; onClose?: (refocus: boolean) => void };
let floating: Floating | null = null;
let floatSeq = 0;
const floatListeners = new Set<() => void>();
const setFloating = (f: Floating | null) => ((floating = f), floatListeners.forEach((l) => l()));

/** Open a menu by `anchor`, lined up with its left edge; `onClose` runs however it closes. */
export function menuAt(anchor: Element, label: string, items: MenuItem[], onClose?: (refocus: boolean) => void): void {
  floating?.onClose?.(false);
  setFloating({ id: ++floatSeq, anchor, label, items, onClose });
}

export function MenuHost() {
  const f = useSyncExternalStore(
    (l) => (floatListeners.add(l), () => void floatListeners.delete(l)),
    () => floating,
  );
  if (!f) return null;
  return (
    <MenuPopover
      key={f.id}
      label={f.label}
      items={f.items}
      anchor={f.anchor}
      align="left"
      onClose={(refocus) => {
        if (floating?.id !== f.id) return;
        setFloating(null);
        f.onClose?.(!!refocus);
      }}
    />
  );
}

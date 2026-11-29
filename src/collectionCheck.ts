// Check a whole collection (F44 step 4): one report of the notes whose knowledge fields say
// something needs looking at. Nothing here asks a model or changes a note; it reads what the
// notes already say (their properties, `notes.verified_hash`, and the graph's relationships).
//
//   stale        past their `stale_after` date
//   changed      changed since they were marked as verified (src/trust.ts)
//   unknown      verified somewhere else (an import), so a later change can't be told
//   deprecated   `status: deprecated`, and other notes that aren't deprecated still link to them
//   contradicts  pairs of notes one of which says it contradicts the other
//   undescribed  no `description`
//   unverified   never marked as verified
//
// Boards, type notes and the Relationships note aren't notes to check. Daily notes are left out
// of the last two lists, which would otherwise be mostly them.

import { isCanvasPath } from "./canvas";
import { sql } from "./db";
import { graph } from "./graph";
import { DAILY } from "./graphParts";
import { vaultKinds } from "./relationshipIndex";
import { phraseNamed, RELATIONSHIPS_NOTE } from "./relationships";
import { settings } from "./settings";
import { contentHash, verifications } from "./trust";
import { TYPES_FOLDER } from "./types";

export const CHECKS = ["stale", "changed", "unknown", "deprecated", "contradicts", "undescribed", "unverified"] as const;
export type CheckKey = (typeof CHECKS)[number];

export interface CheckNote {
  id: number;
  path: string;
  title: string;
  type: string | null;
}
export interface CheckLine extends CheckNote {
  /** stale: the date it went stale. changed, unknown: when it was last verified, and by whom. */
  date?: string;
  by?: string;
  /** deprecated: the notes still linking to it. contradicts: the note it contradicts. */
  others?: CheckNote[];
}
export interface CheckSection {
  key: CheckKey;
  /** How many there are; `lines` may hold fewer (the limit asked for). */
  count: number;
  lines: CheckLine[];
}
export interface CollectionCheck {
  /** The day the dates were read against, in the server's time zone. */
  day: string;
  /** How many notes were looked at. */
  checked: number;
  sections: CheckSection[];
}

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: settings.timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const blank = (v: unknown) => v === null || v === undefined || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && !v.length);
/** A date property as its day: `2027-01-01`, or an instant's date. */
const dayOf = (v: unknown) => /^\d{4}-\d{2}-\d{2}/.exec(typeof v === "string" ? v.trim() : v instanceof Date ? v.toISOString() : "")?.[0] ?? null;

interface Row {
  id: number;
  path: string;
  title: string;
  type: string | null;
  frontmatter: Record<string, unknown> | null;
  verified_hash: string | null;
  /** Only read for notes that were verified here, to tell whether they have changed. */
  content: string | null;
}

export async function checkCollection(vaultId: number, opts: { only?: CheckKey; limit?: number; day?: string } = {}): Promise<CollectionCheck> {
  const limit = opts.limit ?? 500;
  const day = opts.day ?? today();
  const all = await sql<Row[]>`
    select id, path, title, type_name as type, frontmatter, verified_hash,
           case when verified_hash is not null and frontmatter ? 'verified' then content end as content
    from notes where vault_id = ${vaultId} order by lower(title), id`;
  const rows = all.filter((r) => !isCanvasPath(r.path) && !r.path.startsWith(`${TYPES_FOLDER}/`) && r.path !== RELATIONSHIPS_NOTE);
  const byId = new Map(rows.map((r) => [Number(r.id), r]));
  const note = (r: Row): CheckNote => ({ id: Number(r.id), path: r.path, title: r.title, type: r.type ?? null });
  const lists: Record<CheckKey, CheckLine[]> = { stale: [], changed: [], unknown: [], deprecated: [], contradicts: [], undescribed: [], unverified: [] };
  const deprecated = new Set<number>();

  for (const r of rows) {
    const fm = r.frontmatter ?? {};
    const stale = dayOf(fm.stale_after);
    // Stale from the start of that day, as the bundle writes it (00:00 UTC of the date).
    if (stale && stale <= day) lists.stale.push({ ...note(r), date: stale });
    const events = verifications(fm);
    const last = events[events.length - 1];
    if (!last) {
      if (!DAILY.test(r.path)) lists.unverified.push(note(r));
    } else if (!r.verified_hash) lists.unknown.push({ ...note(r), date: last.at || undefined, by: last.by });
    else if (r.content !== null && contentHash(r.content) !== r.verified_hash) lists.changed.push({ ...note(r), date: last.at || undefined, by: last.by });
    if (blank(fm.description) && !DAILY.test(r.path)) lists.undescribed.push(note(r));
    if (typeof fm.status === "string" && fm.status.trim().toLowerCase() === "deprecated") deprecated.add(Number(r.id));
  }
  lists.stale.sort((a, b) => a.date!.localeCompare(b.date!));

  if (!opts.only || opts.only === "deprecated" || opts.only === "contradicts") {
    const [{ edges }, { kinds }] = await Promise.all([graph(vaultId), vaultKinds(vaultId)]);
    const linkedFrom = new Map<number, CheckNote[]>();
    const pairs = new Set<string>();
    for (const e of edges) {
      const from = byId.get(e.source);
      const to = byId.get(e.target);
      if (!from || !to) continue;
      if (deprecated.has(e.target) && !deprecated.has(e.source)) linkedFrom.set(e.target, [...(linkedFrom.get(e.target) ?? []), note(from)]);
      const says = (e.label ?? "").split(", ").some((name) => phraseNamed(kinds, name)?.kind.rel === "contradicts");
      const pair = [e.source, e.target].sort((a, b) => a - b).join(" ");
      if (says && !pairs.has(pair)) {
        pairs.add(pair);
        lists.contradicts.push({ ...note(from), others: [note(to)] });
      }
    }
    for (const r of rows) {
      const others = linkedFrom.get(Number(r.id));
      if (others) lists.deprecated.push({ ...note(r), others: others.sort((a, b) => a.title.localeCompare(b.title)) });
    }
    lists.contradicts.sort((a, b) => a.title.localeCompare(b.title));
  }

  return {
    day,
    checked: rows.length,
    sections: CHECKS.filter((k) => !opts.only || k === opts.only).map((key) => ({ key, count: lists[key].length, lines: lists[key].slice(0, limit) })),
  };
}

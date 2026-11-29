// Arrows a board draws by itself (F43/F44): when a note is put on a board, the relationships and
// links it has with the notes already there. Pure, so it's unit-tested; the board asks the server
// for the note's links (`/notes/:id/links`) and writes the arrows.

export interface NoteLinks {
  /** Notes that link here, each with the properties the link is in (none: a link in the text). */
  backlinks: { id: number; properties: string[] }[];
  /** Notes this one links to, in its text or its properties. */
  outgoing: { id: number | null }[];
  /** This note's relationships: the property and the note it names. */
  relations: { property: string; id: number }[];
}

export interface FoundArrow {
  from: number;
  to: number;
  /** The kind of relationship, in the collection's words; null for a plain link. */
  label: string | null;
}

/** The arrows between a note and the others on the board: one each way at most, a relationship's
 *  kind as its label (several kinds joined), a plain link with none. */
export function arrowsFor(noteId: number, links: NoteLinks, onBoard: Set<number>, labelOf: (property: string) => string): FoundArrow[] {
  const out = new Map<string, { from: number; to: number; labels: string[] }>();
  const add = (from: number, to: number, label: string | null) => {
    if (from === to || !onBoard.has(from) || !onBoard.has(to)) return;
    const k = `${from}>${to}`;
    const a = out.get(k) ?? { from, to, labels: [] };
    if (label && !a.labels.includes(label)) a.labels.push(label);
    out.set(k, a);
  };
  for (const r of links.relations) add(noteId, r.id, labelOf(r.property));
  for (const o of links.outgoing) if (o.id !== null) add(noteId, o.id, null);
  for (const b of links.backlinks) {
    if (!b.properties.length) add(b.id, noteId, null);
    for (const p of b.properties) add(b.id, noteId, labelOf(p));
  }
  return [...out.values()].map((a) => ({ from: a.from, to: a.to, label: a.labels.length ? a.labels.join(", ") : null }));
}

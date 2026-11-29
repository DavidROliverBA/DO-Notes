// Boards to boxes (F42 step 7): the map replaces boards (F11). Each board becomes a box, a hub
// note with the board's name, and what was on it becomes part of it:
//
//   a note card          that note, now part of the box (it keeps its other places)
//   a board card         that board's box, inside this one
//   a group              a box inside the box, named after its label
//   a text card          a short note with its text (titled from its first line)
//   a link card          a Weblink note
//   a picture or file    a note showing it
//   an arrow             a relationship: its label's kind (added to the collection if new), else Relates to
//   where cards were     the box's order (reading order), and their places for Arrange off
//
// Colours are dropped (types give the colour). Before anything changes, a restore point keeps
// every touched note's text, the boards themselves (they go to Trash) and the map's layout, so
// Undo puts the boards back exactly for 30 days; a note edited since keeps its edits and loses
// only what the conversion added.

import { kebabId } from "./aixfId";
import { HttpError } from "./auth";
import { type Canvas, isCanvasPath, parseCanvas } from "./canvas";
import { sql } from "./db";
import { emit } from "./events";
import { getLayout, setLayout } from "./map";
import { parseFrontmatter, titleFromPath } from "./markdown";
import * as notes from "./notes";
import { withProperties } from "./props";
import { addKinds, vaultKinds } from "./relationshipIndex";
import { phraseNamed } from "./relationships";
import { linkTargets } from "./types";
import { UNDO_DAYS, undoRestorePoint } from "./hubs";

export interface BoardIn {
  id: number;
  path: string;
  title: string;
  canvas: Canvas;
}

export interface BoxItem {
  node: string;
  kind: "note" | "board" | "text" | "link" | "file" | "group";
  /** The existing note it is (a note card), else null: a new note is made. */
  noteId: number | null;
  title: string;
  /** For a new note: its text below the frontmatter. */
  body?: string;
  url?: string;
  /** The group node it's in, or null for the board's box itself. */
  in: string | null;
  x: number;
  y: number;
}

export interface BoxPlan {
  board: { id: number; path: string };
  hub: { title: string; path: string };
  items: BoxItem[];
  relations: { from: string; to: string; key: string; label: string }[];
}

export interface BoardsPlan {
  boxes: BoxPlan[];
  /** Arrow labels that aren't a kind yet: added to the collection's Relationships note. */
  newKinds: string[];
}

const folderOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const rectOf = (n: Record<string, unknown>) => ({ x: num(n.x), y: num(n.y), w: num(n.width) || 250, h: num(n.height) || 60 });

/** A short title from a text card: its first line, without Markdown marks. */
export function titleFromText(text: string): string {
  const line = text.split("\n").map((l) => l.replace(/^#+\s*|[*_`>[\]]/g, "").trim()).find(Boolean) ?? "";
  return (line.length > 60 ? `${line.slice(0, 57).trimEnd()}…` : line).replace(/[/\\:]/g, "-") || "Card";
}

/** What converting these boards would do. Pure: the preview and the conversion share it. */
export function planBoards(boards: BoardIn[], byPath: Map<string, { id: number; title: string }>, takenTitles: Set<string>, knownKinds: (label: string) => string | null, flatten: boolean): BoardsPlan {
  const taken = new Set([...takenTitles].map((t) => t.toLowerCase()));
  const claim = (want: string, hint: string) => {
    for (const t of [want, `${want} (${hint})`]) if (!taken.has(t.toLowerCase())) return taken.add(t.toLowerCase()), t;
    for (let i = 2; ; i++) if (!taken.has(`${want} (${hint}) ${i}`.toLowerCase())) return taken.add(`${want} (${hint}) ${i}`.toLowerCase()), `${want} (${hint}) ${i}`;
  };
  const hubOf = new Map<string, string>(); // board path (lower) → hub title
  const hubs = boards.map((b) => {
    const title = claim(b.title, "board");
    hubOf.set(b.path.toLowerCase(), title);
    return { title, path: `${flatten ? "" : folderOf(b.path)}${title}.md` };
  });
  const newKinds = new Set<string>();
  const boxes = boards.map((b, i): BoxPlan => {
    const groups = b.canvas.nodes.filter((n) => n.type === "group");
    const area = (n: Record<string, unknown>) => rectOf(n).w * rectOf(n).h;
    // The smallest group a node's centre is in (not itself).
    const groupOf = (n: Record<string, unknown>) => {
      const r = rectOf(n);
      const cx = r.x + r.w / 2;
      const cy = r.y + r.h / 2;
      const holds = (g: Record<string, unknown>) => {
        const { x, y, w, h } = rectOf(g);
        return cx >= x && cy >= y && cx <= x + w && cy <= y + h;
      };
      const hit = groups.filter((g) => g.id !== n.id && area(g) > area(n) && holds(g)).sort((a, c) => area(a) - area(c))[0];
      return hit ? hit.id : null;
    };
    const items: BoxItem[] = [];
    for (const n of b.canvas.nodes) {
      const { x, y } = rectOf(n);
      const base = { node: n.id, in: groupOf(n), x, y };
      if (n.type === "group") items.push({ ...base, kind: "group", noteId: null, title: claim(typeof n.label === "string" && n.label.trim() ? n.label.trim() : "Group", b.title) });
      else if (n.type === "text") {
        const text = typeof n.text === "string" ? n.text : "";
        items.push({ ...base, kind: "text", noteId: null, title: claim(titleFromText(text), b.title), body: text });
      } else if (n.type === "link") {
        const url = typeof n.url === "string" ? n.url : "";
        let host = url;
        try {
          host = new URL(url).hostname.replace(/^www\./, "");
        } catch {}
        items.push({ ...base, kind: "link", noteId: null, title: claim(host || "Link", b.title), url });
      } else if (n.type === "file" && typeof n.file === "string") {
        const file = n.file;
        if (isCanvasPath(file) && hubOf.has(file.toLowerCase())) items.push({ ...base, kind: "board", noteId: null, title: hubOf.get(file.toLowerCase())! });
        else if (/\.md$/i.test(file) && byPath.has(file.toLowerCase())) {
          const hit = byPath.get(file.toLowerCase())!;
          items.push({ ...base, kind: "note", noteId: hit.id, title: hit.title });
        } else items.push({ ...base, kind: "file", noteId: null, title: claim(titleFromPath(file.split("/").pop()!.replace(/\.[^.]+$/, ".md")), b.title), body: `![[${file}]]` });
      }
    }
    const nodes = new Set(items.map((it) => it.node));
    const relations = b.canvas.edges
      .filter((e) => nodes.has(e.fromNode as string) && nodes.has(e.toNode as string) && e.fromNode !== e.toNode)
      .map((e) => {
        const label = typeof e.label === "string" ? e.label.trim() : "";
        const known = label ? knownKinds(label) : "relates-to";
        if (label && !known) newKinds.add(label);
        return { from: e.fromNode as string, to: e.toNode as string, key: known ?? kebabId(label), label: label || "Relates to" };
      });
    return { board: { id: b.id, path: b.path }, hub: hubs[i]!, items, relations };
  });
  return { boxes, newKinds: [...newKinds] };
}

// ── against the database ────────────────────────────────────────────────────────────────────

async function load(vaultId: number, only?: Set<number>) {
  const rows = await sql<{ id: number; path: string; title: string; content: string }[]>`select id, path, title, content from notes where vault_id = ${vaultId}`;
  const boards: BoardIn[] = [];
  for (const r of rows) {
    if (!isCanvasPath(r.path) || (only && !only.has(Number(r.id)))) continue;
    const c = parseCanvas(r.content);
    if (c) boards.push({ id: Number(r.id), path: r.path, title: r.title, canvas: c });
  }
  const [v] = await sql`
    select exists(select 1 from vault_git g where g.vault_id = ${vaultId}) as git,
           exists(select 1 from vault_folder f where f.vault_id = ${vaultId}) as folder,
           relationships_at is not null as placed
    from vaults where id = ${vaultId}`;
  const { kinds } = await vaultKinds(vaultId);
  const known = (label: string) => phraseNamed(kinds, label)?.kind.rel ?? null;
  const byPath = new Map(rows.filter((r) => !isCanvasPath(r.path)).map((r) => [r.path.toLowerCase(), { id: Number(r.id), title: r.title }]));
  const titles = new Set(rows.filter((r) => !isCanvasPath(r.path)).map((r) => r.title));
  // A collection still in folders keeps the boxes beside their board; one placed by relationships
  // (or not mirroring files) puts them at the top.
  const flatten = !!v?.placed && !v.git && !v.folder;
  return { rows, boards, plan: planBoards(boards, byPath, titles, known, flatten) };
}

export async function previewBoards(vaultId: number) {
  const { plan } = await load(vaultId);
  return {
    boards: plan.boxes.map((b) => ({
      board: titleFromPath(b.board.path),
      box: b.hub.title,
      notes: b.items.filter((i) => i.kind === "note").length,
      made: b.items.filter((i) => i.noteId === null && i.kind !== "board").length,
      groups: b.items.filter((i) => i.kind === "group").length,
      relations: b.relations.length,
    })),
    newKinds: plan.newKinds,
  };
}

const linkTo = (title: string) => `[[${title}]]`;

/** Add a link to a property (a list when it has one already). */
function addLink(content: string, key: string, link: string): string {
  const fm = parseFrontmatter(content).data;
  const k = Object.keys(fm).find((x) => kebabId(x) === kebabId(key)) ?? key;
  const had = fm[k];
  const list = (Array.isArray(had) ? had : had ? [had] : []).map(String);
  if (list.some((l) => linkTargets(l)[0]?.toLowerCase() === linkTargets(link)[0]?.toLowerCase())) return content;
  return withProperties(content, { [k]: list.length ? [...list, link] : link });
}
function removeLink(content: string, key: string, link: string): string {
  const fm = parseFrontmatter(content).data;
  const k = Object.keys(fm).find((x) => kebabId(x) === kebabId(key));
  if (!k) return content;
  const list = (Array.isArray(fm[k]) ? fm[k] : [fm[k]]).map(String).filter((l) => linkTargets(l)[0]?.toLowerCase() !== linkTargets(link)[0]?.toLowerCase());
  return withProperties(content, { [k]: list.length === 0 ? null : list.length === 1 ? list[0] : list });
}

interface BoardsSnapshot {
  before: { id: number; content: string }[];
  after: Record<string, string>;
  made: number[];
  trashed: number[];
  added: Record<string, { key: string; link: string }[]>;
  layout: { note: number; ord: number | null; x: number | null; y: number | null }[];
}

/** Turn every board in the collection (or only these) into a box. `restorePoint` false: an import
 *  doing it for the boards it brought. */
export async function convertBoards(vaultId: number, userId: number, restorePoint = true, only?: Set<number>): Promise<{ restorePoint: number | null; boxes: number; made: number; relations: number }> {
  const { rows, plan } = await load(vaultId, only);
  if (!plan.boxes.length) throw new HttpError(400, "There are no boards to turn into boxes");
  const touched = new Set<number>();
  for (const b of plan.boxes) {
    for (const it of b.items) if (it.noteId !== null) touched.add(it.noteId);
  }
  const layoutBefore = (await getLayout(vaultId)).filter((l) => touched.has(l.note));
  const before = rows.filter((r) => touched.has(Number(r.id))).map((r) => ({ id: Number(r.id), content: r.content }));
  const rp = restorePoint
    ? Number(((await sql`insert into restore_points (vault_id, kind, data, created_by) values (${vaultId}, 'boards', ${sql.json({ before, after: {}, made: [], trashed: [], added: {}, layout: layoutBefore } as never)}, ${userId}) returning id`) as unknown as [{ id: number }])[0].id)
    : null;

  if (plan.newKinds.length) await addKinds(vaultId, userId, plan.newKinds.map((label) => ({ label, inverse: label, hint: "From an arrow on a board" })), "boards");
  const made: number[] = [];
  const trashed: number[] = [];
  const added: Record<string, { key: string; link: string }[]> = {};
  const note = (it: BoxItem, hub: string) => (it.kind === "board" ? hub : it.title);
  const titleId = new Map<string, number>();
  const make = async (path: string, content: string) => {
    const n = await notes.createNote(vaultId, userId, await notes.freeNotePath(vaultId, path), content);
    made.push(n.id);
    titleId.set(titleFromPath(n.path).toLowerCase(), n.id);
    return n.id;
  };
  const say = async (id: number, key: string, link: string) => {
    await notes.overwriteContent(id, (c) => addLink(c, key, link), userId, "boards");
    if (touched.has(id)) (added[id] ??= []).push({ key, link });
  };
  let relations = 0;
  // Every hub first, so a board on a board can be put inside its box.
  for (const b of plan.boxes) await make(b.hub.path, `# ${b.hub.title}\n`);
  for (const [i, b] of plan.boxes.entries()) {
    const dir = folderOf(b.hub.path);
    const container = (it: BoxItem) => (it.in ? b.items.find((x) => x.node === it.in)!.title : b.hub.title);
    const idOf = new Map<string, number>();
    // Groups outermost first, then everything else.
    const ordered = [...b.items].sort((a, c) => Number(c.kind === "group") - Number(a.kind === "group") || (a.in ? 1 : 0) - (c.in ? 1 : 0));
    for (const it of ordered) {
      const partOf = `---\npart-of: "${linkTo(container(it))}"\n`;
      if (it.kind === "note") {
        await say(it.noteId!, "part-of", linkTo(container(it)));
        idOf.set(it.node, it.noteId!);
      } else if (it.kind === "board") {
        const id = titleId.get(it.title.toLowerCase())!;
        await notes.overwriteContent(id, (c) => addLink(c, "part-of", linkTo(container(it))), userId, "boards");
        idOf.set(it.node, id);
      } else if (it.kind === "link") idOf.set(it.node, await make(`${dir}${it.title}.md`, `${partOf}type: Weblink\nurl: ${JSON.stringify(it.url ?? "")}\n---\n# ${it.title}\n`));
      else idOf.set(it.node, await make(`${dir}${it.title}.md`, `${partOf}---\n${it.kind === "group" ? `# ${it.title}\n` : `${it.body ?? ""}\n`}`));
    }
    for (const r of b.relations) {
      const from = idOf.get(r.from);
      const to = b.items.find((x) => x.node === r.to);
      if (from === undefined || !to) continue;
      await say(from, r.key, linkTo(note(to, to.title)));
      relations++;
    }
    // Where the cards were: the box's order, and their places for Arrange off (boards side by side).
    const placed = b.items.filter((it) => idOf.has(it.node));
    const minX = Math.min(0, ...placed.map((it) => it.x));
    const minY = Math.min(0, ...placed.map((it) => it.y));
    const order = [...placed].sort((a, c) => Math.round(a.y / 40) - Math.round(c.y / 40) || a.x - c.x);
    await setLayout(vaultId, order.map((it, k) => ({ note: idOf.get(it.node)!, ord: k, x: it.x - minX + i * 2400, y: it.y - minY })), userId);
    trashed.push(await notes.deleteNote(vaultId, b.board.id, userId));
  }
  if (rp !== null) {
    const after = await sql<{ id: number; content: string }[]>`select id, content from notes where vault_id = ${vaultId} and id = any(${[...touched, 0]}::bigint[])`;
    const data: BoardsSnapshot = { before, after: Object.fromEntries(after.map((n) => [String(n.id), n.content])), made, trashed, added, layout: layoutBefore };
    await sql`update restore_points set data = ${sql.json(data as never)} where id = ${rp}`;
  }
  emit(vaultId, { type: "vault.changed" });
  return { restorePoint: rp, boxes: plan.boxes.length, made: made.length, relations };
}

/** Undo turning boards into boxes: the notes it made go to Trash, the boards come back from it,
 *  and notes it changed are put back (keeping later edits, losing only what it added). */
export async function undoBoards(vaultId: number, id: number, userId: number): Promise<{ boards: number; keptEdits: string[] }> {
  const [rp] = await sql`select data from restore_points where id = ${id} and vault_id = ${vaultId} and kind = 'boards' and undone_at is null and created_at > now() - make_interval(days => ${UNDO_DAYS})`;
  if (!rp) throw new HttpError(404, "That can't be undone any more");
  const d = rp.data as BoardsSnapshot;
  for (const nid of d.made) await notes.deleteNote(vaultId, nid, userId).catch(() => {});
  for (const t of d.trashed) await notes.restoreNote(vaultId, t, userId).catch(() => {});
  const keptEdits: string[] = [];
  for (const n of d.before) {
    const [cur] = await sql`select content, title from notes where id = ${n.id} and vault_id = ${vaultId}`;
    if (!cur || cur.content === n.content) continue;
    if (cur.content === d.after[String(n.id)]) await notes.overwriteContent(n.id, n.content, userId, "undo");
    else {
      await notes.overwriteContent(n.id, (c) => (d.added[String(n.id)] ?? []).reduce((t, a) => removeLink(t, a.key, a.link), c), userId, "undo");
      keptEdits.push(cur.title);
    }
  }
  if (d.layout.length) await setLayout(vaultId, d.layout, userId);
  await sql`update restore_points set undone_at = now() where id = ${id}`;
  emit(vaultId, { type: "vault.changed" });
  return { boards: d.trashed.length, keptEdits };
}

/** Undo a restore point of either kind: folders to hubs, or boards to boxes. */
export async function undoAny(vaultId: number, id: number, userId: number) {
  const [rp] = await sql`select kind from restore_points where id = ${id} and vault_id = ${vaultId}`;
  if (!rp) throw new HttpError(404, "That can't be undone any more");
  if (rp.kind === "knowledge") return (await import("./knowledge")).undoKnowledge(vaultId, id, userId);
  if (rp.kind === "boxboards") return (await import("./boxBoards")).undoBoxBoards(vaultId, id, userId);
  return rp.kind === "boards" ? undoBoards(vaultId, id, userId) : undoRestorePoint(vaultId, id, userId);
}

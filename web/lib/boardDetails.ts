// What a note card shows under its text (F43 step 4): the note's properties, as short
// "name value" pairs. Its type and tags come from the note list; these come from its frontmatter.

/** Properties that are shown some other way (type, tags, the note's look) or aren't for reading. */
const HIDDEN = new Set(["tags", "tag", "aliases", "alias", "type", "icon", "cover", "width", "title", "id", "cssclasses", "cssclass", "publish", "position"]);
const MAX = 4;

/** A value as a few words: a link without its brackets, a list joined with commas. */
function words(v: unknown): string {
  if (typeof v === "string") return v.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, "$2").trim();
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (Array.isArray(v)) return v.map(words).filter(Boolean).join(", ");
  return "";
}

/** The first few properties worth showing on a card, in the order the note has them. */
export function cardProps(frontmatter: Record<string, unknown> | null | undefined): { name: string; value: string }[] {
  const out: { name: string; value: string }[] = [];
  for (const [name, v] of Object.entries(frontmatter ?? {})) {
    if (HIDDEN.has(name.toLowerCase())) continue;
    const value = words(v);
    if (!value) continue;
    out.push({ name, value: value.length > 60 ? `${value.slice(0, 59)}…` : value });
    if (out.length === MAX) break;
  }
  return out;
}

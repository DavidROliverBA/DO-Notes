// A note's trust level (F44 step 3), from its `verified` property: OKF's list of verification
// events, `{by, at}`, where `by` is `human:<id>` for a person and `<producer>/<version>` for a
// model. No current event: unverified. Only models (or a `team:`): checked by an assistant. Any
// person: reviewed.
//
// Only *current* events count (OKF v0.3 §5.3): a check covers the text it read, not a later
// rewrite. Marking a note verified is itself a save, so "changed since it was verified" can't be
// read from the time of the last save. Instead the server keeps a hash of what the note said when
// it was marked (`notes.verified_hash`: its properties without `verified` and `id`, and its text);
// the note has changed when its hash no longer matches, and then no mark is current. While it
// matches, the marks made since the text last changed are current (`notes.verified_since`), and
// so are those at or after the note's own `generated.at`, when it says one (an imported bundle's).

import { createHash } from "node:crypto";
import { kebabId } from "./aixfId";
import { parseFrontmatter } from "./markdown";
import { withProperties } from "./props";

export interface Verification {
  by: string;
  at: string;
}

export interface Trust {
  tier: "unverified" | "machine-confirmed" | "human-reviewed";
  /** The latest event. */
  by: string | null;
  at: string | null;
  /** The note has changed since it was last marked verified here. */
  changed: boolean;
}

const text = (v: unknown) => (v instanceof Date ? v.toISOString().replace(/\.\d+Z$/, "Z") : typeof v === "string" || typeof v === "number" ? String(v) : "");

/** The note's verification events, oldest first. A single map stands for a list of one (OKF). */
export function verifications(frontmatter: Record<string, unknown> | null | undefined): Verification[] {
  const v = frontmatter?.verified;
  const list = Array.isArray(v) ? v : v && typeof v === "object" ? [v] : [];
  return list.filter((e): e is Record<string, unknown> => !!e && typeof e === "object" && !!text((e as Record<string, unknown>).by)).map((e) => ({ by: text(e.by), at: text(e.at) }));
}

const sorted = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sorted) : v instanceof Date ? v.toISOString() : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted((v as Record<string, unknown>)[k])])) : v;

/** What the note says, for telling whether it has changed: everything but `verified`, and but
 *  its `id`, which names the note and can be given to it later (Settings → AI-XF ids). */
export function contentHash(md: string): string {
  const { data, body } = parseFrontmatter(md);
  const { verified: _verified, id: _id, ...rest } = data;
  return createHash("sha256").update(`${JSON.stringify(sorted(rest))}\n${body.replace(/\s+$/, "")}`).digest("hex");
}

/** An OKF timestamp as milliseconds: a date-time with an offset, or a date only (00:00 UTC that
 *  day, OKF v0.3 §5). A date-time with no offset is read as UTC, never as this machine's zone. */
export function instantMs(v: unknown): number | null {
  const s = text(v).trim();
  if (!s) return null;
  const t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00Z` : /T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/i.test(s) ? `${s}Z` : s);
  return Number.isNaN(t) ? null : t;
}

/** The events that give a tier (OKF v0.3 §5.2, §5.3): each has a `by` and a readable `at`, at or
 *  after `floor` (the last change to what was checked), when there is one. */
export function currentEvents(events: Verification[], floor: number | null): Verification[] {
  return events.filter((e) => {
    const t = instantMs(e.at);
    return t !== null && (floor === null || t >= floor);
  });
}

const tierOf = (events: Verification[]): Trust["tier"] =>
  !events.length ? "unverified" : events.some((e) => e.by.startsWith("human:")) ? "human-reviewed" : "machine-confirmed";

export function trustOf(md: string, verifiedHash: string | null | undefined, verifiedSince?: Date | string | null): Trust {
  if (!/^---\r?\n[\s\S]*?^verified\s*:/m.test(md)) return { tier: "unverified", by: null, at: null, changed: false };
  const data = parseFrontmatter(md).data;
  const events = verifications(data);
  const last = events[events.length - 1];
  if (!last) return { tier: "unverified", by: null, at: null, changed: false };
  const changed = !!verifiedHash && verifiedHash !== contentHash(md);
  const gen = data.generated && typeof data.generated === "object" ? instantMs((data.generated as Record<string, unknown>).at) : null;
  const since = verifiedSince ? instantMs(verifiedSince instanceof Date ? verifiedSince.toISOString() : verifiedSince) : null;
  const floor = gen !== null || since !== null ? Math.max(gen ?? Number.NEGATIVE_INFINITY, since ?? Number.NEGATIVE_INFINITY) : null;
  return {
    tier: changed ? "unverified" : tierOf(currentEvents(events, floor)),
    by: last.by,
    at: last.at || null,
    changed,
  };
}

/** A person as OKF names an actor. */
export const humanActor = (user: { id: number; name: string }) => `human:${kebabId(user.name) || `user-${user.id}`}`;

/** A model as OKF names an actor, `<producer>/<version>`: its own name when that has both parts
 *  (`mistral/small-3`), else who serves it and its name (`anthropic/claude-haiku-5-5`). */
export function modelActor(provider: string, model: string): string {
  const clean = (s: string) => s.trim().replace(/[^A-Za-z0-9._/-]+/g, "-").replace(/^[-/]+|[-/]+$/g, "");
  const m = clean(model);
  if (!m) return `${clean(provider) || "assistant"}/unknown`;
  return m.includes("/") ? m : `${clean(provider) || "assistant"}/${m}`;
}

/** An instant as OKF writes one: to the second, in UTC. */
export const instantNow = (d = new Date()) => d.toISOString().replace(/\.\d+Z$/, "Z");

/** The note with one more verification event. */
export function withVerified(md: string, by: string, at: string): string {
  return withProperties(md, { verified: [...verifications(parseFrontmatter(md).data), { by, at }] });
}

/** The note without its latest verification event (Undo); the property goes with the last one. */
export function withoutLastVerified(md: string): string {
  const events = verifications(parseFrontmatter(md).data);
  if (!events.length) return md;
  return withProperties(md, { verified: events.length > 1 ? events.slice(0, -1) : null });
}

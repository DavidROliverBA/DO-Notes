// web/lib/liveSession.ts: one live session per open note, even when React runs a memo twice or
// throws a render away.
import { expect, test } from "bun:test";
import { claimSession, openSessions, sessionFor } from "../web/lib/liveSession";

const fake = () => {
  const s = { closed: 0, close: () => void s.closed++ };
  return s;
};

test("the same key gets the same session; leaving closes it once", () => {
  let made = 0;
  const a = sessionFor("n1", () => (made++, fake()));
  const again = sessionFor("n1", () => (made++, fake())); // a memo run twice
  expect(again).toBe(a);
  expect(made).toBe(1);
  const release = claimSession("n1");
  expect(a.closed).toBe(0);
  release();
  expect(a.closed).toBe(1);
  expect(openSessions()).toBe(0);
});

test("a session made for a render that never reached the screen is closed when another is used", () => {
  const thrownAway = sessionFor("n2", fake);
  const shown = sessionFor("n3", fake);
  const release = claimSession("n3");
  expect(thrownAway.closed).toBe(1);
  expect(shown.closed).toBe(0);
  expect(openSessions()).toBe(1);
  release();
  expect(openSessions()).toBe(0);
});

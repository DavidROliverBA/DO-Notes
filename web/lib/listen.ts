// Listen (F47): a note read aloud, a sentence at a time, live. The sentences come from
// src/speakable.ts; this holds where the reader is, its voice and speed, and speaks through an
// engine: the browser's speechSynthesis here, Apple's own speech in the apps (web/lib/
// appSpeech.ts), which reads the whole note on by itself.
//
// One sentence is one utterance, so the reader always knows which sentence is being said (no
// word events needed), and pausing is stopping and starting the sentence again: pause() and
// resume() are unreliable in some browsers. It lives in this module, outside React, like the
// agent panel's conversation, so the player bar and the note just read it.

import { sentenceAt, type Spoken, speakableText } from "../../src/speakable";
import { appEngine } from "./appSpeech";

export interface Voice {
  id: string;
  name: string;
  lang: string;
  quality: "premium" | "enhanced" | "default";
  /** Apple's Personal Voice: the person's own (in the apps). */
  personal?: boolean;
}

export interface Engine {
  voices(): Voice[];
  /** Say one sentence; `done` once it has been said (not when cancelled). */
  speak(text: string, voice: string | null, rate: number, done: () => void, failed: (why: string) => void): void;
  cancel(): void;
  /** Calls back when the voices change (browsers load them late). */
  onVoices?(f: () => void): void;
  /** The apps: read the sentences on from `from` without the page, so reading carries on with the
   *  screen locked, saying where it has got to. */
  queue?(q: Queue): void;
  /** The apps: the place moved while paused, for the lock screen's play. */
  seek?(i: number): void;
  /** The apps: done with the note, which the lock screen then forgets. */
  release?(): void;
  /** The apps: whether the person can be asked to let DO Notes use their Personal Voice. */
  canAskPersonal?(): boolean;
  askPersonal?(): void;
}

/** A note handed to an engine to read on by itself. */
export interface Queue {
  sentences: { text: string; /** The pause after it, in seconds. */ gap: number }[];
  from: number;
  voice: string | null;
  rate: number;
  title: string;
  /** It has got to sentence `i`: saying it, or (from the lock screen, while paused) moved there. */
  at(i: number, playing: boolean): void;
  /** Paused from outside the page (the lock screen, a media key, another window). */
  paused(): void;
  end(): void;
}

/** Speeds offered, as multiples of the voice's normal pace. */
export const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];
/** Gaps after a sentence, a line and a heading, in milliseconds. */
const GAP = { sentence: 0, line: 180, heading: 450 } as const;
/** Voices made to amuse, not to read with (macOS's), left out of the list. */
const NOVELTY = new Set(["Albert", "Bad News", "Bahh", "Bells", "Boing", "Bubbles", "Cellos", "Good News", "Jester", "Organ", "Superstar", "Trinoids", "Whisper", "Wobble", "Zarvox"]);

const store = (k: string, v?: string) => {
  try {
    if (v === undefined) return localStorage.getItem(k);
    localStorage.setItem(k, v);
  } catch {}
  return null;
};

/** The browser's speech: the fallback where the app's own isn't there. */
export function browserEngine(): Engine | null {
  const ss = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!ss || typeof SpeechSynthesisUtterance === "undefined") return null;
  let current: SpeechSynthesisUtterance | null = null;
  const byId = () => new Map(ss.getVoices().map((v) => [v.voiceURI, v]));
  return {
    voices: () =>
      ss
        .getVoices()
        .filter((v) => !NOVELTY.has(v.name))
        .map((v) => ({
          id: v.voiceURI,
          name: v.name,
          lang: v.lang,
          // Apple's voices say their quality in their identifier, or (Chrome on a Mac) their name.
          quality: /premium/i.test(v.voiceURI + v.name) ? "premium" : /enhanced/i.test(v.voiceURI + v.name) ? "enhanced" : "default",
        })),
    speak(text, voice, rate, done, failed) {
      const u = new SpeechSynthesisUtterance(text);
      const v = voice ? byId().get(voice) : undefined;
      if (v) {
        u.voice = v;
        u.lang = v.lang;
      }
      u.rate = rate;
      u.onend = () => current === u && ((current = null), done());
      u.onerror = (e) => current === u && ((current = null), e.error === "interrupted" || e.error === "canceled" ? undefined : failed(e.error));
      current = u;
      ss.speak(u);
    },
    cancel() {
      current = null;
      ss.cancel();
    },
    onVoices: (f) => ss.addEventListener?.("voiceschanged", f),
  };
}

let engine: Engine | null = null;
/** Use this engine (a test's), instead of the app's or the browser's. */
export function setEngine(e: Engine | null) {
  if (state.playing) stop();
  engine = e;
  changed();
}
const theEngine = () => (engine ??= appEngine() ?? browserEngine());
/** Ask to use the person's Personal Voice, where the app can; null where it can't be asked. */
export const askPersonal = () => (theEngine()?.canAskPersonal?.() ? () => theEngine()?.askPersonal?.() : null);

export interface ListenState {
  /** The note being read ("vault:note"), or null when nothing is. */
  key: string | null;
  sentences: Spoken[];
  /** The sentence being said, or that will be when play is pressed. */
  at: number;
  playing: boolean;
  /** Something went wrong, in words. */
  problem: string | null;
}
const state: ListenState = { key: null, sentences: [], at: 0, playing: false, problem: null };
/** The note's title, for the lock screen. */
let title = "";
/** Bumped at each reading handed to a queueing engine, so a late word from the last is dropped. */
let reading = 0;
let seq = 0;
const listeners = new Set<() => void>();
function changed() {
  seq++;
  listeners.forEach((f) => f());
}
export const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));
export const snapshot = () => seq;
export const listening = (): Readonly<ListenState> => state;
/** Whether this browser or app can speak at all. */
export const canListen = () => !!theEngine();

/** The voices, for the note's language first, best first. */
export function voices(lang = typeof navigator !== "undefined" ? navigator.language : "en"): Voice[] {
  const base = lang.slice(0, 2).toLowerCase();
  const rank = (v: Voice) => (v.personal ? 0 : v.quality === "premium" ? 1 : v.quality === "enhanced" ? 2 : 3);
  return (theEngine()?.voices() ?? [])
    .filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith(base))
    .sort((a, b) => rank(a) - rank(b) || (a.lang === lang ? -1 : 0) - (b.lang === lang ? -1 : 0) || a.name.localeCompare(b.name));
}
export const voice = () => {
  const saved = store("cp:listen-voice");
  const list = voices();
  return list.find((v) => v.id === saved)?.id ?? list[0]?.id ?? null;
};
export function setVoice(id: string) {
  store("cp:listen-voice", id);
  restart();
}
export const speed = () => {
  const n = Number(store("cp:listen-rate"));
  return SPEEDS.includes(n) ? n : 1;
};
export function setSpeed(n: number) {
  store("cp:listen-rate", String(n));
  restart();
}
export function onVoicesChange(f: () => void) {
  theEngine()?.onVoices?.(f);
}

/** Moves the note's highlight and cursor; the note view sets it while it shows the note read. */
export interface Follower {
  key: string;
  /** The sentence being said, or null when stopped. */
  show(s: Spoken | null): void;
  /** Leave the cursor at the start of this sentence, so the next Listen starts there. */
  leaveAt(pos: number): void;
}
let follower: Follower | null = null;
export function follow(f: Follower | null) {
  follower = f;
  if (f && f.key === state.key) f.show(state.playing ? (state.sentences[state.at] ?? null) : null);
}

/** The end of the note: the bar stays, ready to start again from the top; the cursor isn't moved. */
function atEnd() {
  state.at = 0;
  state.playing = false;
  if (follower?.key === state.key) follower.show(null);
  changed();
}

let gap: ReturnType<typeof setTimeout> | null = null;
function sayCurrent() {
  const e = theEngine();
  const s = state.sentences[state.at];
  if (!e || !s) return stop();
  if (follower?.key === state.key) follower.show(s);
  changed();
  if (e.queue) {
    const mine = ++reading;
    e.queue({
      sentences: state.sentences.map((x) => ({ text: x.text, gap: GAP[x.pause] / 1000 / speed() })),
      from: state.at,
      voice: voice(),
      rate: speed(),
      title,
      at(i, playing) {
        if (mine !== reading || !state.sentences[i]) return;
        state.at = i;
        state.playing = playing;
        if (follower?.key === state.key) follower.show(state.sentences[i]);
        if (!playing) leave();
        changed();
      },
      paused() {
        if (mine !== reading || !state.playing) return;
        state.playing = false;
        leave();
        changed();
      },
      end: () => mine === reading && atEnd(),
    });
    return;
  }
  e.speak(
    s.text,
    voice(),
    speed(),
    () => {
      if (!state.playing) return;
      if (state.at + 1 >= state.sentences.length) return atEnd();
      state.at++;
      gap = setTimeout(sayCurrent, GAP[s.pause] / speed());
    },
    (why) => {
      state.problem = `It couldn't be read aloud here (${why}).`;
      stop();
    },
  );
}

/**
 * Read a note aloud from a place in it (the cursor). `title` is said first when reading starts
 * at the top and the note doesn't open with it as a heading.
 */
export function listen(key: string, markdown: string, from: number, noteTitle?: string) {
  halt();
  const sentences = speakableText(markdown);
  title = noteTitle?.trim() ?? "";
  if (title && sentences[0]?.text.toLowerCase() !== title.toLowerCase()) sentences.unshift({ text: title, from: 0, to: 0, pause: "heading" });
  state.key = key;
  state.sentences = sentences;
  state.problem = sentences.length ? null : "There are no words in this note to read.";
  // From the cursor, unless it's no further than the first sentence (a note opened afresh puts
  // it at the end of the first line): then from the top, title and all.
  const first = sentences.find((s) => s.to > 0);
  state.at = !first || from <= first.to ? 0 : sentenceAt(sentences, from);
  if (!sentences.length) return changed();
  play();
}

export function play() {
  if (!state.key || !state.sentences.length) return;
  state.playing = true;
  state.problem = null;
  sayCurrent();
}

/** Stop the voice (but not the reader). */
function halt() {
  if (gap) clearTimeout(gap);
  gap = null;
  theEngine()?.cancel();
}

/** Pause: stop where it is, keeping the place. */
export function pause() {
  if (!state.playing) return;
  halt();
  state.playing = false;
  leave();
  changed();
}

/** Back or on by sentences. */
export function skip(by: number) {
  if (!state.key) return;
  state.at = Math.max(0, Math.min(state.sentences.length - 1, state.at + by));
  if (state.playing) {
    halt();
    sayCurrent();
  } else {
    theEngine()?.seek?.(state.at);
    if (follower?.key === state.key) follower.show(state.sentences[state.at] ?? null);
    leave();
    changed();
  }
}

/** Say the current sentence again with a new voice or speed. */
function restart() {
  if (state.playing) {
    halt();
    sayCurrent();
  } else changed();
}

/** Leave the cursor at the sentence reached. Not for the title, which isn't in the text: the
 *  top of the note may be its properties, and a cursor there shows them as YAML. */
function leave() {
  const s = state.sentences[state.at];
  if (s && s.to > 0 && follower?.key === state.key) follower.leaveAt(s.from);
}

/** Close the player: stop, leaving the cursor where it got to. */
export function stop() {
  halt();
  if (state.key) theEngine()?.release?.();
  if (state.key) leave();
  if (follower?.key === state.key) follower.show(null);
  state.playing = false;
  state.key = null;
  state.sentences = [];
  changed();
}

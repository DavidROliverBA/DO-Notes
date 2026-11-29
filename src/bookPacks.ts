// Books (F45, docs/design/F45.md): what a genre's pack holds. A pack is only what's written into
// a collection when it's set up as a book: types, kinds of relationship, a note saying what to
// pull out of a chapter, and the assistant's instructions. After that the notes are the truth,
// and each book can change them. Pure data, shared with the client.

import { type PropKind, type Starter, type TypeProp, withKnowledge } from "./types";

export type Genre = "fiction" | "nonfiction";
export const GENRES: Genre[] = ["fiction", "nonfiction"];

/** The type every book's chapters have, whatever its genre. */
export const CHAPTER = "Chapter";
/** Where the pack's own notes go. */
export const BOOK_FOLDER = "Book";
export const PULL_OUT_NOTE = `${BOOK_FOLDER}/What to pull out.md`;

/** One of the two things a book tracks across its chapters, and the board drawn from it. */
export interface Tracked {
  /** The type of the notes: "Character". */
  type: string;
  /** The Chapter property that lists them: "characters". */
  prop: string;
  /** Where a new one is made when the collection has none yet. */
  folder: string;
  /** The board drawn from them, and what it's for. */
  board: string;
  about: string;
}

export interface Pack {
  genre: Genre;
  name: string;
  about: string;
  types: Starter[];
  kinds: { label: string; inverse: string; hint: string }[];
  /** Who or what the book is about (characters; concepts), joined to each other. */
  cast: Tracked;
  /** What runs through the chapters in order (plot threads; lines of argument). */
  threads: Tracked;
  /** The note read when a chapter's facts are filled in. */
  pullOut: string;
  /** The assistant's instructions, when the collection has none yet. */
  instructions: string;
  /** Skills for the assistant (notes in the collection's skills folder): how to draft, critique
   *  and check this kind of book. Each book can rewrite them. */
  skills: { name: string; content: string }[];
}

/** The three jobs every pack has a skill for, by the skill's name. */
export const BOOK_SKILLS = { draft: "Draft from here", critique: "Critique a chapter", check: "Check continuity" } as const;
export type BookJob = keyof typeof BOOK_SKILLS;

const skill = (description: string, title: string, steps: string[]) => ["---", `description: ${description}`, "---", `# ${title}`, "", ...steps.map((x, i) => `${i + 1}. ${x}`), ""].join("\n");

const prop = (name: string, kind: PropKind, extra: Partial<TypeProp> = {}): TypeProp => ({ name, kind, ...extra });
const typed = (s: Starter): Starter => ({ ...s, shape: { ...s.shape, properties: withKnowledge(s.shape.properties).properties } });

const FICTION: Pack = {
  genre: "fiction",
  name: "Fiction",
  about: "A novel or a series: chapters, the characters and places in them, and the threads of the plot.",
  types: [
    typed({
      name: CHAPTER,
      about: "A chapter of the manuscript. Its properties say what happens in it: who, where, when, and which threads it moves.",
      shape: {
        icon: "book",
        colour: "purple",
        properties: [
          prop("pov", "relation", { type: "Character" }),
          prop("when", "text"),
          prop("where", "relation", { type: "Place", many: true }),
          prop("characters", "relation", { type: "Character", many: true }),
          prop("threads", "relation", { type: "Thread", many: true }),
        ],
      },
      template: "# {{title}}\n\n",
    }),
    typed({
      name: "Character",
      about: "Someone in the story: who they are, what they want, and how they change.",
      shape: {
        icon: "user",
        colour: "blue",
        properties: [prop("role", "select", { options: ["Protagonist", "Antagonist", "Supporting", "Minor"] }), prop("wants", "text")],
      },
      template: "# {{title}}\n\n## Who they are\n\n## What they want\n\n## How they change\n",
    }),
    typed({
      name: "Place",
      about: "Somewhere the story happens.",
      shape: { icon: "home", colour: "green", properties: [prop("kind", "text")] },
      template: "# {{title}}\n\n## What it's like\n",
    }),
    typed({
      name: "Thread",
      about: "A thread of the plot: a question the story raises, and where it's answered.",
      shape: {
        icon: "link",
        colour: "amber",
        properties: [prop("state", "select", { options: ["Open", "Resolved", "Dropped"] }), prop("question", "text")],
      },
      template: "# {{title}}\n\n## The question\n\n## How it ends\n",
    }),
  ],
  kinds: [
    { label: "ally of", inverse: "ally of", hint: "On the same side" },
    { label: "rival of", inverse: "rival of", hint: "Against each other" },
    { label: "family of", inverse: "family of", hint: "Related by blood or marriage" },
    { label: "loves", inverse: "loved by", hint: "Romantic or deep attachment" },
    { label: "mentors", inverse: "mentored by", hint: "Teaches or guides" },
    { label: "works for", inverse: "employs", hint: "Answers to" },
  ],
  cast: { type: "Character", prop: "characters", folder: "Characters", board: "Character relationships", about: "The characters, joined by how they relate and by the chapters they share." },
  threads: { type: "Thread", prop: "threads", folder: "Threads", board: "Plot threads", about: "Each thread of the plot, with the chapters that move it, in order." },
  pullOut: [
    "# What to pull out",
    "",
    "Read when a chapter's facts are filled in. The facts themselves are the properties of the **Chapter** type: add a property there and it is filled in from then on. Change these lines to say how you want each one judged.",
    "",
    "- **description:** what happens in the chapter, in two or three plain sentences, with its ending. No teasers: say what happens.",
    "- **pov:** whose eyes the chapter is seen through. Leave it empty when the narrator stands outside everyone.",
    "- **when:** when it happens, as the story tells it: a date, a time of day, or how long after the chapter before.",
    "- **where:** the places the chapter happens in, not places only mentioned.",
    "- **characters:** the characters who are present and do or say something. Leave out those only talked about.",
    "- **threads:** the threads this chapter moves on: a question raised, complicated or answered. Leave out a thread it only mentions.",
    "",
  ].join("\n"),
  instructions: [
    "# Assistant instructions",
    "",
    "The AI assistants read this note at the start of every conversation in this collection, and follow it. It is this book's rules: replace these lines with your own.",
    "",
    "- **What this book is:** ",
    "- **Voice and tense:** ",
    "- **Point of view:** ",
    "- **Rules of the world that must never be broken:** ",
    "- **Always:** keep to what earlier chapters have established. When a draft needs something that isn't established yet, say so.",
    "- **Never:** change the manuscript without showing the change first.",
    "",
  ].join("\n"),
  skills: [
    {
      name: BOOK_SKILLS.draft,
      content: skill("Continue a chapter from where it stops, in the book's own voice, keeping to what earlier chapters establish", BOOK_SKILLS.draft, [
        "Call book_context with the chapter the person named (the open note if they named none). Read it, the chapter before it, and the outline.",
        "If the person hasn't said what should happen next, ask in one line, offering what the outline suggests (the next chapter's summary, a thread left open).",
        "Draft the next passage: a few hundred words unless asked for more. Match the voice, tense and point of view of the chapter so far, and follow the collection's instructions.",
        "Use only what the book has established: who knows what, where people are, how the world works. Where the draft needs something that isn't established, say so in a line after the draft rather than inventing it quietly.",
        "Show the draft in your reply. Add it to the chapter with append_to_note only when the person says to.",
      ]),
    },
    {
      name: BOOK_SKILLS.critique,
      content: skill("Read one chapter as an editor would and say what works, what doesn't and why, without rewriting it", BOOK_SKILLS.critique, [
        "Call book_context with the chapter (the open note if none was named). Read it and the chapter before it.",
        "Say in two or three sentences what the chapter does for the book: what changes between its first line and its last.",
        "Then the three things that most need work, most important first. For each: quote the words, say what the problem is (pace, a motive that isn't earned, point of view slipping, telling where showing would do more, dialogue that only informs), and what kind of change would fix it.",
        "Then anything that contradicts an earlier chapter or the collection's instructions, with where.",
        "Then one thing that works and should be kept.",
        "Don't rewrite the chapter and don't change it. Offer to draft a fix for any one point if asked.",
      ]),
    },
    {
      name: BOOK_SKILLS.check,
      content: skill("Check a chapter, or the whole book, against what earlier chapters and the book's rules establish", BOOK_SKILLS.check, [
        "For one chapter: call book_context with it, with before set to 2. For the whole book: work from the outline in your instructions, and read a chapter (book_context) only where its facts raise a question.",
        "Check against the collection's instructions (the rules of the world, the point of view, the voice) and against what earlier chapters establish.",
        "Look for: someone in two places at once, or knowing what they haven't learned yet; times and dates that can't both be true; a character's name, age, look or way of speaking changing; a rule of the world broken; a thread opened and never moved again; a thread resolved twice.",
        "List each problem as: the chapter, the words, what they contradict and where that was established. Say how sure you are. If you found nothing, say what you checked.",
        "Don't change anything. A chapter whose facts are marked as out of date must be read before you rely on its line in the outline.",
      ]),
    },
  ],
};

const NONFICTION: Pack = {
  genre: "nonfiction",
  name: "Non-fiction",
  about: "A book that argues or explains: chapters, the concepts they use, and the arguments that run through them.",
  types: [
    typed({
      name: CHAPTER,
      about: "A chapter of the manuscript. Its properties say what it claims, which concepts it uses and which arguments it moves.",
      shape: {
        icon: "book",
        colour: "purple",
        properties: [prop("claim", "text"), prop("concepts", "relation", { type: "Concept", many: true }), prop("arguments", "relation", { type: "Argument", many: true })],
      },
      template: "# {{title}}\n\n",
    }),
    typed({
      name: "Concept",
      about: "An idea or a term the book uses, and what it means here.",
      shape: { icon: "lightbulb", colour: "blue", properties: [prop("definition", "text")] },
      template: "# {{title}}\n\n## What it means here\n",
    }),
    typed({
      name: "Argument",
      about: "A line of argument that runs through the book: what it claims, and what it rests on.",
      shape: {
        icon: "link",
        colour: "amber",
        properties: [prop("state", "select", { options: ["Open", "Made", "Dropped"] }), prop("claim", "text")],
      },
      template: "# {{title}}\n\n## The claim\n\n## What it rests on\n",
    }),
  ],
  kinds: [
    { label: "builds on", inverse: "built on by", hint: "Needs the other to be understood first" },
    { label: "contrasts with", inverse: "contrasts with", hint: "Set against each other" },
    { label: "example of", inverse: "has example", hint: "A case of the other" },
  ],
  cast: { type: "Concept", prop: "concepts", folder: "Concepts", board: "Concept map", about: "The concepts, joined by how they relate and by the chapters that use them together." },
  threads: { type: "Argument", prop: "arguments", folder: "Arguments", board: "Lines of argument", about: "Each line of argument, with the chapters that move it, in order." },
  pullOut: [
    "# What to pull out",
    "",
    "Read when a chapter's facts are filled in. The facts themselves are the properties of the **Chapter** type: add a property there and it is filled in from then on. Change these lines to say how you want each one judged.",
    "",
    "- **description:** what the chapter covers and concludes, in two or three plain sentences.",
    "- **claim:** the one thing the chapter argues, as a sentence someone could disagree with.",
    "- **concepts:** the concepts the chapter explains or relies on. Leave out those only named in passing.",
    "- **arguments:** the lines of argument this chapter moves on: begun, supported, qualified or concluded.",
    "",
  ].join("\n"),
  instructions: [
    "# Assistant instructions",
    "",
    "The AI assistants read this note at the start of every conversation in this collection, and follow it. It is this book's rules: replace these lines with your own.",
    "",
    "- **What this book is, and who it's for:** ",
    "- **Voice:** ",
    "- **Terms that must be used the same way throughout:** ",
    "- **Always:** keep to what earlier chapters have said. Say when a claim has no source.",
    "- **Never:** change the manuscript without showing the change first. Never invent a source, a quotation or a figure.",
    "",
  ].join("\n"),
  skills: [
    {
      name: BOOK_SKILLS.draft,
      content: skill("Continue a chapter from where it stops, in the book's own voice, keeping to what earlier chapters have said", BOOK_SKILLS.draft, [
        "Call book_context with the chapter the person named (the open note if they named none). Read it, the chapter before it, and the outline.",
        "If the person hasn't said what the next passage should cover, ask in one line, offering what the chapter's claim and the outline suggest.",
        "Draft the next passage: a few hundred words unless asked for more. Match the chapter's voice and follow the collection's instructions. Use each term as earlier chapters defined it.",
        "Never invent a source, a quotation, a figure or an example presented as real. Where the draft needs evidence the notes don't hold, mark the place with [source needed] and say what would support it.",
        "Show the draft in your reply. Add it to the chapter with append_to_note only when the person says to.",
      ]),
    },
    {
      name: BOOK_SKILLS.critique,
      content: skill("Read one chapter as an editor would and say whether its argument holds, what's missing and what to cut, without rewriting it", BOOK_SKILLS.critique, [
        "Call book_context with the chapter (the open note if none was named). Read it and the chapter before it.",
        "State the chapter's claim in one sentence, as you understand it. If you can't, that is the first problem.",
        "Then the three things that most need work, most important first. For each: quote the words, say what the problem is (a step in the argument that's missing, a claim with no support, a term used two ways, an example that doesn't show what it's meant to, something a reader new to the subject won't follow), and what kind of change would fix it.",
        "Then anything that contradicts an earlier chapter or the collection's instructions, with where.",
        "Then what a sceptical reader would object to that the chapter doesn't answer.",
        "Don't rewrite the chapter and don't change it. Offer to draft a fix for any one point if asked.",
      ]),
    },
    {
      name: BOOK_SKILLS.check,
      content: skill("Check a chapter, or the whole book, for claims and terms that don't agree with what other chapters say", BOOK_SKILLS.check, [
        "For one chapter: call book_context with it, with before set to 2. For the whole book: work from the outline in your instructions, and read a chapter (book_context) only where its facts raise a question.",
        "Check against the collection's instructions and against what earlier chapters say.",
        "Look for: a term defined one way and used another; a claim in one chapter that another contradicts or quietly drops; a figure or date given differently in two places; an argument begun and never concluded; a chapter that relies on a concept not yet introduced; a claim with no source where the book gives sources elsewhere.",
        "List each problem as: the chapter, the words, what they disagree with and where. Say how sure you are. If you found nothing, say what you checked.",
        "Don't change anything. A chapter whose facts are marked as out of date must be read before you rely on its line in the outline.",
      ]),
    },
  ],
};

export const PACKS: Record<Genre, Pack> = { fiction: FICTION, nonfiction: NONFICTION };

/** What a collection keeps once it's a book. */
export interface Book {
  genre: Genre;
}

/** A collection's `book` value, cleaned; null when it isn't a book. */
export function readBook(v: unknown): Book | null {
  const b = (v ?? null) as Partial<Book> | null;
  if (!b || !GENRES.includes(b.genre as Genre)) return null;
  return { genre: b.genre as Genre };
}

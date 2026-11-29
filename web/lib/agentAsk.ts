// Handing a job to the agent in the side panel (F46 step 4). The buttons that do one thing with
// AI (fill in a note's fields, summarise an article, fill in a chapter's facts) send the agent a
// request, and the panel opens on it. Each request names the DO Notes tools for the job, so any
// agent does it the same way.
//
// Where there's no agent on this Mac, the panel shows the request to copy, for an agent's own
// app with DO Notes connected.

/** Send a request to the agent in the side panel, which opens on it. */
export function askAgent(text: string): void {
  window.dispatchEvent(new CustomEvent("cp:ask-agent", { detail: text }));
}

const named = (title?: string) => (title ? `“${title}”` : "the open note");

/** What the agent is asked for each job. */
export const REQUESTS = {
  fillFields: (title?: string) =>
    `Fill in the knowledge fields of ${named(title)}. Read it, then use set_knowledge_fields to give it a one-sentence description, a status (draft, stable or deprecated), its sources from the things it cites, and a stale_after date only if the note itself says when it expires. Leave any field it has already. Then tell me what you set.`,
  suggestRelationships: (title?: string) =>
    `Suggest relationships from ${named(title)} to other notes. Read it, the notes it links to and the notes that link to it, and propose relationships by kind (the collection's own kinds first), each with a line saying why, from what the notes say. Add only the ones I agree to, with add_relationship.`,
  checkSources: (title?: string) =>
    `Check ${named(title)} against the sources it names. Read the note and each source you can reach, and tell me which of its claims the sources contradict or don't bear out. Mark it as verified (mark_verified) only if every claim holds; otherwise don't, and say what's wrong.`,
  summarise: (title?: string) =>
    `Summarise the saved article in ${named(title)}. Read the note, then use set_article_summary to give it a summary of two or three sentences, up to five key points, and up to five tags (reuse the collection's tags where they fit; list_tags shows them). Summarise only what the article says.`,
  quiz: (title: string) => `Quiz me on the saved article “${title}”. Read it, then ask me five questions about what it says, one at a time, and tell me after each answer whether I had it right and what the article says.`,
  chapterFacts: (titles: string[], all: boolean) =>
    all
      ? `Fill in the facts of this book's chapters. Use book_chapters to find the chapters whose facts are missing or out of date (state "none" or "stale"), and read the note “Book/What to pull out” for how each fact should be judged. Then for each chapter in order: read it in full with read_note and record its facts with set_chapter_facts. Work through them a few at a time and tell me how far you've got. Record only what each chapter itself says.`
      : `Fill in the facts of the chapter${titles.length === 1 ? "" : "s"} ${titles.map((t) => `“${t}”`).join(", ")}. Read the note “Book/What to pull out” for how each fact should be judged, read each chapter in full with read_note, and record its facts with set_chapter_facts. Record only what the chapter itself says.`,
};

// ⋯ → Summarise article: the agent in the side panel reads a Weblink note's saved article and
// writes a Summary above your Notes, with the set_article_summary tool (src/summaries.ts places it).

import { askAgent, REQUESTS } from "./agentAsk";

export const summariseArticle = (title?: string) => askAgent(REQUESTS.summarise(title));

// The collection's notes and the links between them (src/graph.ts, `/api/vaults/:v/graph`), as
// the explorer and the side panel's Part of list read them. The graph view that drew this has
// gone (2026-11-23): a note's related notes go on a board instead (src/relatedBoard.ts).

import { useEffect, useState } from "react";
import { api } from "./api";
import { toastError } from "../ui/overlays";

export interface GraphNode {
  id: number;
  title: string;
  path: string;
  type: string | null;
  tags: string[];
  daily: boolean;
  /** When the note is (YYYY-MM-DD), for the timeline: see `noteWhen` in src/graph.ts. */
  when: string;
  whenFrom: "daily" | "property" | "made";
}
export interface GraphEdge {
  source: number;
  target: number;
  /** The property the link comes from (`attendees`), or null for a link in the text. */
  label: string | null;
}
export interface GraphType {
  name: string;
  icon: string;
  colour: string;
}
export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
  types: GraphType[];
}


// One copy of each vault's graph, refetched a moment after notes change, for the side panel's Part of list.
const cache = new Map<number, GraphData>();
const waiting = new Map<number, Promise<GraphData>>();

/** The vault's graph (null until loaded), refetched shortly after `changed` changes. */
export function useGraphData(vaultId: number, changed: unknown): GraphData | null {
  const [, loaded] = useState(0);
  useEffect(() => {
    let live = true;
    const t = setTimeout(
      () => {
        const p = waiting.get(vaultId) ?? api<GraphData>(`/vaults/${vaultId}/graph`);
        waiting.set(vaultId, p);
        p.then(
          (d) => {
            cache.set(vaultId, d);
            if (live) loaded((n) => n + 1);
          },
          (e) => live && toastError(e),
        ).finally(() => waiting.delete(vaultId));
      },
      cache.has(vaultId) ? 800 : 0,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [vaultId, changed]);
  return cache.get(vaultId) ?? null;
}


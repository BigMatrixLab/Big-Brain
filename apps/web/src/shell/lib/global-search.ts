import { SEARCH_KIND_ORDER, SEARCH_MAX_CHARS, SEARCH_MIN_CHARS } from "@big-brain/shared";
import type { SearchKind, SearchResult } from "@big-brain/types";

/** Pure helpers for the command menu's server results, kept apart so they are unit tested. */

/** Group headings, sentence case. */
export const KIND_TITLES: Record<SearchKind, string> = {
  person: "People",
  project: "Projects",
  card: "Cards",
  meeting: "Meetings",
  channel: "Channels",
  document: "Documents",
  fund: "Funds",
  funding_call: "Funding calls",
};

export interface ResultGroup {
  kind: SearchKind;
  title: string;
  results: SearchResult[];
}

/** The trimmed query when the server should be asked (2 to 80 characters), else null. */
export function serverQuery(raw: string): string | null {
  const q = raw.trim();
  return q.length >= SEARCH_MIN_CHARS && q.length <= SEARCH_MAX_CHARS ? q : null;
}

/**
 * Groups results by kind in the fixed order, dropping repeats and any person already listed from the
 * instant local results (`skipPersonIds`). A group left empty is left out.
 */
export function groupResults(results: readonly SearchResult[], skipPersonIds: ReadonlySet<string> = new Set()): ResultGroup[] {
  const seen = new Set<string>();
  const byKind = new Map<SearchKind, SearchResult[]>();
  for (const result of results) {
    const key = `${result.kind}:${result.id}`;
    if (seen.has(key) || (result.kind === "person" && skipPersonIds.has(result.id))) continue;
    seen.add(key);
    byKind.set(result.kind, [...(byKind.get(result.kind) ?? []), result]);
  }
  return SEARCH_KIND_ORDER.flatMap((kind) => {
    const list = byKind.get(kind);
    return list && list.length > 0 ? [{ kind, title: KIND_TITLES[kind], results: list }] : [];
  });
}

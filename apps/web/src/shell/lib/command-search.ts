/** Pure helpers for the command menu, kept apart so they are unit tested. */

export interface Searchable {
  label: string;
  /** Extra words that should match, such as "kanban" for Projects. */
  keywords?: string;
}

function score(item: Searchable, words: string[]): number | null {
  const label = item.label.toLocaleLowerCase();
  const haystack = `${label} ${item.keywords?.toLocaleLowerCase() ?? ""}`;
  if (!words.every((word) => haystack.includes(word))) return null;
  const first = words[0] ?? "";
  if (label.startsWith(first)) return 0;
  if (label.split(/\s+/).some((part) => part.startsWith(first))) return 1;
  if (label.includes(first)) return 2;
  return 3;
}

/**
 * Items matching every word of `query` (case-insensitive), best first:
 * label starts with it, then a word in the label starts with it, then anywhere.
 * Ties keep their original order. An empty query returns the items unchanged.
 */
export function rankCommands<T extends Searchable>(items: readonly T[], query: string): T[] {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...items];
  return items
    .map((item, index) => ({ item, index, score: score(item, words) }))
    .filter((entry): entry is { item: T; index: number; score: number } => entry.score !== null)
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .map((entry) => entry.item);
}

/** Puts `id` first in the recent list, without duplicates, keeping at most `max`. */
export function pushRecent(recent: readonly string[], id: string, max = 5): string[] {
  return [id, ...recent.filter((other) => other !== id)].slice(0, max);
}

/** Reads a stored recent list, ignoring anything that is not an array of strings. */
export function parseRecent(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string").slice(0, 10) : [];
  } catch {
    return [];
  }
}

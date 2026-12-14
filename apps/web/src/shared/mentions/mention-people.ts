import type { PersonRef } from "@big-brain/types";

const HONORIFICS = new Set(["dr", "mr", "mrs", "ms", "md", "prof", "engr"]);

/** The @handle for a person: first name without a title. "Dr Monir Uddin" -> "Monir". Same rule as the API. */
export function mentionHandleFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words.find((w) => !HONORIFICS.has(w.replace(/\.$/, "").toLowerCase())) ?? words[0] ?? "";
}

/** People whose name has a word starting with the query, or whose handle does. Empty query lists everyone. */
export function matchMentionPeople<T extends Pick<PersonRef, "id" | "name">>(people: readonly T[], query: string, excludeId?: string, limit = 6): T[] {
  const q = query.toLowerCase();
  const out: T[] = [];
  for (const p of people) {
    if (p.id === excludeId) continue;
    const words = p.name.toLowerCase().split(/\s+/);
    if (q === "" || words.some((w) => w.startsWith(q)) || mentionHandleFor(p.name).toLowerCase().startsWith(q)) out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}

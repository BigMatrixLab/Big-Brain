/**
 * Card references of a project found in a piece of text. The project key "SCR" matches "SCR-42" (any
 * case, not inside a longer word such as "XSCR-5" or "SCR-42a"). Returns them upper case, each once,
 * in the order they appear. Used for the project hub's Log Book tab.
 */
export function cardReferencesIn(text: string, projectKey: string): string[] {
  const key = projectKey.trim();
  if (!key) return [];
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(?<![A-Za-z0-9])${escaped}-(\\d+)(?![A-Za-z0-9])`, "gi");
  return [...new Set([...text.matchAll(pattern)].map((m) => `${key.toUpperCase()}-${Number(m[1])}`))];
}

/**
 * Where a whole card reference ("SCR-46") appears in a text, or null. Any case; not inside a longer word,
 * so "SCR-4" does not match "SCR-46" and "XSCR-46" is not a reference. Used for a card's chat mentions.
 */
export function findReference(text: string, reference: string): { index: number; length: number } | null {
  const ref = reference.trim();
  if (!ref) return null;
  const escaped = ref.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const hit = new RegExp(`(?<![A-Za-z0-9-])${escaped}(?![A-Za-z0-9])`, "i").exec(text);
  return hit ? { index: hit.index, length: hit[0].length } : null;
}

const EXCERPT_CHARS = 140;

/** A one-line piece of the text around a match at `at` (offset into `text`), about 140 characters, with "..." where cut. */
export function excerptAround(text: string, at: number, length: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= EXCERPT_CHARS) return flat;
  const flatAt = text.slice(0, at).replace(/\s+/g, " ").trimStart().length;
  const start = Math.max(0, Math.min(flatAt - 40, flat.length - EXCERPT_CHARS));
  const end = Math.min(flat.length, Math.max(start + EXCERPT_CHARS, flatAt + length));
  return `${start > 0 ? "..." : ""}${flat.slice(start, end)}${end < flat.length ? "..." : ""}`;
}

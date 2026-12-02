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

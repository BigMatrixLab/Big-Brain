/** Things in a message that look like a card reference ("SCR-42"). Only the ones the server knows become chips. */
const CANDIDATE = /(?<![A-Za-z0-9-])([A-Za-z]{2,10}-\d{1,6})(?![A-Za-z0-9])/g;

/** Upper case, each once, at most `max`. */
export function referenceCandidates(text: string, max = 10): string[] {
  return [...new Set([...text.matchAll(CANDIDATE)].map((m) => (m[1] ?? "").toUpperCase()))].slice(0, max);
}

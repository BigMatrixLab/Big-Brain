const KEY = "bb.emoji.recent";
const MAX = 16;

export function readRecentEmoji(): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((c): c is string => typeof c === "string").slice(0, MAX) : [];
  } catch {
    return [];
  }
}

/** Keeps the last emoji picked on this device, newest first, for the picker's Recent row. */
export function rememberEmoji(char: string): void {
  try {
    const next = [char, ...readRecentEmoji().filter((c) => c !== char)].slice(0, MAX);
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Blocked storage: Recent just stays empty.
  }
}

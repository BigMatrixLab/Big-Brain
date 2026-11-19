import type { CSSProperties, ReactNode } from "react";

/** Words that never make a good code ("This week's log" codes from "log"). */
const SKIP = new Set(["a", "an", "and", "at", "by", "for", "in", "my", "of", "on", "or", "our", "the", "this", "to", "your"]);

/**
 * A short HUD code for a card, from its title: the last meaningful word, kept
 * whole up to four letters ("LOG", "TEAM"), otherwise its first letter and
 * the next two consonants ("Meetings" MTN, "Cards" CRD, "Budget" BDG).
 * FUI shows it with a running number ("LOG01") in the card's header and its
 * bottom-left marker; Standard ignores it. Returns null for non-text titles.
 */
export function cardCode(title: ReactNode): string | null {
  if (typeof title !== "string" && typeof title !== "number") return null;
  const words = String(title)
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const meaningful = words.filter((w) => !SKIP.has(w));
  const word = (meaningful.at(-1) ?? words.at(-1) ?? "").toUpperCase();
  if (!word) return null;
  if (word.length <= 4) return word;
  const consonants = word.slice(1).replace(/[AEIOU0-9]/g, "");
  return (word[0] + consonants.slice(0, 2)).padEnd(3, word[1] ?? "X");
}

/** Inline style that hands the code to the theme CSS as --bb-code. */
export function cardCodeStyle(title: ReactNode, style?: CSSProperties): CSSProperties | undefined {
  const code = cardCode(title);
  if (!code) return style;
  return { ...style, ["--bb-code" as string]: JSON.stringify(code) } as CSSProperties;
}

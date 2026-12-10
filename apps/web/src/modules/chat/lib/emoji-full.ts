import { useEffect, useState } from "react";
import type { EmojiEntry } from "./emoji";

/**
 * The full Unicode emoji set (emojibase, about 1,900 emoji with names and search words). It is large, so it loads on
 * demand, the first time the picker opens or ":" is typed, and is cached for the rest of the visit.
 */
export interface EmojiGroup {
  key: string;
  label: string;
  /** Emoji shown on the group's tab. */
  icon: string;
  items: EmojiEntry[];
}

const TAB_ICONS: Record<string, string> = {
  "smileys-emotion": "😀",
  "people-body": "👋",
  "animals-nature": "🐻",
  "food-drink": "🍔",
  "travel-places": "✈️",
  activities: "⚽",
  objects: "💡",
  symbols: "🔣",
  flags: "🏳️",
};

const LABELS: Record<string, string> = {
  "smileys-emotion": "Smileys and emotion",
  "people-body": "People and body",
  "animals-nature": "Animals and nature",
  "food-drink": "Food and drink",
  "travel-places": "Travel and places",
  activities: "Activities",
  objects: "Objects",
  symbols: "Symbols",
  flags: "Flags",
};

interface Raw {
  group?: number;
  label: string;
  unicode: string;
  tags?: string[];
}

let groups: EmojiGroup[] | null = null;
let loading: Promise<EmojiGroup[]> | null = null;
const waiting = new Set<() => void>();

export function getEmojiGroups(): EmojiGroup[] | null {
  return groups;
}

export function loadEmojiGroups(): Promise<EmojiGroup[]> {
  loading ??= Promise.all([import("emojibase-data/en/compact.json"), import("emojibase-data/en/messages.json")]).then(
    ([data, messages]) => {
      const keys = new Map<number, string>(messages.default.groups.map((g: { order: number; key: string }) => [g.order, g.key]));
      const byKey = new Map<string, EmojiEntry[]>();
      for (const raw of data.default as Raw[]) {
        const key = raw.group === undefined ? undefined : keys.get(raw.group);
        if (!key || !TAB_ICONS[key]) continue; // Drops the skin tone and hair components.
        const list = byKey.get(key) ?? [];
        list.push({ char: raw.unicode, name: raw.label.toLowerCase().replace(/[^a-z0-9+]+/g, "_").replace(/^_|_$/g, ""), keywords: raw.tags });
        byKey.set(key, list);
      }
      groups = Object.keys(TAB_ICONS)
        .filter((key) => byKey.has(key))
        .map((key) => ({ key, label: LABELS[key] ?? key, icon: TAB_ICONS[key]!, items: byKey.get(key)! }));
      waiting.forEach((listener) => listener());
      return groups;
    },
  );
  return loading;
}

/** Starts loading the full set and re-renders when it is there. Returns null until then. */
export function useEmojiGroups(enabled = true): EmojiGroup[] | null {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const listener = () => tick((n) => n + 1);
    waiting.add(listener);
    void loadEmojiGroups().catch(() => undefined);
    return () => {
      waiting.delete(listener);
    };
  }, [enabled]);
  return groups;
}

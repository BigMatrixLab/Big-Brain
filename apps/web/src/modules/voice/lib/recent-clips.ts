"use client";

import { useSyncExternalStore } from "react";
import { RECENT_CLIPS_KEY, dropRecent, parseRecent, pushRecent, type RecentClip } from "./clip-sound";

/* The viewer's most recently used clips, on this device only (localStorage bb:voice-recent-clips). */

const EMPTY: RecentClip[] = [];
const listeners = new Set<() => void>();
let cached: RecentClip[] | null = null;

export function getRecentClips(): RecentClip[] {
  if (cached) return cached;
  let raw: string | null = null;
  try {
    raw = typeof window === "undefined" ? null : window.localStorage.getItem(RECENT_CLIPS_KEY);
  } catch {
    // Blocked storage: an empty list for this tab.
  }
  cached = parseRecent(raw);
  return cached;
}

function save(next: RecentClip[]): void {
  cached = next;
  try {
    window.localStorage.setItem(RECENT_CLIPS_KEY, JSON.stringify(next));
  } catch {
    // Blocked storage: the change still applies until the tab closes.
  }
  for (const l of listeners) l();
}

export const rememberClip = (clip: RecentClip): void => save(pushRecent(getRecentClips(), clip));
export const forgetClip = (clipId: string): void => {
  const now = getRecentClips();
  if (now.some((c) => c.id === clipId)) save(dropRecent(now, clipId));
};

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== RECENT_CLIPS_KEY) return;
    cached = null;
    listener();
  };
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

export function useRecentClips(): RecentClip[] {
  return useSyncExternalStore(subscribe, getRecentClips, () => EMPTY);
}

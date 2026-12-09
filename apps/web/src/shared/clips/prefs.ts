"use client";

import { useCallback, useSyncExternalStore } from "react";

export interface ClipPrefs {
  /** Play clips by themselves when they arrive live in the open chat. */
  autoplay: boolean;
  /** Show the floating clip video in meetings (the sound always plays). */
  meetingVideo: boolean;
}

export const CLIP_PREFS_KEY = "bb:clip-prefs";
const CHANGE_EVENT = "bb:clip-prefs-change";
export const DEFAULT_CLIP_PREFS: ClipPrefs = { autoplay: true, meetingVideo: true };

export interface PrefsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Reads the saved JSON. Anything missing or malformed falls back to on. */
export function parseClipPrefs(raw: string | null | undefined): ClipPrefs {
  if (!raw) return DEFAULT_CLIP_PREFS;
  try {
    const value: unknown = JSON.parse(raw);
    const o = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
    return {
      autoplay: typeof o.autoplay === "boolean" ? o.autoplay : true,
      meetingVideo: typeof o.meetingVideo === "boolean" ? o.meetingVideo : true,
    };
  } catch {
    return DEFAULT_CLIP_PREFS;
  }
}

function defaultStorage(): PrefsStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

let memory: ClipPrefs | null = null;

export function readClipPrefs(storage: PrefsStorage | null = defaultStorage()): ClipPrefs {
  if (memory && storage === defaultStorage()) return memory;
  try {
    return parseClipPrefs(storage?.getItem(CLIP_PREFS_KEY));
  } catch {
    return DEFAULT_CLIP_PREFS;
  }
}

export function writeClipPrefs(patch: Partial<ClipPrefs>, storage: PrefsStorage | null = defaultStorage()): ClipPrefs {
  const next = { ...readClipPrefs(storage), ...patch };
  try {
    if (!storage) throw new Error("no storage");
    storage.setItem(CLIP_PREFS_KEY, JSON.stringify(next));
    if (storage === defaultStorage()) memory = null;
  } catch {
    if (storage === defaultStorage()) memory = next; // storage is blocked: the choice lasts until the page reloads
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGE_EVENT));
  return next;
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange); // another tab changed it
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

// useSyncExternalStore needs a stable snapshot: keep the last parsed object while the raw text is unchanged.
let lastRaw: string | null | undefined;
let lastValue: ClipPrefs = DEFAULT_CLIP_PREFS;
function snapshot(): ClipPrefs {
  if (memory) return memory;
  let raw: string | null = null;
  try {
    raw = defaultStorage()?.getItem(CLIP_PREFS_KEY) ?? null;
  } catch {
    raw = null;
  }
  if (raw !== lastRaw) {
    lastRaw = raw;
    lastValue = parseClipPrefs(raw);
  }
  return lastValue;
}

/** The saved clip choices, live across tabs. */
export function useClipPrefs(): { autoplay: boolean; meetingVideo: boolean; setPrefs(p: Partial<{ autoplay: boolean; meetingVideo: boolean }>): void } {
  const prefs = useSyncExternalStore(subscribe, snapshot, () => DEFAULT_CLIP_PREFS);
  const setPrefs = useCallback((p: Partial<ClipPrefs>) => {
    writeClipPrefs(p);
  }, []);
  return { autoplay: prefs.autoplay, meetingVideo: prefs.meetingVideo, setPrefs };
}

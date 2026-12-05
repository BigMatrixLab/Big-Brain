"use client";

import { useSyncExternalStore } from "react";

/*
 * Voice and video settings, kept on this device only (Settings > Voice and video).
 * Nothing here goes to the server: devices, sensitivity, per-person
 * volume and the soundboard switch are personal and per browser.
 */

export interface VoicePrefs {
  micId: string;
  speakerId: string;
  cameraId: string;
  /** 0 to 100: input level above this counts as speaking (voice activity). */
  sensitivity: number;
  noiseSuppression: boolean;
  echoCancellation: boolean;
  joinMuted: boolean;
  /** Join and leave sounds. */
  joinSounds: boolean;
  /** Clear Clutter: no soundboard sounds from others. */
  soundboardOff: boolean;
  /** Everyone at once, 0 to 100 percent (the call volume slider). */
  callVolume: number;
  /** Per person, 0 to 200 percent. */
  volumes: Record<string, number>;
  /** People muted for this viewer only. */
  mutedForMe: string[];
}

export const DEFAULT_PREFS: VoicePrefs = {
  micId: "",
  speakerId: "",
  cameraId: "",
  sensitivity: 30,
  noiseSuppression: true,
  echoCancellation: true,
  joinMuted: false,
  joinSounds: true,
  soundboardOff: false,
  callVolume: 100,
  volumes: {},
  mutedForMe: [],
};

const KEY = "bb.voice.prefs";
const listeners = new Set<() => void>();
let cached: VoicePrefs | null = null;

/** Reads stored prefs, keeping only known fields of the right type. */
export function parsePrefs(raw: string | null): VoicePrefs {
  if (!raw) return { ...DEFAULT_PREFS };
  try {
    const stored = JSON.parse(raw) as Record<string, unknown>;
    const out: VoicePrefs = { ...DEFAULT_PREFS, volumes: {}, mutedForMe: [] };
    for (const key of Object.keys(DEFAULT_PREFS) as (keyof VoicePrefs)[]) {
      const value = stored[key];
      if (value === undefined || typeof value !== typeof DEFAULT_PREFS[key]) continue;
      (out as unknown as Record<string, unknown>)[key] = value;
    }
    out.sensitivity = Math.min(100, Math.max(0, out.sensitivity));
    out.mutedForMe = Array.isArray(stored.mutedForMe) ? stored.mutedForMe.filter((x): x is string => typeof x === "string") : [];
    return out;
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function getPrefs(): VoicePrefs {
  if (cached) return cached;
  let raw: string | null = null;
  try {
    raw = typeof window === "undefined" ? null : window.localStorage.getItem(KEY);
  } catch {
    // Blocked storage: defaults for this tab.
  }
  cached = parsePrefs(raw);
  return cached;
}

export function setPrefs(patch: Partial<VoicePrefs>): VoicePrefs {
  cached = { ...getPrefs(), ...patch };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(cached));
  } catch {
    // Blocked storage: the change still applies until the tab closes.
  }
  for (const l of listeners) l();
  return cached;
}

export function subscribePrefs(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useVoicePrefs(): VoicePrefs {
  return useSyncExternalStore(subscribePrefs, getPrefs, () => DEFAULT_PREFS);
}

/** Volume for one person, 0 to 200 (default 100). */
export function volumeFor(prefs: VoicePrefs, userId: string): number {
  const v = prefs.volumes[userId];
  return typeof v === "number" ? Math.min(200, Math.max(0, v)) : 100;
}


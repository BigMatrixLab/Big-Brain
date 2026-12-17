"use client";

import type { VoiceDeviceKind } from "@big-brain/types";

const KEY = "bb.voice.device";
let memory: string | null = null;

function randomId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** This browser's device id for voice rooms: made once and kept, so a reload rejoins as the same device. */
export function deviceId(): string {
  if (memory) return memory;
  try {
    memory = window.localStorage.getItem(KEY);
    if (!memory || !/^[A-Za-z0-9_-]{8,64}$/.test(memory)) {
      memory = randomId();
      window.localStorage.setItem(KEY, memory);
    }
  } catch {
    memory ??= randomId();
  }
  return memory;
}

/** What the person chose for this computer in Settings > Voice and video: "auto" (the default) means a laptop. */
export type ComputerKind = "auto" | "laptop" | "desktop";

const KIND_KEY = "bb.voice.computer";

export function getComputerKind(): ComputerKind {
  try {
    const saved = window.localStorage.getItem(KIND_KEY);
    return saved === "laptop" || saved === "desktop" ? saved : "auto";
  } catch {
    return "auto";
  }
}

export function setComputerKind(kind: ComputerKind): void {
  try {
    if (kind === "auto") window.localStorage.removeItem(KIND_KEY);
    else window.localStorage.setItem(KIND_KEY, kind);
  } catch {
    // Private mode: the choice just is not kept.
  }
}

/*
 * A browser cannot tell a desktop PC from a laptop (the battery reading looks the same on a full, plugged-in laptop),
 * so a computer counts as a laptop until the person marks it as a Desktop PC in Settings > Voice and video.
 */

/** "phone", "tablet", "desktop" or "laptop" from the browser. Labels the device in the room. */
export function deviceKind(
  userAgent: string = typeof navigator === "undefined" ? "" : navigator.userAgent,
  touchPoints = typeof navigator === "undefined" ? 0 : navigator.maxTouchPoints,
  computer: ComputerKind = typeof window === "undefined" ? "auto" : getComputerKind(),
): VoiceDeviceKind {
  if (/iPad|Tablet/i.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)) return "tablet";
  if (/Mobi|Android|iPhone/i.test(userAgent)) return "phone";
  if (computer !== "auto") return computer;
  return "laptop";
}

/** "phone" in "You're already in this room on your phone." */
export function deviceWord(kind: VoiceDeviceKind): string {
  return kind === "desktop" ? "desktop PC" : kind;
}

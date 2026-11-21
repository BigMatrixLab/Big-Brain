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

/** "phone", "tablet" or "laptop" from the browser. Labels the device in the room. */
export function deviceKind(userAgent: string = typeof navigator === "undefined" ? "" : navigator.userAgent, touchPoints = typeof navigator === "undefined" ? 0 : navigator.maxTouchPoints): VoiceDeviceKind {
  if (/iPad|Tablet/i.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)) return "tablet";
  if (/Mobi|Android|iPhone/i.test(userAgent)) return "phone";
  return "laptop";
}

/** "phone" in "You're already in this room on your phone." */
export function deviceWord(kind: VoiceDeviceKind): string {
  return kind === "laptop" ? "laptop" : kind;
}

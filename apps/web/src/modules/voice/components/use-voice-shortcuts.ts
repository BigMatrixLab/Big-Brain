"use client";

import { useEffect } from "react";
import type { VoiceEngine, VoiceSnapshot } from "../lib/engine";

/** Voice shortcuts while in a room: Ctrl+Shift+M mute, Ctrl+Shift+D deafen. */
export function voiceShortcut(event: Pick<KeyboardEvent, "ctrlKey" | "metaKey" | "shiftKey" | "altKey" | "code">): "mute" | "deafen" | null {
  const mod = event.ctrlKey || event.metaKey;
  if (!mod || !event.shiftKey || event.altKey) return null;
  if (event.code === "KeyM") return "mute";
  if (event.code === "KeyD") return "deafen";
  return null;
}

export function useVoiceShortcuts(engine: VoiceEngine, snap: VoiceSnapshot): void {
  const inRoom = snap.phase !== "idle";
  useEffect(() => {
    if (!inRoom) return;
    const down = (event: KeyboardEvent) => {
      const action = voiceShortcut(event);
      if (action) {
        event.preventDefault();
        const s = engine.getSnapshot();
        if (action === "mute") engine.setMuted(!s.muted);
        else engine.setDeafened(!s.deafened);
      }
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [inRoom, engine]);
}

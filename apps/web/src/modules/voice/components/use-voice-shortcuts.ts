"use client";

import { useEffect } from "react";
import type { VoiceEngine, VoiceSnapshot } from "../lib/engine";
import { getPrefs } from "../lib/prefs";

/** True for keyboard events in a text field: push to talk ignores them so typing never opens the microphone. */
function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT";
}

/** Voice shortcuts while in a room: Ctrl+Shift+M mute, Ctrl+Shift+D deafen, and the push to talk key (hold). */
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
        return;
      }
      const prefs = getPrefs();
      if (prefs.inputMode === "ptt" && event.code === prefs.pttKey && !typing(event.target)) {
        event.preventDefault();
        engine.setPtt(true);
      }
    };
    const up = (event: KeyboardEvent) => {
      if (event.code === getPrefs().pttKey) engine.setPtt(false);
    };
    const blur = () => engine.setPtt(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [inRoom, engine]);
}

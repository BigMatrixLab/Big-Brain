"use client";

import { useCallback, useRef } from "react";
import type { ChatMessageRecord } from "@big-brain/types";
import { useClipPrefs } from "@/shared/clips/prefs";
import { useVoice } from "@/modules/voice/components/voice-provider";
import { markClipAutoplay, shouldAutoplayClip } from "../lib/clip-autoplay";

/**
 * Called for every clip message that arrives over the socket in the open conversation. It decides
 * once, at arrival, whether the clip plays by itself; the row picks the answer up when it mounts.
 */
export function useLiveClips(viewerId: string) {
  const { autoplay } = useClipPrefs();
  const { snap } = useVoice();
  const inCall = snap.phase !== "idle";
  const latest = useRef({ autoplay, inCall, viewerId });
  latest.current = { autoplay, inCall, viewerId };
  const lastArrival = useRef<number | null>(null);

  return useCallback((record: ChatMessageRecord) => {
    if (record.media?.kind !== "clip") return;
    const now = Date.now();
    const play = shouldAutoplayClip({
      live: true,
      ageMs: Math.max(0, now - Date.parse(record.createdAt)),
      isOpenConversation: true,
      visible: document.visibilityState === "visible",
      isSender: record.author?.id === latest.current.viewerId,
      prefAutoplay: latest.current.autoplay,
      inCall: latest.current.inCall,
      recentClipAt: lastArrival.current,
      reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      now,
    });
    lastArrival.current = now;
    if (play) markClipAutoplay(record.id, now);
  }, []);
}

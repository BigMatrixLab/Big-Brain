"use client";

import { useEffect, useState } from "react";
import { ClipPlayer } from "@/shared/clips/clip-player";
import { peekClipAutoplay, takeClipAutoplay } from "../lib/clip-autoplay";

/**
 * A clip under its message. It starts by itself only if the message was decided at arrival to
 * autoplay (see use-live-clips); that answer is read once, when the row first mounts, so scrolling
 * away and back or reopening the conversation never replays it.
 */
export function MessageClip({ messageId, clipId, title, durationMs }: { messageId: string; clipId: string; title: string; durationMs: number }) {
  const [autoPlay] = useState(() => peekClipAutoplay(messageId));
  // Used up once the row has mounted, so a remount never plays it again.
  useEffect(() => {
    takeClipAutoplay(messageId);
  }, [messageId]);
  return (
    <div className="pb-1 pl-16 max-md:pl-12">
      <ClipPlayer clipId={clipId} title={title} durationMs={durationMs} autoPlay={autoPlay} className="max-w-[420px]" />
    </div>
  );
}

"use client";

import { useState } from "react";
import { Play, Video } from "lucide-react";
import type { Clip } from "@big-brain/types";
import { Button } from "@big-brain/ui";
import { ClipsPicker } from "@/shared/clips/clips-picker";
import { rememberTitle } from "../lib/clip-titles";
import { rememberClip, useRecentClips } from "../lib/recent-clips";
import { useVoice } from "./voice-provider";

/**
 * The Soundboard's Clips area: your six most recent clips as quick buttons, and Browse clips for the whole library.
 * Pressing one plays it for everyone (same 3 second limit per device as the built-in sounds, enforced by the room).
 */
export function SoundboardClips() {
  const { engine } = useVoice();
  const recent = useRecentClips();
  const [open, setOpen] = useState(false);

  const play = (clip: { id: string; title: string }) => {
    rememberClip({ id: clip.id, title: clip.title });
    rememberTitle(clip);
    engine.playClip(clip.id);
  };

  return (
    <div className="flex flex-col gap-2" role="group" aria-labelledby="bb-vc-clips">
      <h4 id="bb-vc-clips" className="type-meta m-0 flex items-center gap-2 text-text-muted">
        <Video className="h-4 w-4" aria-hidden />
        Clips
      </h4>
      {recent.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {recent.map((c) => (
            <Button key={c.id} variant="secondary" size="sm" icon={Play} onClick={() => play(c)}>
              Play {c.title}
            </Button>
          ))}
        </div>
      ) : (
        <p className="type-meta m-0 text-text-muted">Clips you play show up here.</p>
      )}
      <div>
        <Button size="sm" icon={Video} onClick={() => setOpen(true)}>
          Browse clips
        </Button>
      </div>
      <ClipsPicker
        open={open}
        compact
        title="Play a clip"
        onClose={() => setOpen(false)}
        onPick={(clip: Clip) => {
          play(clip);
          setOpen(false);
        }}
      />
    </div>
  );
}

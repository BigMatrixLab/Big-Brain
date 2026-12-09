"use client";

import { useCallback, useState } from "react";
import type { Clip, ClipVisibility } from "@big-brain/types";
import { useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";

/** Rename and visibility changes for a list of clips: calls the API, then swaps the changed clip into the list. */
export function useClipEdits(replace: (clip: Clip) => void) {
  const { toast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);

  const rename = useCallback(
    async (clip: Clip, title: string): Promise<boolean> => {
      try {
        replace(await api.clips.update(clip.id, { title }));
        toast({ title: "Clip renamed" });
        return true;
      } catch {
        return false;
      }
    },
    [replace, toast],
  );

  const setVisibility = useCallback(
    async (clip: Clip, visibility: ClipVisibility) => {
      setBusyId(clip.id);
      try {
        replace(await api.clips.update(clip.id, { visibility }));
        toast({ title: visibility === "private" ? "Clip is now private" : "Clip is now public" });
      } catch (error) {
        toast({ tone: "danger", title: "Could not change who can find the clip", description: error instanceof Error ? error.message : undefined });
      } finally {
        setBusyId(null);
      }
    },
    [replace, toast],
  );

  return { rename, setVisibility, busyId };
}

import type { Clip } from "@big-brain/types";
import { api } from "@/shared/api/client";

/*
 * The play event carries only a clip id, and the playback call returns only addresses. The caption ("Name played
 * Title") takes the title from the library list, loaded at most once per miss. A private clip from someone else is
 * not in that list, so its caption says "a clip".
 */

const titles = new Map<string, string>();
let loading: Promise<void> | null = null;

export function rememberTitle(clip: Pick<Clip, "id" | "title">): void {
  titles.set(clip.id, clip.title);
}

export async function clipTitle(clipId: string): Promise<string | null> {
  const known = titles.get(clipId);
  if (known) return known;
  loading ??= api.clips
    .list()
    .then((lib) => {
      for (const c of lib.clips) titles.set(c.id, c.title);
    })
    .catch(() => undefined)
    .finally(() => {
      loading = null;
    });
  await loading;
  return titles.get(clipId) ?? null;
}

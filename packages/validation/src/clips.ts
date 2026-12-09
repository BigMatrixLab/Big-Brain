import { z } from "zod";
/** Same as CLIP_MAX_DURATION_MS in @big-brain/types (this package does not depend on it). */
const CLIP_MAX_DURATION_MS = 10_000;

export const CLIP_TITLE_MAX = 60;
const clipId = z.string().min(1).max(100);
const clipTitle = z.string().trim().min(1, "Give the clip a title.").max(CLIP_TITLE_MAX, `Titles can be up to ${CLIP_TITLE_MAX} characters.`);
const visibility = z.enum(["public", "private"]);

export const createClipBody = z.object({
  title: clipTitle,
  visibility: visibility.default("public"),
  system: z.boolean().optional(),
  videoFileId: clipId,
  posterFileId: clipId.optional(),
  durationMs: z
    .number()
    .int("Use whole milliseconds.")
    .min(500, "That clip is too short. Use a clip of at least half a second.")
    .max(CLIP_MAX_DURATION_MS + 500, "Clips can be 10 seconds at most. Trim it and try again."),
  width: z.number().int().min(1).max(8000).optional(),
  height: z.number().int().min(1).max(8000).optional(),
});

export const updateClipBody = z
  .object({ title: clipTitle.optional(), visibility: visibility.optional() })
  .refine((v) => v.title !== undefined || v.visibility !== undefined, "Change at least one thing.");

export const clipListQuery = z.object({
  tab: z.enum(["all", "mine"]).default("all"),
  q: z.string().trim().max(100).optional(),
});

export const removeClipsBody = z.object({ ids: z.array(clipId).min(1, "Choose at least one clip.").max(200, "Delete up to 200 clips at a time.") });

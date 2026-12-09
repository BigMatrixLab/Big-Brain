/*
 * Clips in a meeting (docs/01-product/clips-plan.md). A clip travels through the room as a "sound" event whose
 * soundId is "clip:<clipId>". The room server relays it unchanged; each browser decides what to do with it here.
 */

const CLIP_PREFIX = "clip:";

/** Most recently used clips kept for the quick buttons. */
export const RECENT_CLIPS_MAX = 6;
export const RECENT_CLIPS_KEY = "bb:voice-recent-clips";
/** The floating video goes away this long after the clip ends. */
export const CLIP_LINGER_MS = 400;
/** Safety net: a clip that never reports its end is closed this long after its stated length. */
export const CLIP_GRACE_MS = 5_000;

export interface RecentClip {
  id: string;
  title: string;
}

export function clipSoundId(clipId: string): string {
  return `${CLIP_PREFIX}${clipId}`;
}

/** The clip id inside a "clip:<id>" sound id, or null for a built-in sound or an empty id. */
export function parseClipSoundId(soundId: string): string | null {
  if (!soundId.startsWith(CLIP_PREFIX)) return null;
  const id = soundId.slice(CLIP_PREFIX.length);
  return id.length > 0 ? id : null;
}

export interface ClipFlags {
  /** Clear Clutter: no soundboard sounds from others. */
  soundboardOff: boolean;
  /** Deafened, or this device's sound is on the person's other device. */
  soundOff: boolean;
}

/** Same switches as built-in sounds, for both the sound and the video. */
export function shouldSkipClip(flags: ClipFlags): boolean {
  return flags.soundboardOff || flags.soundOff;
}

export interface ClipView {
  /** The sound always plays once the clip is not skipped. */
  audible: boolean;
  /** The floating video shows only when the viewer wants it and the tab is visible. */
  visible: boolean;
}

export function clipView(flags: ClipFlags & { meetingVideo: boolean; tabVisible: boolean }): { skip: boolean } & ClipView {
  if (shouldSkipClip(flags)) return { skip: true, audible: false, visible: false };
  return { skip: false, audible: true, visible: flags.meetingVideo && flags.tabVisible };
}

/** Puts a clip first, drops any earlier copy of it, keeps at most `max`. */
export function pushRecent(list: readonly RecentClip[], clip: RecentClip, max = RECENT_CLIPS_MAX): RecentClip[] {
  return [clip, ...list.filter((c) => c.id !== clip.id)].slice(0, max);
}

export function dropRecent(list: readonly RecentClip[], clipId: string): RecentClip[] {
  return list.filter((c) => c.id !== clipId);
}

/** Reads the stored list, keeping only well-formed entries. */
export function parseRecent(raw: string | null): RecentClip[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    const out: RecentClip[] = [];
    for (const item of data) {
      if (!item || typeof item !== "object") continue;
      const { id, title } = item as Record<string, unknown>;
      if (typeof id !== "string" || id === "" || typeof title !== "string") continue;
      if (out.some((c) => c.id === id)) continue;
      out.push({ id, title });
    }
    return out.slice(0, RECENT_CLIPS_MAX);
  } catch {
    return [];
  }
}

/** "Farhan played Welcome", or "Someone played a clip" when the title is not known. */
export function clipCaption(byName: string, title: string | null): string {
  return `${byName || "Someone"} played ${title ?? "a clip"}`;
}

import type { PersonRef } from "./core";

/** Limits of the Clips library (docs/01-product/clips-plan.md). System clips count toward neither. */
export const CLIP_MAX_DURATION_MS = 10_000;
export const CLIP_MAX_FILE_BYTES = 15 * 1024 * 1024;
export const CLIP_POSTER_MAX_BYTES = 300 * 1024;
export const CLIP_PERSON_LIMIT_BYTES = 100 * 1024 * 1024;
export const CLIP_TOTAL_LIMIT_BYTES = 1024 * 1024 * 1024;

export type ClipVisibility = "public" | "private";

/** A short MP4 with sound, shared in chat and meetings. */
export interface Clip {
  id: string;
  title: string;
  /** Added by a Superadmin for everyone. Belongs to nobody and counts toward no limit. */
  system: boolean;
  /** Null for a system clip. */
  owner: PersonRef | null;
  /** Private clips are left out of everyone else's library. They still play for whoever you send them to. */
  visibility: ClipVisibility;
  sizeBytes: number;
  durationMs: number;
  width: number | null;
  height: number | null;
  createdAt: string;
  /** The viewer's own clip. */
  mine: boolean;
  /** The owner and Superadmins may rename, change visibility and delete it. Only Superadmins for a system clip. */
  canManage: boolean;
}

/** How much of the limits is used. System clips are not counted. */
export interface ClipUsage {
  mineBytes: number;
  mineLimitBytes: number;
  totalBytes: number;
  totalLimitBytes: number;
}

export interface ClipLibrary {
  clips: Clip[];
  usage: ClipUsage;
}

/** Signed addresses to play a clip. Short-lived: ask again when they expire. */
export interface ClipPlayback {
  videoUrl: string;
  posterUrl: string | null;
  durationMs: number;
}

export type ClipTab = "all" | "mine";

export interface ClipListQuery {
  tab?: ClipTab;
  q?: string;
}

/**
 * The video and poster are uploaded first through /v1/files (owner modules "clip" and "clip_poster"),
 * then the clip is created from their file ids.
 */
export interface CreateClipInput {
  title: string;
  visibility: ClipVisibility;
  /** Superadmins only. */
  system?: boolean;
  videoFileId: string;
  posterFileId?: string;
  durationMs: number;
  width?: number;
  height?: number;
}

export interface UpdateClipInput {
  title?: string;
  visibility?: ClipVisibility;
}

/** What a clip message in chat carries. Title and length come from the server, not the sender. */
export interface ChatClipMedia {
  kind: "clip";
  title: string;
  clipId: string;
  durationMs: number;
  /** True when the clip was deleted after it was sent: show "This clip was removed." */
  removed?: boolean;
}

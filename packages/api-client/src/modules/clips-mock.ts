import type { ChatMedia, Clip, ClipLibrary, ClipListQuery, ClipPlayback, CreateClipInput, UpdateClipInput } from "@big-brain/types";
import { CLIP_MAX_FILE_BYTES, CLIP_PERSON_LIMIT_BYTES, CLIP_TOTAL_LIMIT_BYTES } from "@big-brain/types";
import { createClipBody, updateClipBody } from "@big-brain/validation";
import { ApiError } from "../errors";
import { blobUrl, getBlob, rememberBlob } from "../mock/blobs";
import { personRef } from "../mock/fixtures";
import { hasLevel, invalid, mockRead, mockWrite, newId, nowIso, viewer } from "../mock/transport";
import type { ClipsApi } from "./clips";
import { removeManyLoop } from "./clips-remove";
import { DEMO_POSTER_URL, DEMO_VIDEO_URL, seedClips, type ClipRow } from "./clips-seed";

/*
 * In-memory clip library with the server's rules (docs/01-product/clips-plan.md): 100 MB per person and 1 GB in all,
 * counted on non-system, non-deleted clips; system clips are Superadmin only; owner or Superadmin manages.
 */

const REMOVED = "This clip was removed.";
const MB = 1024 * 1024;

let rows: ClipRow[] | null = null;
let removeChunk = 200;

function store(): ClipRow[] {
  rows ??= seedClips();
  return rows;
}

/** Puts the mock clips back to the seed. For tests. */
export function resetMockClips(): void {
  rows = null;
  removeChunk = 200;
}

/** Test hook: how many clips one `removeMany` call deletes before it returns `remaining` ids. */
export function setMockClipRemoveChunk(count: number): void {
  removeChunk = count;
}

const live = (): ClipRow[] => store().filter((r) => r.deletedAt === null);
const isSuper = () => hasLevel("superadmin");
const mb = (bytes: number) => String(Math.round((bytes / MB) * 10) / 10);

function toClip(r: ClipRow): Clip {
  const who = viewer();
  return {
    id: r.id,
    title: r.title,
    system: r.system,
    owner: r.ownerId ? personRef(r.ownerId) : null,
    visibility: r.visibility,
    sizeBytes: r.sizeBytes,
    durationMs: r.durationMs,
    width: r.width,
    height: r.height,
    createdAt: r.createdAt,
    mine: r.ownerId === who.id,
    canManage: r.system ? isSuper() : r.ownerId === who.id || isSuper(),
  };
}

const counted = (r: ClipRow) => !r.system && r.deletedAt === null;
const sum = (list: ClipRow[]) => list.reduce((n, r) => n + r.sizeBytes, 0);

function visible(r: ClipRow): boolean {
  return r.system || r.visibility === "public" || r.ownerId === viewer().id || isSuper();
}

function library(query: ClipListQuery = {}): ClipLibrary {
  const who = viewer();
  const q = query.q?.trim().toLowerCase();
  const list = live()
    .filter((r) => (query.tab === "mine" ? !r.system && r.ownerId === who.id : visible(r)))
    .filter((r) => !q || r.title.toLowerCase().includes(q))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
  const all = store().filter(counted);
  return {
    clips: list.map(toClip),
    usage: {
      mineBytes: sum(all.filter((r) => r.ownerId === who.id)),
      mineLimitBytes: CLIP_PERSON_LIMIT_BYTES,
      totalBytes: sum(all),
      totalLimitBytes: CLIP_TOTAL_LIMIT_BYTES,
    },
  };
}

function find(id: string): ClipRow {
  const row = live().find((r) => r.id === id);
  if (!row) throw new ApiError("not_found", REMOVED, 404);
  return row;
}

function manageable(id: string): ClipRow {
  const row = find(id);
  if (!toClip(row).canManage) {
    const message = row.system ? "Only Superadmins can change a system clip." : "You can only change your own clips.";
    throw new ApiError("forbidden", message, 403);
  }
  return row;
}

function checkQuota(sizeBytes: number, system: boolean): void {
  if (system) return;
  const who = viewer();
  const all = store().filter(counted);
  const mine = sum(all.filter((r) => r.ownerId === who.id));
  if (mine + sizeBytes > CLIP_PERSON_LIMIT_BYTES) {
    throw new ApiError("invalid_input", `You have used ${mb(mine)} MB of 100 MB. Delete a clip to make room.`, 400, { field: "file" });
  }
  if (sum(all) + sizeBytes > CLIP_TOTAL_LIMIT_BYTES) {
    throw new ApiError("invalid_input", "The clip library is full. Ask a Superadmin to clear some space.", 400, { field: "file" });
  }
}

function createRow(input: CreateClipInput): ClipRow {
  const parsed = createClipBody.safeParse(input);
  if (!parsed.success) invalid(parsed.error.issues[0]?.message ?? "Check the clip details.");
  const body = parsed.data;
  const system = body.system === true;
  if (system && !isSuper()) throw new ApiError("forbidden", "Only Superadmins can add a system clip.", 403);
  const video = getBlob(body.videoFileId);
  if (!video) invalid("Upload the video first.", { field: "videoFileId" });
  if (video.size > CLIP_MAX_FILE_BYTES) invalid("Clips can be up to 15 MB. Trim or compress it and try again.", { field: "file" });
  checkQuota(video.size, system);
  const row: ClipRow = {
    id: newId("clip"),
    title: body.title,
    system,
    ownerId: system ? null : viewer().id,
    visibility: body.visibility,
    sizeBytes: video.size,
    durationMs: body.durationMs,
    width: body.width ?? null,
    height: body.height ?? null,
    createdAt: nowIso(),
    deletedAt: null,
    videoFileId: body.videoFileId,
    posterFileId: body.posterFileId && getBlob(body.posterFileId) ? body.posterFileId : null,
    demo: false,
  };
  store().push(row);
  return row;
}

function removeRows(targets: ClipRow[]): void {
  const at = nowIso();
  for (const r of targets) r.deletedAt = at;
}

function playback(r: ClipRow): ClipPlayback {
  if (r.demo) return { videoUrl: DEMO_VIDEO_URL, posterUrl: DEMO_POSTER_URL, durationMs: r.durationMs };
  return { videoUrl: blobUrl(r.videoFileId), posterUrl: r.posterFileId ? blobUrl(r.posterFileId) : null, durationMs: r.durationMs };
}

/**
 * For a chat message: the clip card for `clipId`, or null when it is unknown or removed. Throws forbidden for
 * another person's private clip (only the owner and Superadmins can send it).
 */
export function clipMediaFor(clipId: string): ChatMedia | null {
  const row = live().find((r) => r.id === clipId);
  if (!row) return null;
  if (!visible(row)) throw new ApiError("forbidden", "That clip is private.", 403);
  return { kind: "clip", title: row.title, clipId: row.id, durationMs: row.durationMs };
}

/** Marks a stored clip card as removed when its clip was deleted since the message was sent. */
export function refreshClipMedia(media: ChatMedia): ChatMedia {
  const row = store().find((r) => r.id === media.clipId);
  if (!row) return media;
  return row.deletedAt === null ? { ...media, title: row.title } : { ...media, removed: true };
}

export function mockClipsApi(): ClipsApi {
  return {
    list: (query) => mockRead(() => library(query)),
    create: (input) => mockWrite(() => toClip(createRow(input))),
    update: (id, input) =>
      mockWrite(() => {
        const parsed = updateClipBody.safeParse(input);
        if (!parsed.success) invalid(parsed.error.issues[0]?.message ?? "Check the clip details.");
        const row = manageable(id);
        if (parsed.data.title !== undefined) row.title = parsed.data.title;
        if (parsed.data.visibility !== undefined) row.visibility = parsed.data.visibility;
        return toClip(row);
      }),
    remove: (id) =>
      mockWrite(() => {
        removeRows([manageable(id)]);
      }),
    removeMany: (ids, onProgress) =>
      removeManyLoop(
        (batch) =>
          mockWrite(() => {
            if (!isSuper()) throw new ApiError("forbidden", "Only Superadmins can delete many clips at once.", 403);
            const now = batch.slice(0, removeChunk);
            const targets = live().filter((r) => now.includes(r.id));
            removeRows(targets);
            return { removed: targets.length, remaining: batch.slice(removeChunk) };
          }),
        ids,
        onProgress,
      ),
    play: (id) => mockRead(() => playback(find(id))),
    uploadVideo: (file) =>
      mockWrite(() => {
        if (file.type !== "video/mp4") invalid("Choose an MP4 video.", { field: "file" });
        if (file.size > CLIP_MAX_FILE_BYTES) invalid("Clips can be up to 15 MB. Trim or compress it and try again.", { field: "file" });
        return { fileId: rememberBlob(file) };
      }),
    uploadPoster: (blob) =>
      mockWrite(() => {
        if (blob.type !== "image/jpeg") invalid("The poster must be a JPEG picture.", { field: "poster" });
        return { fileId: rememberBlob(blob) };
      }),
  };
}

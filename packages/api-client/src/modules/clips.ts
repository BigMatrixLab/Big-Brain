import type { Clip, ClipLibrary, ClipListQuery, ClipPlayback, CreateClipInput, UpdateClipInput } from "@big-brain/types";
import { ApiError } from "../errors";
import { uploadFile } from "../files";
import type { Http } from "../http";
import { qs } from "../http";
import { removeManyLoop } from "./clips-remove";

export { mockClipsApi, resetMockClips, setMockClipRemoveChunk, clipMediaFor } from "./clips-mock";

/** The Clips library (docs/01-product/clips-plan.md). Short MP4 clips with sound, sent in chat and meetings. */
export interface ClipsApi {
  /** Tab "all" (default): system clips, public clips and my private ones. Tab "mine": my own, never system. Newest first. */
  list(query?: ClipListQuery): Promise<ClipLibrary>;
  /** Upload the files first (`uploadVideo`, `uploadPoster`), then create from their ids. */
  create(input: CreateClipInput): Promise<Clip>;
  /** Owner or Superadmin (a system clip: Superadmin only). */
  update(id: string, input: UpdateClipInput): Promise<Clip>;
  /** Soft delete. The video is removed and the quota is freed. */
  remove(id: string): Promise<void>;
  /**
   * Superadmin: deletes many. The server may delete only part per call, so this repeats until none are left,
   * calling `onProgress(done, total)` after each call. Returns how many were removed in all.
   */
  removeMany(ids: string[], onProgress?: (done: number, total: number) => void): Promise<number>;
  /** Signed addresses to play a clip. A removed or unknown clip fails with ApiError `not_found`. */
  play(id: string): Promise<ClipPlayback>;
  /** MP4 (H.264 + AAC), up to 15 MB. Returns the file id for `create`. */
  uploadVideo(file: File): Promise<{ fileId: string }>;
  /** JPEG picture made in the browser from a frame of the clip. Returns the file id for `create`. */
  uploadPoster(blob: Blob): Promise<{ fileId: string }>;
}

const enc = encodeURIComponent;

export function httpClipsApi(http: Http): ClipsApi {
  return {
    list: (query = {}) => http.get(`/v1/clips${qs({ ...query })}`),
    create: (input) => http.post("/v1/clips", input),
    update: (id, input) => http.patch(`/v1/clips/${enc(id)}`, input),
    remove: async (id) => {
      await http.delete(`/v1/clips/${enc(id)}`);
    },
    removeMany: (ids, onProgress) =>
      removeManyLoop((batch) => http.post("/v1/clips/remove", { ids: batch }), ids, onProgress),
    play: async (id) => {
      try {
        return await http.get<ClipPlayback>(`/v1/clips/${enc(id)}/play`);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) throw new ApiError("not_found", "This clip was removed.", 404);
        throw error;
      }
    },
    uploadVideo: async (file) => ({ fileId: await uploadFile(http, file, { name: file.name || "clip.mp4", ownerModule: "clip" }) }),
    uploadPoster: async (blob) => ({ fileId: await uploadFile(http, blob, { name: "poster.jpg", ownerModule: "clip_poster" }) }),
  };
}

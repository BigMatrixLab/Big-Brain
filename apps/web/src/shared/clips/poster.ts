import { CLIP_POSTER_MAX_BYTES } from "@big-brain/types";
import { CLIP_FILE_PROBLEM } from "./clip-format";

export const POSTER_MAX_WIDTH = 640;
const QUALITIES = [0.82, 0.7, 0.55, 0.4];
const MIN_WIDTH = 160;

/** The poster size: the video's own shape, at most 640 px wide, never enlarged. Even numbers. */
export function fitPosterSize(width: number, height: number, maxWidth: number = POSTER_MAX_WIDTH): { width: number; height: number } {
  const w = width > 0 ? width : 16;
  const h = height > 0 ? height : 9;
  const scale = Math.min(1, maxWidth / w);
  return { width: Math.max(2, Math.round((w * scale) / 2) * 2), height: Math.max(2, Math.round((h * scale) / 2) * 2) };
}

/** Where to take the poster frame: about 0.5 s in, or the middle of a very short clip. */
export function posterTimeSeconds(durationSeconds: number): number {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return 0;
  return durationSeconds >= 1 ? 0.5 : durationSeconds / 2;
}

export type RenderPoster = (width: number, height: number, quality: number) => Promise<Blob | null>;

/**
 * Makes a JPEG under the poster limit: lowers the quality first, then the size, until it fits.
 * `render` draws the frame at a size and quality (a canvas in the browser, a stub in tests).
 * Returns null only when nothing small enough could be made.
 */
export async function reducePoster(render: RenderPoster, width: number, height: number, maxBytes: number = CLIP_POSTER_MAX_BYTES): Promise<Blob | null> {
  let size = fitPosterSize(width, height);
  for (;;) {
    for (const quality of QUALITIES) {
      const blob = await render(size.width, size.height, quality);
      if (blob && blob.size <= maxBytes) return blob;
    }
    if (size.width <= MIN_WIDTH) return null;
    size = fitPosterSize(width, height, Math.max(MIN_WIDTH, Math.floor(size.width * 0.75)));
  }
}

export interface ClipFileInfo {
  durationMs: number;
  width: number;
  height: number;
  poster: Blob | null;
}

function once(target: EventTarget, ok: string, fail = "error"): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = () => {
      target.removeEventListener(ok, onOk);
      target.removeEventListener(fail, onFail);
    };
    const onOk = () => (done(), resolve());
    const onFail = () => (done(), reject(new Error(CLIP_FILE_PROBLEM)));
    target.addEventListener(ok, onOk);
    target.addEventListener(fail, onFail);
  });
}

/** Reads the length and shape with a hidden video and takes the poster frame. Rejects with a message to show. */
export async function readClipFile(file: File): Promise<ClipFileInfo> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  try {
    const loaded = once(video, "loadedmetadata");
    video.src = url;
    await loaded;
    const durationMs = Math.round(video.duration * 1000);
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) throw new Error(CLIP_FILE_PROBLEM);
    let poster: Blob | null = null;
    try {
      const seeked = once(video, "seeked");
      video.currentTime = posterTimeSeconds(video.duration);
      await seeked;
      const canvas = document.createElement("canvas");
      const render: RenderPoster = (w, h, quality) =>
        new Promise((resolve) => {
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) return resolve(null);
          ctx.drawImage(video, 0, 0, w, h);
          canvas.toBlob((b) => resolve(b), "image/jpeg", quality);
        });
      poster = await reducePoster(render, width, height);
    } catch {
      poster = null; // the clip still works without a poster
    }
    return { durationMs, width, height, poster };
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

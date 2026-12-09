import { ApiError } from "../errors";
import type { FileUrlOptions } from "../files";

/**
 * Mock mode has no server, so files picked in the browser stay in memory for this tab.
 * A download link is an object URL of that Blob. Seeded sample files have no bytes.
 */
const blobs = new Map<string, Blob>();
let counter = 0;

/** Keeps a file under a new id (or the given key) and returns the key. */
export function rememberBlob(blob: Blob, key?: string): string {
  const id = key ?? `fil_mock_${++counter}`;
  blobs.set(id, blob);
  return id;
}

/** The remembered bytes of a file, or undefined for a seeded sample file. */
export function getBlob(key: string): Blob | undefined {
  return blobs.get(key);
}

/** What a download of a seeded sample file saves in mock mode: it has no real bytes. */
const PLACEHOLDER_TEXT = "This is a sample file from Big Brain's demo data. It has no real content. On the real server the stored file downloads here.\n";

/**
 * An object URL for a remembered file, or a clear error for files that only exist on the real server.
 * With `download: true` a seeded sample file (no bytes) gives a small placeholder text file instead, so
 * Download still saves something in mock mode. Previews keep the error.
 */
export function blobUrl(key: string, options?: FileUrlOptions): string {
  if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
    throw new ApiError("not_found", "This sample file has no content here. Files open on the real server.", 404);
  }
  const blob = blobs.get(key) ?? (options?.download ? new Blob([PLACEHOLDER_TEXT], { type: "text/plain" }) : undefined);
  if (!blob) throw new ApiError("not_found", "This sample file has no content here. Files open on the real server.", 404);
  return URL.createObjectURL(blob);
}

export function mockFilesApi() {
  return { url: async (fileId: string, options?: FileUrlOptions) => blobUrl(fileId, options) };
}

import { ApiError } from "../errors";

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

/** An object URL for a remembered file, or a clear error for files that only exist on the real server. */
export function blobUrl(key: string): string {
  const blob = blobs.get(key);
  if (!blob || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
    throw new ApiError("not_found", "This sample file has no content here. Files open on the real server.", 404);
  }
  return URL.createObjectURL(blob);
}

export function mockFilesApi() {
  return { url: async (fileId: string) => blobUrl(fileId) };
}

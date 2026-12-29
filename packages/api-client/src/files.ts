import type { Http } from "./http";

/** Which module owns the file: sets the size limit and who may read it (docs/17-decisions/0012). */
export type FileOwnerModule = "card" | "chat" | "expense" | "fund" | "fund_call" | "document" | "person_file" | "leave" | "clip" | "clip_poster" | "note";

interface UploadTarget {
  fileId: string;
  uploadUrl: string;
  expiresAt: string;
}

/**
 * Uploads a file's bytes before the record that points at it is saved:
 * asks the API for a signed URL, PUTs the bytes, and returns the new file id.
 */
export async function uploadFile(http: Http, blob: Blob, meta: { name: string; ownerModule: FileOwnerModule }): Promise<string> {
  const target = await http.post<UploadTarget>("/v1/files/upload-url", {
    fileName: meta.name,
    contentType: blob.type || "application/octet-stream",
    size: blob.size,
    ownerModule: meta.ownerModule,
  });
  await http.putBlob(target.uploadUrl, blob);
  return target.fileId;
}

/** `download: true` asks for a link that saves the file (Content-Disposition: attachment) instead of showing it. */
export interface FileUrlOptions {
  download?: boolean;
}

/** The query string a file URL endpoint takes for these options. */
export function fileUrlQuery(options?: FileUrlOptions): string {
  return options?.download ? "?download=1" : "";
}

/** A short-lived download link for a stored file. The API checks access first. */
export interface FilesApi {
  url(fileId: string, options?: FileUrlOptions): Promise<string>;
}

export function httpFilesApi(http: Http): FilesApi {
  return {
    url: async (fileId, options) => (await http.get<{ url: string; expiresAt: string }>(`/v1/files/${encodeURIComponent(fileId)}/url${fileUrlQuery(options)}`)).url,
  };
}

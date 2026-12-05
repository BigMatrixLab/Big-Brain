import type { FileExportEventBody, FileManifestPage, FileUrls, StorageUsage } from "@big-brain/types";
import type { Http } from "../http";

/** Storage meter and file export, Superadmin only (docs/07-api/README.md, "Admin: storage"). */
export interface StorageApi {
  usage(): Promise<StorageUsage>;
  /** 500 rows a page; pass the previous page's `nextCursor`. */
  manifest(cursor?: string): Promise<FileManifestPage>;
  /** Signed download links (with dl=1) for up to 50 files. */
  urls(fileIds: string[]): Promise<FileUrls>;
  /** Records that the file list was saved or an export started. */
  logEvent(event: FileExportEventBody): Promise<void>;
}

const todo = (): never => {
  throw new Error("Storage client not implemented yet");
};

export function httpStorageApi(_http: Http): StorageApi {
  return { usage: todo, manifest: todo, urls: todo, logEvent: todo };
}

export function mockStorageApi(): StorageApi {
  return httpStorageApi(undefined as never);
}

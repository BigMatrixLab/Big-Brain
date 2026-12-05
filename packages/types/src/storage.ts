// Storage meter and file export, Superadmin only (document-hub-library-plan.md, Slice C;
// decision 0018; docs/07-api, "Admin: storage").

/** GET /v1/admin/storage. Bytes of confirmed files. */
export interface StorageUsage {
  totalBytes: number;
  /** Per `files.owner_module` ("library", "chat", "card" ...), largest first. */
  byModule: Array<{ module: string; bytes: number; files: number }>;
  /** 10 GB, R2's free storage. */
  limitBytes: number;
  /** 8 GB: past this Superadmins see a banner. */
  warnBytes: number;
}

/** One stored file in the manifest. */
export interface FileManifestRow {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  sha256: string | null;
  module: string;
  bucket: string;
  r2Key: string;
  createdAt: string;
  /** User id of the uploader. */
  uploadedBy: string;
  /** "Company", "Lab" or "Both" for library files; null otherwise. */
  entity: string | null;
  /** Project name for library files linked to a project; null otherwise. */
  project: string | null;
  /**
   * Where the export writes it, with "/" separators and names safe on Windows, macOS and Linux:
   * library files `Library/<Company|Lab|Both>/<category>/<title> (v<n>).<ext>`,
   * other files `<Module>/<yyyy-mm>/<id>-<filename>` (Dhaka month of createdAt).
   */
  path: string;
}

/** GET /v1/admin/files/manifest?cursor=: 500 rows a page, oldest first. */
export interface FileManifestPage {
  rows: FileManifestRow[];
  nextCursor: string | null;
}

/** POST /v1/admin/files/urls: up to 50 ids in. */
export interface FileUrlsBody {
  fileIds: string[];
}

/** POST /v1/admin/files/events: written to the audit log when the browser saves the list or starts an export. */
export interface FileExportEventBody {
  kind: "list_downloaded" | "export_started";
  fileCount: number;
}

/** Signed download links (with `dl=1`) for the ids that exist; unknown ids are left out. */
export interface FileUrls {
  urls: Array<{ id: string; url: string }>;
  expiresAt: string;
}

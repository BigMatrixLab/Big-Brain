import { z } from "zod";

// Admin storage and file export (docs/07-api/README.md, "Admin: storage").

/** GET /v1/admin/files/manifest?cursor= */
export const fileManifestQuery = z.object({ cursor: z.string().max(200).optional() });

/** POST /v1/admin/files/urls */
export const fileUrlsBody = z.object({
  fileIds: z.array(z.string().min(1).max(100)).min(1, "Send at least one file id.").max(50, "Send up to 50 file ids at a time."),
});

/** POST /v1/admin/files/events */
export const fileExportEventBody = z.object({
  kind: z.enum(["list_downloaded", "export_started"]),
  fileCount: z.number().int().nonnegative(),
});

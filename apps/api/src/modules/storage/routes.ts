import { fileExportEventBody, fileManifestQuery, fileUrlsBody } from "@big-brain/validation";
import { Hono } from "hono";
import { auditInsert } from "../../common/audit";
import { requireLevel } from "../../common/session";
import { parseBody, parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import { fileManifest, fileUrls, storageUsage } from "./service";

// Storage meter and file export, Superadmin only (docs/07-api/README.md, "Admin: storage").
export const routes = new Hono<AppEnv>();

const SUPER_ONLY = "Only Superadmins can see storage and export files.";
const target = { type: "storage", id: "files", label: "Stored files" } as const;
const plural = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;

routes.get("/v1/admin/storage", async (c) => {
  requireLevel(c, "superadmin", SUPER_ONLY);
  return c.json(await storageUsage(c.var.db));
});

routes.get("/v1/admin/files/manifest", async (c) => {
  requireLevel(c, "superadmin", SUPER_ONLY);
  const { cursor } = parseQuery(c, fileManifestQuery);
  return c.json(await fileManifest(c.var.db, cursor));
});

routes.post("/v1/admin/files/urls", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPER_ONLY);
  const { fileIds } = await parseBody(c, fileUrlsBody);
  const result = await fileUrls(c, fileIds);
  await auditInsert(c.var.db, c, {
    actorId: viewer.id,
    action: "files.urls_issued",
    target,
    details: `Issued download links for ${plural(result.urls.length)}`,
    metadata: { count: result.urls.length },
  });
  return c.json(result);
});

routes.post("/v1/admin/files/events", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPER_ONLY);
  const { kind, fileCount } = await parseBody(c, fileExportEventBody);
  await auditInsert(c.var.db, c, {
    actorId: viewer.id,
    action: kind === "list_downloaded" ? "files.list_downloaded" : "files.export_started",
    target,
    details: kind === "list_downloaded" ? `Downloaded the file list (${plural(fileCount)})` : `Started a full file export (${plural(fileCount)})`,
    metadata: { count: fileCount },
  });
  return c.body(null, 204);
});

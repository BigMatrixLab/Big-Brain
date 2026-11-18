import type { AuditAction } from "@big-brain/types";
import { auditExportQuery, auditListQuery } from "@big-brain/validation";
import { Hono } from "hono";
import { auditInsert } from "../../common/audit";
import { apiOrigin } from "../../common/people";
import { requireLevel } from "../../common/session";
import { parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import { auditToCsv, exportAudit, listAudit } from "./service";

// Routes for the audit log (docs/07-api/README.md, "Audit log"). Superadmin only. Mounted under /api.
export const routes = new Hono<AppEnv>();

routes.get("/v1/audit-log", async (c) => {
  requireLevel(c, "superadmin", "Only Superadmins can read the audit log.");
  const query = parseQuery(c, auditListQuery);
  // The schema checks the shape; an unknown action simply matches nothing.
  return c.json(await listAudit(c.var.db, apiOrigin(c), { ...query, action: query.action as AuditAction | undefined }));
});

routes.get("/v1/audit-log/export", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can export the audit log.");
  const parsed = parseQuery(c, auditExportQuery);
  const filters = { ...parsed, action: parsed.action as AuditAction | undefined };
  const entries = await exportAudit(c.var.db, apiOrigin(c), filters);
  const csv = auditToCsv(entries);
  // The export is itself audited (security.md). Written after the read so it never lists itself.
  await auditInsert(c.var.db, c, {
    actorId: viewer.id,
    action: "audit.exported",
    target: { type: "audit", id: "audit_log", label: "Audit log" },
    details: `${entries.length} ${entries.length === 1 ? "entry" : "entries"} exported as CSV`,
    metadata: { filters },
  });
  return c.json({ csv });
});

import { schema } from "@big-brain/db";
import { homeRoutes } from "@big-brain/shared";
import {
  createDraftBody,
  hubQuery,
  issueDocumentBody,
  prefillBody,
  revokeBody,
  updateDraftBody,
  uploadDocumentBody,
} from "@big-brain/validation";
import type { DocumentTypeId, UploadedDocument } from "@big-brain/types";
import { and, eq, isNull } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { activityItems } from "../../common/activity";
import { auditInsert } from "../../common/audit";
import { notFound, rateLimited } from "../../common/errors";
import { createUpload, downloadUrl } from "../../common/files";
import { kickDispatcher } from "../../common/notify";
import { isAdmin } from "../../common/permissions";
import { apiOrigin, loadPersonRefs, refOrPlaceholder } from "../../common/people";
import { requireLevel, requireViewer } from "../../common/session";
import { parseBody, parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import "./files";
import { issueDocument, prefill, revokeDocument, saveDraft, setDraftDiscarded } from "./mutations";
import { findDocument, listHub, loadTypes, myDocuments, toRecords, verifyReference } from "./service";

// Routes for the Document Hub (docs/07-api/README.md). Paths start with /v1; mounted under /api.
export const routes = new Hono<AppEnv>();

/** How an upload is named in the activity text. The file's title is the person's own words, so it stays out. */
const UPLOAD_KIND_PHRASE = { cv: "a CV", nid: "an ID document", certificate: "a certificate", contract: "a contract", other: "a file" } as const;

const ADMIN_ONLY = "Only Admins and Superadmins can use the Document Hub.";

routes.get("/v1/document-types", async (c) => {
  requireLevel(c, "admin", ADMIN_ONLY);
  return c.json(await loadTypes(c.var.db));
});

routes.get("/v1/me/documents", async (c) => {
  const viewer = requireViewer(c);
  return c.json(await myDocuments(c.var.db, apiOrigin(c), viewer.id));
});

routes.post("/v1/me/documents/uploads", async (c) => {
  const viewer = requireViewer(c);
  const input = await parseBody(c, uploadDocumentBody);
  const upload = await createUpload(c, viewer, { fileName: input.fileName, contentType: input.mimeType, size: input.size, ownerModule: "person_file" });
  const db = c.var.db;
  const now = Date.now();
  const id = newId("upl", now);
  const activity = await activityItems(db, c.env, {
    event: "documents.person_file_uploaded",
    actorId: viewer.id,
    text: `uploaded ${UPLOAD_KIND_PHRASE[input.kind]} to ${viewer.name}'s folder`,
    place: "Documents",
    link: homeRoutes.documents,
  });
  await db.batch([db.insert(schema.personFiles).values({ id, userId: viewer.id, fileId: upload.fileId, title: input.title, kind: input.kind, uploadedBy: viewer.id, uploadedAt: now }), ...activity]);
  kickDispatcher(c.env, c.executionCtx);
  const refs = await loadPersonRefs(db, apiOrigin(c), [viewer.id]);
  const record: UploadedDocument = {
    id,
    title: input.title,
    kind: input.kind,
    fileName: input.fileName,
    size: input.size,
    mimeType: input.mimeType,
    uploadedAt: new Date(now).toISOString(),
    owner: refOrPlaceholder(refs, viewer.id),
  };
  // fileId, uploadUrl and expiresAt are extras: PUT the bytes to uploadUrl, then POST /v1/files/:fileId/confirm.
  return c.json({ ...record, fileId: upload.fileId, uploadUrl: upload.uploadUrl, expiresAt: upload.expiresAt });
});

/** Download link for an uploaded file. The owner, or an Admin (audited when it is someone else's). */
routes.get("/v1/documents/uploads/:id/url", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const row = await db
    .select()
    .from(schema.personFiles)
    .where(and(eq(schema.personFiles.id, c.req.param("id")), isNull(schema.personFiles.deletedAt)))
    .get();
  if (!row || (row.userId !== viewer.id && !isAdmin(viewer))) notFound("That file");
  if (row.userId !== viewer.id) {
    await auditInsert(db, c, {
      actorId: viewer.id,
      action: "document.viewed",
      target: { type: "document", id: row.id, label: row.title },
      details: "Opened an uploaded file from someone else's folder",
    });
  }
  return c.json(await downloadUrl(c, row.fileId));
});

routes.get("/v1/documents", async (c) => {
  requireLevel(c, "admin", ADMIN_ONLY);
  const query = parseQuery(c, hubQuery);
  return c.json(await listHub(c.var.db, apiOrigin(c), { ...query, type: query.type as DocumentTypeId | undefined }));
});

routes.post("/v1/documents/prefill", async (c) => {
  const viewer = requireLevel(c, "admin", ADMIN_ONLY);
  const input = await parseBody(c, prefillBody);
  return c.json(await prefill(c, viewer, apiOrigin(c), input));
});

routes.post("/v1/documents", async (c) => {
  const viewer = requireLevel(c, "admin", ADMIN_ONLY);
  const input = await parseBody(c, createDraftBody);
  const id = await saveDraft(c.var.db, viewer, input);
  return c.json(await recordOf(c.var.db, apiOrigin(c), id));
});

routes.get("/v1/documents/:id", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const row = await findDocument(db, c.req.param("id"));
  if (!row) notFound("That document");
  const own = row.subjectUserId === viewer.id;
  if (!isAdmin(viewer) && (!own || row.status === "draft")) notFound("That document");
  const audited = isAdmin(viewer) && !own && row.subjectUserId !== null;
  const [record] = await toRecords(db, apiOrigin(c), [row], audited ? new Set([row.id]) : new Set());
  if (!record) notFound("That document");
  if (audited) {
    await auditInsert(db, c, {
      actorId: viewer.id,
      action: "document.viewed",
      target: { type: "document", id: row.id, label: `${record.title} ${record.referenceNumber ?? "draft"}` },
      details: `Viewed ${record.person?.name ?? "a person"}'s document`,
    });
  }
  return c.json(record);
});

routes.patch("/v1/documents/:id", async (c) => {
  const viewer = requireLevel(c, "admin", ADMIN_ONLY);
  const input = await parseBody(c, updateDraftBody);
  const id = await saveDraft(c.var.db, viewer, input, c.req.param("id"));
  return c.json(await recordOf(c.var.db, apiOrigin(c), id));
});

routes.delete("/v1/documents/:id", async (c) => {
  const viewer = requireLevel(c, "admin", ADMIN_ONLY);
  await setDraftDiscarded(c.var.db, viewer, c.req.param("id"), true);
  return c.body(null, 204);
});

routes.post("/v1/documents/:id/restore", async (c) => {
  const viewer = requireLevel(c, "admin", ADMIN_ONLY);
  const id = c.req.param("id");
  await setDraftDiscarded(c.var.db, viewer, id, false);
  return c.json(await recordOf(c.var.db, apiOrigin(c), id));
});

routes.post("/v1/documents/:id/issue", async (c) => {
  const viewer = requireLevel(c, "admin", ADMIN_ONLY);
  const body = await parseBody(c, issueDocumentBody);
  const row = await issueDocument(c, viewer, c.req.param("id"), body.fields);
  const [record] = await toRecords(c.var.db, apiOrigin(c), [row]);
  return c.json(record);
});

routes.post("/v1/documents/:id/revoke", async (c) => {
  const viewer = requireLevel(c, "admin", ADMIN_ONLY);
  const { reason } = await parseBody(c, revokeBody);
  const row = await revokeDocument(c, viewer, c.req.param("id"), reason);
  const [record] = await toRecords(c.var.db, apiOrigin(c), [row]);
  return c.json(record);
});

async function recordOf(db: AppEnv["Variables"]["db"], origin: string, id: string) {
  const row = await db.select().from(schema.documents).where(eq(schema.documents.id, id)).get();
  if (!row) notFound("That document");
  const [record] = await toRecords(db, origin, [row]);
  return record;
}

// ---------- Public verify ----------

const VERIFY_LIMIT = 60;
const VERIFY_WINDOW_MS = 10 * 60 * 1000;
const VERIFY_LOCK_MS = 10 * 60 * 1000;

/** Counts every verify request per IP in login_throttle ("verify:<ip>"). Locks the IP for 10 minutes past 60 in 10 minutes. */
async function throttleVerify(c: Context<AppEnv>): Promise<void> {
  const db = c.var.db;
  const key = `verify:${c.req.header("cf-connecting-ip") ?? "unknown"}`;
  const now = Date.now();
  const row = await db.select().from(schema.loginThrottle).where(eq(schema.loginThrottle.key, key)).get();
  if (row?.lockedUntil && row.lockedUntil > now) {
    rateLimited("Too many lookups. Try again in a few minutes.", { retryAfterSeconds: Math.ceil((row.lockedUntil - now) / 1000) });
  }
  const fresh = !row || now - row.windowStartedAt > VERIFY_WINDOW_MS;
  const count = fresh ? 1 : row.failedCount + 1;
  const lockedUntil = count > VERIFY_LIMIT ? now + VERIFY_LOCK_MS : null;
  await db
    .insert(schema.loginThrottle)
    .values({ key, failedCount: count, windowStartedAt: fresh ? now : row.windowStartedAt, lockedUntil })
    .onConflictDoUpdate({
      target: schema.loginThrottle.key,
      set: { failedCount: count, windowStartedAt: fresh ? now : row.windowStartedAt, lockedUntil },
    });
  if (lockedUntil) rateLimited("Too many lookups. Try again in a few minutes.", { retryAfterSeconds: Math.ceil(VERIFY_LOCK_MS / 1000) });
}

routes.get("/v1/verify/:ref", async (c) => {
  await throttleVerify(c);
  const result = await verifyReference(c.var.db, c.req.param("ref"));
  if (!result) notFound("That document");
  c.header("cache-control", "no-store");
  return c.json(result);
});

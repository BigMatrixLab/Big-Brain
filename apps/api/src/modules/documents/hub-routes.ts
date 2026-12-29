import { schema } from "@big-brain/db";
import {
  categoryBody,
  categoryPatch,
  fileBody,
  hubBulkBody,
  hubItemKind,
  hubItemPatch,
  hubItemsQuery,
  libraryItemBody,
  personFileBody,
} from "@big-brain/validation";
import type { HubItem, HubItemKind } from "@big-brain/types";
import { countHubItems, normalizeTags, pageHubItems } from "@big-brain/api-client/modules/documents-hub";
import { dhakaDayKey } from "@big-brain/shared";
import { and, eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import { z } from "zod";
import { auditInsert } from "../../common/audit";
import { invalid, notFound } from "../../common/errors";
import { createUpload, downloadUrl } from "../../common/files";
import { isAdmin } from "../../common/permissions";
import { apiOrigin } from "../../common/people";
import { requireLevel, requireViewer } from "../../common/session";
import { parseBody, parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import {
  bulkUpdate,
  createCategory,
  createLibraryItem,
  dismissChanges,
  hubHistory,
  projectIdsOf,
  loadCategories,
  loadHubItem,
  loadHubItems,
  loadLibraryItem,
  nextLibraryVersion,
  updateCategory,
  updateHubItem,
} from "./hub";
import { approveDeletion, declineDeletion, deleteLibraryItem, listPendingDeletions, withdrawDeletion } from "./library-deletion";
import { isExportable, storageUsage, storedFiles } from "./storage";
// Registers the "document-expiry" job.
import "./jobs";

// The organised Document Hub (docs/07-api/README.md, "Document Hub"). Admin and Superadmin, except the owner's notice dismiss.
export const hubRoutes = new Hono<AppEnv>();

const ADMIN_ONLY = "Only Admins and Superadmins can use the Document Hub.";
type Batch = BatchItem<"sqlite">;

function kindParam(value: string): HubItemKind {
  const parsed = hubItemKind.safeParse(value);
  if (!parsed.success) notFound("That document");
  return parsed.data;
}

// ---------- Categories ----------

hubRoutes.get("/v1/document-categories", async (c) => {
  requireLevel(c, "admin", ADMIN_ONLY);
  return c.json(await loadCategories(c.var.db));
});

hubRoutes.post("/v1/document-categories", async (c) => {
  requireLevel(c, "admin", ADMIN_ONLY);
  return c.json(await createCategory(c.var.db, await parseBody(c, categoryBody)));
});

hubRoutes.patch("/v1/document-categories/:id", async (c) => {
  requireLevel(c, "admin", ADMIN_ONLY);
  return c.json(await updateCategory(c.var.db, c.req.param("id"), await parseBody(c, categoryPatch)));
});

// ---------- Items ----------

hubRoutes.get("/v1/hub/items", async (c) => {
  const viewer = requireLevel(c, "admin", ADMIN_ONLY);
  const query = parseQuery(c, hubItemsQuery);
  const [items, categories] = await Promise.all([loadHubItems(c.var.db, apiOrigin(c), viewer), loadCategories(c.var.db)]);
  return c.json(pageHubItems(items, query, dhakaDayKey(Date.now()), categories));
});

hubRoutes.get("/v1/hub/counts", async (c) => {
  const viewer = requireLevel(c, "admin", ADMIN_ONLY);
  const entity = c.req.query("entity");
  const items = await loadHubItems(c.var.db, apiOrigin(c), viewer);
  return c.json(countHubItems(items, entity === "solutions" || entity === "lab" ? entity : "all", dhakaDayKey(Date.now())));
});

hubRoutes.get("/v1/hub/items/:kind/:id", async (c) => {
  const viewer = requireLevel(c, "admin", ADMIN_ONLY);
  const kind = kindParam(c.req.param("kind"));
  const id = c.req.param("id");
  if (kind === "library") return c.json(await loadLibraryItem(c, apiOrigin(c), viewer, id));
  return c.json(await loadHubItem(c.var.db, apiOrigin(c), viewer, kind, id));
});

hubRoutes.patch("/v1/hub/items/:kind/:id", async (c) => {
  const viewer = requireLevel(c, "admin", ADMIN_ONLY);
  const patch = await parseBody(c, hubItemPatch);
  return c.json(await updateHubItem(c, apiOrigin(c), viewer, kindParam(c.req.param("kind")), c.req.param("id"), patch));
});

hubRoutes.get("/v1/hub/items/:kind/:id/history", async (c) => {
  const viewer = requireLevel(c, "admin", ADMIN_ONLY);
  return c.json(await hubHistory(c.var.db, apiOrigin(c), viewer, kindParam(c.req.param("kind")), c.req.param("id")));
});

hubRoutes.post("/v1/hub/bulk", async (c) => {
  const viewer = requireLevel(c, "admin", ADMIN_ONLY);
  return c.json(await bulkUpdate(c, apiOrigin(c), viewer, await parseBody(c, hubBulkBody)));
});

// ---------- Organisation files ----------

hubRoutes.post("/v1/library", async (c) => {
  const viewer = requireLevel(c, "admin", ADMIN_ONLY);
  return c.json(await createLibraryItem(c, apiOrigin(c), viewer, await parseBody(c, libraryItemBody)));
});

// ---------- Deleting organisation files (Superadmins) ----------

const DELETE_SUPER_ONLY = "Only Superadmins can delete organisation files.";

/** Deletes an ordinary file at once; for a confidential one it asks the other Superadmins to approve, and deletes nothing yet. */
hubRoutes.delete("/v1/library/:id", async (c) => {
  const viewer = requireLevel(c, "superadmin", DELETE_SUPER_ONLY);
  return c.json(await deleteLibraryItem(c, apiOrigin(c), viewer, c.req.param("id")));
});

/** Deletions waiting for a second Superadmin, oldest first. */
hubRoutes.get("/v1/library/deletion-requests", async (c) => {
  requireLevel(c, "superadmin", DELETE_SUPER_ONLY);
  return c.json(await listPendingDeletions(c.var.db, apiOrigin(c)));
});

/** A different Superadmin from the one who asked approves: the file is deleted. */
hubRoutes.post("/v1/library/deletion-requests/:id/approve", async (c) => {
  const viewer = requireLevel(c, "superadmin", DELETE_SUPER_ONLY);
  await approveDeletion(c, viewer, c.req.param("id"));
  return c.json({ status: "deleted" as const });
});

hubRoutes.post("/v1/library/deletion-requests/:id/decline", async (c) => {
  const viewer = requireLevel(c, "superadmin", DELETE_SUPER_ONLY);
  const { note } = await parseBody(c, z.object({ note: z.string().trim().max(300).optional() }));
  await declineDeletion(c, viewer, c.req.param("id"), note);
  return c.json({ status: "kept" as const });
});

/** The Superadmin who asked takes the request back. */
hubRoutes.post("/v1/library/deletion-requests/:id/withdraw", async (c) => {
  const viewer = requireLevel(c, "superadmin", DELETE_SUPER_ONLY);
  await withdrawDeletion(c, viewer, c.req.param("id"));
  return c.json({ status: "kept" as const });
});

/** A new file (version) for an organisation file. PUT the bytes to `uploadUrl`. */
hubRoutes.post("/v1/library/:id/files", async (c) => {
  const viewer = requireLevel(c, "admin", ADMIN_ONLY);
  const id = c.req.param("id");
  const input = await parseBody(c, fileBody);
  const db = c.var.db;
  await loadHubItem(db, apiOrigin(c), viewer, "library", id);
  const upload = await createUpload(c, viewer, { fileName: input.fileName, contentType: input.mimeType, size: input.size, ownerModule: "library_file" });
  const now = Date.now();
  const version = await nextLibraryVersion(db, id);
  await db.batch([
    db.insert(schema.libraryFiles).values({ id: newId("lbf", now), itemId: id, fileId: upload.fileId, version, uploadedBy: viewer.id, uploadedAt: now }),
    db.update(schema.libraryItems).set({ updatedAt: now, updatedBy: viewer.id }).where(eq(schema.libraryItems.id, id)),
  ]);
  return c.json({ ...(await loadLibraryItem(c, apiOrigin(c), viewer, id)), uploadUrl: upload.uploadUrl, expiresAt: upload.expiresAt });
});

/**
 * Download link for one file of an organisation file. Admins and Superadmins; Members only for files
 * linked to a project they belong to (never confidential). Confidential ones are audited.
 */
hubRoutes.get("/v1/library/files/:fileId/url", async (c) => {
  const viewer = requireViewer(c);
  const fileId = c.req.param("fileId");
  const db = c.var.db;
  const row = await db.select({ itemId: schema.libraryFiles.itemId }).from(schema.libraryFiles).where(eq(schema.libraryFiles.fileId, fileId)).get();
  if (!row) notFound("That file");
  const item = await loadHubItem(db, apiOrigin(c), isAdmin(viewer) ? viewer : { ...viewer, level: "member" }, "library", row.itemId);
  if (!isAdmin(viewer) && (item.archived || !item.project || !(await projectIdsOf(db, viewer.id)).includes(item.project.id))) notFound("That file");
  if (item.confidential) {
    await auditInsert(db, c, { actorId: viewer.id, action: "document.viewed", target: { type: "document", id: item.id, label: item.title }, details: "Opened a confidential file" });
  }
  return c.json(await downloadUrl(c, fileId));
});

// ---------- People's files ----------

/** An Admin or Superadmin adds a file to someone's folder. PUT the bytes to `uploadUrl`. */
hubRoutes.post("/v1/people/:id/files", async (c) => {
  const viewer = requireLevel(c, "admin", ADMIN_ONLY);
  const personId = c.req.param("id");
  const input = await parseBody(c, personFileBody);
  const db = c.var.db;
  const person = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.id, personId)).get();
  if (!person) notFound("That person");
  const categories = await loadCategories(db);
  if (input.categoryId && !categories.some((cat) => cat.id === input.categoryId && !cat.retired)) invalid("Choose a category from the list.");
  const upload = await createUpload(c, viewer, { fileName: input.fileName, contentType: input.mimeType, size: input.size, ownerModule: "person_file" });
  const now = Date.now();
  const id = newId("upl", now);
  const tags = normalizeTags(input.tags);
  await db.batch([
    db.insert(schema.personFiles).values({
      id,
      userId: personId,
      fileId: upload.fileId,
      title: input.title.trim(),
      kind: input.kind,
      uploadedBy: viewer.id,
      uploadedAt: now,
      categoryId: input.categoryId ?? null,
      entityId: input.entity ?? null,
      projectId: input.projectId ?? null,
      expiresOn: input.expiresOn ?? null,
      notes: input.notes?.trim() || null,
      updatedAt: now,
    }),
    ...(tags.length ? [db.insert(schema.documentTagLinks).values(tags.map((tag) => ({ itemKind: "upload", itemId: id, tag })))] : []),
    auditInsert(db, c, { actorId: viewer.id, action: "document.organised", target: { type: "person", id: personId, label: input.title }, details: "Added a file to someone's folder" }),
  ] as [Batch, ...Batch[]]);
  const item: HubItem = await loadHubItem(db, apiOrigin(c), viewer, "upload", id);
  return c.json({ ...item, uploadUrl: upload.uploadUrl, expiresAt: upload.expiresAt });
});

/** The owner hides the notice about a Superadmin's change to their file. */
hubRoutes.post("/v1/me/documents/uploads/:id/changes/dismiss", async (c) => {
  const viewer = requireViewer(c);
  const id = c.req.param("id");
  const own = await c.var.db
    .select({ id: schema.personFiles.id })
    .from(schema.personFiles)
    .where(and(eq(schema.personFiles.id, id), eq(schema.personFiles.userId, viewer.id)))
    .get();
  if (!own) notFound("That file");
  await dismissChanges(c.var.db, viewer.id, id);
  return c.body(null, 204);
});

// ---------- Storage meter and export (Superadmin) ----------

const SUPER_ONLY = "Only Superadmins can see storage and export files.";

hubRoutes.get("/v1/storage", async (c) => {
  requireLevel(c, "superadmin", SUPER_ONLY);
  return c.json(await storageUsage(c.var.db));
});

/** Every stored file with its export path. Downloading the list is audited. */
hubRoutes.get("/v1/storage/files", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPER_ONLY);
  const files = await storedFiles(c.var.db);
  await auditInsert(c.var.db, c, { actorId: viewer.id, action: "storage.exported", target: { type: "audit", id: "storage", label: "Stored files" }, details: `Listed ${files.length} stored files` });
  return c.json(files);
});

/** Starts an export of every file: written to the audit log once per run. */
hubRoutes.post("/v1/storage/export", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPER_ONLY);
  const { count } = await parseBody(c, z.object({ count: z.number().int().min(0).max(1_000_000) }));
  await auditInsert(c.var.db, c, { actorId: viewer.id, action: "storage.exported", target: { type: "audit", id: "storage", label: "Stored files" }, details: `Started exporting ${count} files` });
  return c.body(null, 204);
});

/** Download link for any stored file, for the export. Pictures of locked notes are not in it. */
hubRoutes.get("/v1/storage/files/:id/url", async (c) => {
  requireLevel(c, "superadmin", SUPER_ONLY);
  const file = await c.var.db.select({ id: schema.files.id, ownerModule: schema.files.ownerModule }).from(schema.files).where(eq(schema.files.id, c.req.param("id"))).get();
  if (!file || !(await isExportable(c.var.db, file))) notFound("That file");
  return c.json(await downloadUrl(c, file.id));
});
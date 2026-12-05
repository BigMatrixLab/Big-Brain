import { schema, type Db } from "@big-brain/db";
import type { LibraryHistoryAction } from "@big-brain/types";
import type { createLibraryDocumentBody, updateLibraryDocumentBody } from "@big-brain/validation";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Context } from "hono";
import type { z } from "zod";
import { activityItems } from "../../common/activity";
import { auditInsert } from "../../common/audit";
import { conflict, invalid } from "../../common/errors";
import { kickDispatcher } from "../../common/notify";
import type { Viewer } from "../../common/session";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import type { LibraryRow } from "./library-service";

// Writes for the library. Each change, its history row and any audit row go in one db.batch().

const docs = schema.libraryDocuments;
type CreateBody = z.output<typeof createLibraryDocumentBody>;
type UpdateBody = z.output<typeof updateLibraryDocumentBody>;

const history = (db: Db, documentId: string, action: LibraryHistoryAction, by: string, at: number, oldValue: Record<string, unknown> | null, newValue: Record<string, unknown> | null) =>
  db.insert(schema.libraryDocumentHistory).values({ id: newId("ldh", at), documentId, action, oldValue, newValue, changedBy: by, changedAt: at });

/** The file must be a confirmed library upload by the viewer that no document uses yet. */
export async function assertUsableFile(db: Db, viewer: Viewer, fileId: string): Promise<void> {
  const file = await db.select().from(schema.files).where(eq(schema.files.id, fileId)).get();
  const bad = (message: string): never => invalid(message, { fileId: message });
  if (!file || file.uploadedBy !== viewer.id) bad("Upload the file again. We could not find your upload.");
  if (file!.ownerModule !== "library") bad("Upload this file as a library document.");
  if (!file!.confirmedAt) bad("The upload did not finish. Upload the file again.");
  const linked = await db.select({ id: schema.libraryDocumentFiles.id }).from(schema.libraryDocumentFiles).where(eq(schema.libraryDocumentFiles.fileId, fileId)).get();
  if (linked) bad("That file is already stored in the library. Upload it again to add it as new.");
}

async function assertLinks(db: Db, input: { categoryId?: string; projectId?: string | null; opportunityId?: string | null }, categoryMustBeOpen: boolean): Promise<void> {
  if (input.categoryId !== undefined && categoryMustBeOpen) {
    const cat = await db.select().from(schema.libraryCategories).where(eq(schema.libraryCategories.id, input.categoryId)).get();
    if (!cat) invalid("That category does not exist.", { categoryId: "Pick a category from the list." });
    if (cat!.retiredAt !== null) invalid("That category is retired.", { categoryId: "Pick a category that is not retired." });
  }
  if (input.projectId) {
    const p = await db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.id, input.projectId)).get();
    if (!p) invalid("That project does not exist.", { projectId: "Pick a project from the list." });
  }
  if (input.opportunityId) {
    const o = await db.select({ id: schema.fundOpportunities.id }).from(schema.fundOpportunities).where(and(eq(schema.fundOpportunities.id, input.opportunityId), isNull(schema.fundOpportunities.deletedAt))).get();
    if (!o) invalid("That opportunity does not exist.", { opportunityId: "Pick an opportunity from the list." });
  }
}

const libraryLink = (id: string) => `/documents/library/?doc=${encodeURIComponent(id)}`;

export async function createLibraryDocument(c: Context<AppEnv>, viewer: Viewer, input: CreateBody): Promise<string> {
  const db = c.var.db;
  await assertUsableFile(db, viewer, input.fileId);
  await assertLinks(db, input, true);
  const now = Date.now();
  const id = newId("ldoc", now);
  const activity = await activityItems(db, c.env, { event: "documents.library_added", actorId: viewer.id, text: `added ${input.title} to the library`, place: "Library", link: libraryLink(id) });
  await db.batch([
    db.insert(docs).values({
      id,
      title: input.title,
      categoryId: input.categoryId,
      entityScope: input.entityScope,
      counterparty: input.counterparty ?? null,
      projectId: input.projectId ?? null,
      opportunityId: input.opportunityId ?? null,
      signedOn: input.signedOn ?? null,
      expiresOn: input.expiresOn ?? null,
      tags: input.tags ?? [],
      notes: input.notes ?? null,
      confidential: input.confidential ?? false,
      currentFileId: input.fileId,
      createdBy: viewer.id,
      createdAt: now,
      updatedBy: viewer.id,
      updatedAt: now,
    }),
    db.insert(schema.libraryDocumentFiles).values({ id: newId("ldf", now), documentId: id, fileId: input.fileId, version: 1, note: input.versionNote ?? null, uploadedBy: viewer.id, uploadedAt: now }),
    history(db, id, "created", viewer.id, now, null, { title: input.title }),
    ...activity,
  ]);
  kickDispatcher(c.env, c.executionCtx);
  return id;
}

const EDITABLE = ["title", "categoryId", "entityScope", "counterparty", "projectId", "opportunityId", "signedOn", "expiresOn", "tags", "notes", "confidential"] as const;

export async function updateLibraryDocument(db: Db, viewer: Viewer, row: LibraryRow, input: UpdateBody): Promise<void> {
  const changes: Record<string, unknown> = {};
  const before: Record<string, unknown> = {};
  for (const key of EDITABLE) {
    const next = input[key];
    if (next === undefined) continue;
    const prev = row[key];
    const value = next === "" ? null : next;
    if (JSON.stringify(prev) === JSON.stringify(value)) continue;
    before[key] = prev;
    changes[key] = value;
  }
  if (Object.keys(changes).length === 0) return;
  const signed = (changes.signedOn !== undefined ? changes.signedOn : row.signedOn) as string | null;
  const expires = (changes.expiresOn !== undefined ? changes.expiresOn : row.expiresOn) as string | null;
  if (signed && expires && expires < signed) invalid("Pick an expiry date on or after the signed date.", { expiresOn: "Pick an expiry date on or after the signed date." });
  await assertLinks(db, { categoryId: changes.categoryId as string | undefined, projectId: changes.projectId as string | null | undefined, opportunityId: changes.opportunityId as string | null | undefined }, true);
  const now = Date.now();
  await db.batch([
    db.update(docs).set({ ...changes, updatedBy: viewer.id, updatedAt: now }).where(eq(docs.id, row.id)),
    history(db, row.id, "edited", viewer.id, now, before, changes),
  ]);
}

export async function addLibraryVersion(c: Context<AppEnv>, viewer: Viewer, row: LibraryRow, input: { fileId: string; note?: string | null }): Promise<void> {
  const db = c.var.db;
  await assertUsableFile(db, viewer, input.fileId);
  const max = await db.select({ v: sql<number | null>`max(${schema.libraryDocumentFiles.version})` }).from(schema.libraryDocumentFiles).where(eq(schema.libraryDocumentFiles.documentId, row.id)).get();
  const version = (max?.v ?? 0) + 1;
  const now = Date.now();
  const activity = await activityItems(db, c.env, { event: "documents.library_version", actorId: viewer.id, text: `uploaded version ${version} of ${row.title}`, place: "Library", link: libraryLink(row.id) });
  await db.batch([
    db.insert(schema.libraryDocumentFiles).values({ id: newId("ldf", now), documentId: row.id, fileId: input.fileId, version, note: input.note ?? null, uploadedBy: viewer.id, uploadedAt: now }),
    db.update(docs).set({ currentFileId: input.fileId, updatedBy: viewer.id, updatedAt: now }).where(eq(docs.id, row.id)),
    history(db, row.id, "version_added", viewer.id, now, null, { version }),
    ...activity,
  ]);
  kickDispatcher(c.env, c.executionCtx);
}

export async function setLibraryArchived(c: Context<AppEnv>, viewer: Viewer, row: LibraryRow, archive: boolean): Promise<void> {
  const db = c.var.db;
  if (archive && row.archivedAt !== null) conflict("That document is already archived.");
  if (!archive && row.archivedAt === null) conflict("That document is not archived.");
  const now = Date.now();
  const activity = archive ? await activityItems(db, c.env, { event: "documents.library_archived", actorId: viewer.id, text: `archived ${row.title} in the library`, place: "Library", link: libraryLink(row.id) }) : [];
  await db.batch([
    db.update(docs).set({ archivedAt: archive ? now : null, archivedBy: archive ? viewer.id : null, updatedBy: viewer.id, updatedAt: now }).where(eq(docs.id, row.id)),
    history(db, row.id, archive ? "archived" : "restored", viewer.id, now, null, null),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: (archive ? "library.archived" : "library.restored"),
      target: { type: "document", id: row.id, label: row.title },
      details: archive ? `Archived the library document ${row.title}` : `Restored the library document ${row.title}`,
    }),
    ...activity,
  ]);
  if (activity.length > 0) kickDispatcher(c.env, c.executionCtx);
}

export async function auditConfidentialView(c: Context<AppEnv>, viewer: Viewer, row: LibraryRow, version: number): Promise<void> {
  await auditInsert(c.var.db, c, {
    actorId: viewer.id,
    action: "library.file_viewed",
    target: { type: "document", id: row.id, label: row.title },
    details: `Opened a file of the confidential library document ${row.title}`,
    metadata: { version },
  });
}


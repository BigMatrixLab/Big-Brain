import { schema, type Db } from "@big-brain/db";
import { REQUESTABLE_DOCUMENT_TYPES, type DocumentRequest, type DocumentTypeId } from "@big-brain/types";
import { and, eq, inArray } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { conflict, forbidden, invalid, notFound } from "../../common/errors";
import { loadPersonRefs, refOrPlaceholder } from "../../common/people";
import type { Viewer } from "../../common/session";
import { typeMap } from "./helpers";
import { loadTypes } from "./service";

/*
 * Document requests: someone asks for a letter or certificate from My documents; an Admin or Superadmin issues it
 * from the Hub (issueDocument with the request, one batch) or declines it with a reason; the person can withdraw
 * it while it waits. Rows are never deleted: they are the person's history.
 */

export type RequestRow = typeof schema.documentRequests.$inferSelect;

const iso = (ms: number | null): string | null => (ms === null ? null : new Date(ms).toISOString());

export const isRequestable = (typeId: string): boolean => (REQUESTABLE_DOCUMENT_TYPES as readonly string[]).includes(typeId);

/** Active Admins and Superadmins: the people who issue documents and hear about requests (1 query). */
export async function issuerIds(db: Db): Promise<string[]> {
  const rows = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(and(eq(schema.users.status, "active"), inArray(schema.users.permissionLevel, ["admin", "superadmin"])))
    .all();
  return rows.map((r) => r.id);
}

export async function findRequest(db: Db, id: string): Promise<RequestRow | undefined> {
  return db.select().from(schema.documentRequests).where(eq(schema.documentRequests.id, id)).get();
}

/** A waiting request, or the error that says why it cannot be acted on. */
export async function pendingRequest(db: Db, id: string): Promise<RequestRow> {
  const row = await findRequest(db, id);
  if (!row) notFound("That request");
  if (row.status !== "pending") conflict(`This request was already ${row.status}. Reload to see the latest.`);
  return row;
}

/** Rows as the API answers them: names, the document type's name, and the issued reference (3 queries). */
export async function toRequests(db: Db, origin: string, rows: RequestRow[]): Promise<DocumentRequest[]> {
  if (rows.length === 0) return [];
  const types = typeMap(await loadTypes(db));
  const refs = await loadPersonRefs(db, origin, rows.flatMap((r) => [r.userId, r.decidedBy ?? ""]));
  const docIds = rows.map((r) => r.documentId).filter((id): id is string => !!id);
  const docs = docIds.length
    ? await db.select({ id: schema.documents.id, referenceNo: schema.documents.referenceNo }).from(schema.documents).where(inArray(schema.documents.id, docIds)).all()
    : [];
  const refOf = new Map(docs.map((d) => [d.id, d.referenceNo]));
  return rows.map((r) => ({
    id: r.id,
    typeId: r.documentTypeId as DocumentTypeId,
    typeName: types.get(r.documentTypeId)?.name ?? r.documentTypeId,
    person: refOrPlaceholder(refs, r.userId),
    purpose: r.purpose,
    note: r.note,
    status: r.status,
    requestedAt: new Date(r.createdAt).toISOString(),
    decidedAt: iso(r.decidedAt),
    decidedBy: r.decidedBy && r.status !== "withdrawn" ? refOrPlaceholder(refs, r.decidedBy) : null,
    declineReason: r.declineReason,
    documentId: r.documentId,
    referenceNumber: r.documentId ? (refOf.get(r.documentId) ?? null) : null,
  }));
}

/**
 * Issuing a document that answers a request: checks it matches (same person and type, still waiting, not your own),
 * and gives the statement that marks it issued, for the issue's own batch.
 */
export async function requestIssueStatement(
  db: Db,
  viewer: Viewer,
  requestId: string,
  draft: { id: string; documentTypeId: string; subjectUserId: string | null },
  now: number,
): Promise<{ row: RequestRow; statement: BatchItem<"sqlite"> }> {
  const row = await pendingRequest(db, requestId);
  if (row.userId === viewer.id) forbidden("You cannot issue a document you asked for yourself. Another Admin or Superadmin has to.");
  if (row.documentTypeId !== draft.documentTypeId || row.userId !== draft.subjectUserId) {
    invalid("This document does not match the request. Keep the document type and the person they asked for.");
  }
  const statement = db
    .update(schema.documentRequests)
    .set({ status: "issued", documentId: draft.id, decidedBy: viewer.id, decidedAt: now, updatedAt: now })
    .where(and(eq(schema.documentRequests.id, row.id), eq(schema.documentRequests.status, "pending")));
  return { row, statement };
}

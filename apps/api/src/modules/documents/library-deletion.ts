import { schema, type Db } from "@big-brain/db";
import type { LibraryDeleteResult, LibraryDeletionRequest } from "@big-brain/types";
import { and, asc, eq, isNull, ne } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Context } from "hono";
import { auditInsert } from "../../common/audit";
import { conflict, forbidden, notFound } from "../../common/errors";
import { kickDispatcher, notifyItems } from "../../common/notify";
import { loadPersonRefs, refOrPlaceholder } from "../../common/people";
import type { Viewer } from "../../common/session";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";

/*
 * Deleting an organisation file. An ordinary one is deleted by a Superadmin at once (it is hidden everywhere and its
 * stored files are kept). A confidential one is never deleted by one person: the Superadmin asks, every other Superadmin
 * is told, and the file is deleted only when a different Superadmin approves. The one who asked can withdraw the request.
 */

type Row = typeof schema.libraryDeletionRequests.$inferSelect;
type Batch = BatchItem<"sqlite">;
const iso = (ms: number) => new Date(ms).toISOString();

/** The page that shows the waiting request and its Approve and Decline buttons. */
const REQUESTS_LINK = "/documents/?deletion=";

async function toRequests(db: Db, origin: string, rows: Row[]): Promise<LibraryDeletionRequest[]> {
  const refs = await loadPersonRefs(db, origin, rows.map((r) => r.requestedBy));
  return rows.map((r) => ({
    id: r.id,
    itemId: r.itemId,
    itemTitle: r.itemTitle,
    requestedBy: refOrPlaceholder(refs, r.requestedBy),
    requestedAt: iso(r.requestedAt),
  }));
}

/** Requests still waiting, oldest first. */
export async function listPendingDeletions(db: Db, origin: string): Promise<LibraryDeletionRequest[]> {
  const rows = await db
    .select()
    .from(schema.libraryDeletionRequests)
    .where(eq(schema.libraryDeletionRequests.status, "pending"))
    .orderBy(asc(schema.libraryDeletionRequests.requestedAt))
    .all();
  return toRequests(db, origin, rows);
}

/** The waiting request for each file id, for the file's own page. */
export async function pendingDeletionsByItem(db: Db, origin: string, itemIds: readonly string[]): Promise<Map<string, LibraryDeletionRequest>> {
  if (itemIds.length === 0) return new Map();
  const wanted = new Set(itemIds);
  const rows = (await db.select().from(schema.libraryDeletionRequests).where(eq(schema.libraryDeletionRequests.status, "pending")).all()).filter((r) => wanted.has(r.itemId));
  return new Map((await toRequests(db, origin, rows)).map((r) => [r.itemId, r]));
}

async function liveItem(db: Db, id: string) {
  const item = await db.select().from(schema.libraryItems).where(and(eq(schema.libraryItems.id, id), isNull(schema.libraryItems.deletedAt))).get();
  return item ?? notFound("That file");
}

async function pendingRequest(db: Db, id: string): Promise<Row> {
  const row = await db.select().from(schema.libraryDeletionRequests).where(eq(schema.libraryDeletionRequests.id, id)).get();
  if (!row) notFound("That deletion request");
  if (row.status !== "pending") conflict(row.status === "approved" ? "That file was already deleted." : `That request was already ${row.status}.`);
  return row;
}

/** Everyone who can approve: active Superadmins other than `exceptId`. */
async function otherSuperadmins(db: Db, exceptId: string): Promise<string[]> {
  const rows = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(and(eq(schema.users.permissionLevel, "superadmin"), eq(schema.users.status, "active"), ne(schema.users.id, exceptId)))
    .all();
  return rows.map((r) => r.id);
}

function removeStatement(db: Db, itemId: string, by: string, now: number): Batch {
  return db.update(schema.libraryItems).set({ deletedAt: now, deletedBy: by, updatedAt: now }).where(eq(schema.libraryItems.id, itemId));
}

const appLink = (c: Context<AppEnv>, path: string) => `${c.env.APP_URL ?? ""}${path}`;

/**
 * Delete an organisation file as a Superadmin. An ordinary file goes at once; a confidential one only becomes a
 * request that another Superadmin must approve (and there must be another Superadmin to ask).
 */
export async function deleteLibraryItem(c: Context<AppEnv>, origin: string, viewer: Viewer, id: string): Promise<LibraryDeleteResult> {
  const db = c.var.db;
  const item = await liveItem(db, id);
  const now = Date.now();
  if (!item.confidential) {
    await db.batch([
      removeStatement(db, id, viewer.id, now),
      auditInsert(db, c, { actorId: viewer.id, action: "document.deleted", target: { type: "document", id, label: item.title }, details: "Deleted an organisation file" }),
    ] as [Batch, ...Batch[]]);
    return { status: "deleted" };
  }

  const waiting = await db
    .select({ id: schema.libraryDeletionRequests.id })
    .from(schema.libraryDeletionRequests)
    .where(and(eq(schema.libraryDeletionRequests.itemId, id), eq(schema.libraryDeletionRequests.status, "pending")))
    .get();
  if (waiting) conflict("Deleting this file is already waiting for a second Superadmin to approve it.");
  const approvers = await otherSuperadmins(db, viewer.id);
  if (approvers.length === 0) conflict("A confidential file needs a second Superadmin to approve its deletion, and there is no other active Superadmin. Make someone a Superadmin first.");

  const requestId = newId("ldr", now);
  const link = `${REQUESTS_LINK}${requestId}`;
  const title = `${viewer.name} asked to delete the confidential file "${item.title}"`;
  const notices = await notifyItems(db, c.env, {
    recipientIds: approvers,
    kind: "document_deletion_requested",
    title,
    body: "A confidential file is deleted only when a second Superadmin approves it.",
    link,
    actorId: viewer.id,
    email: {
      subject: `Approval needed: delete "${item.title}"`,
      text: `${title}.\n\nA confidential file is deleted only when a second Superadmin approves it. Nothing is deleted until you do. You can approve or decline the request in Documents.\n\nOpen it: ${appLink(c, link)}\n`,
    },
    push: true,
  });
  await db.batch([
    db.insert(schema.libraryDeletionRequests).values({ id: requestId, itemId: id, itemTitle: item.title, requestedBy: viewer.id, requestedAt: now, status: "pending" }),
    auditInsert(db, c, { actorId: viewer.id, action: "document.deletion_requested", target: { type: "document", id, label: item.title }, details: `Asked ${approvers.length === 1 ? "another Superadmin" : `${approvers.length} other Superadmins`} to approve deleting a confidential file` }),
    ...notices,
  ] as [Batch, ...Batch[]]);
  kickDispatcher(c.env, c.executionCtx);
  const [request] = await toRequests(db, origin, [{ id: requestId, itemId: id, itemTitle: item.title, requestedBy: viewer.id, requestedAt: now, status: "pending", decidedBy: null, decidedAt: null, note: null }]);
  return { status: "requested", request: request as LibraryDeletionRequest };
}

/** A different Superadmin approves: the file is deleted, and the person who asked is told. */
export async function approveDeletion(c: Context<AppEnv>, viewer: Viewer, requestId: string): Promise<void> {
  const db = c.var.db;
  const request = await pendingRequest(db, requestId);
  if (request.requestedBy === viewer.id) forbidden("You asked for this deletion, so a different Superadmin has to approve it.");
  const item = await liveItem(db, request.itemId);
  const now = Date.now();
  const asker = (await loadPersonRefs(db, "", [request.requestedBy])).get(request.requestedBy)?.name ?? "A Superadmin";
  const notices = await notifyItems(db, c.env, {
    recipientIds: [request.requestedBy],
    kind: "document_deletion_decided",
    title: `${viewer.name} approved deleting "${item.title}"`,
    body: "The file was deleted.",
    link: "/documents/",
    actorId: viewer.id,
    push: true,
  });
  await db.batch([
    db.update(schema.libraryDeletionRequests).set({ status: "approved", decidedBy: viewer.id, decidedAt: now }).where(eq(schema.libraryDeletionRequests.id, requestId)),
    removeStatement(db, item.id, request.requestedBy, now),
    auditInsert(db, c, { actorId: viewer.id, action: "document.deleted", target: { type: "document", id: item.id, label: item.title }, details: `Deleted a confidential file. ${asker} asked and ${viewer.name} approved` }),
    ...notices,
  ] as [Batch, ...Batch[]]);
  kickDispatcher(c.env, c.executionCtx);
}

/** A different Superadmin declines: the file stays, and the person who asked is told why. */
export async function declineDeletion(c: Context<AppEnv>, viewer: Viewer, requestId: string, note?: string): Promise<void> {
  const db = c.var.db;
  const request = await pendingRequest(db, requestId);
  if (request.requestedBy === viewer.id) forbidden("You asked for this deletion. Use Withdraw to take it back.");
  const now = Date.now();
  const why = note?.trim() || null;
  const notices = await notifyItems(db, c.env, {
    recipientIds: [request.requestedBy],
    kind: "document_deletion_decided",
    title: `${viewer.name} declined deleting "${request.itemTitle}"`,
    ...(why ? { body: why } : { body: "The file was kept." }),
    link: "/documents/",
    actorId: viewer.id,
    push: true,
  });
  await db.batch([
    db.update(schema.libraryDeletionRequests).set({ status: "declined", decidedBy: viewer.id, decidedAt: now, note: why }).where(eq(schema.libraryDeletionRequests.id, requestId)),
    auditInsert(db, c, { actorId: viewer.id, action: "document.deletion_declined", target: { type: "document", id: request.itemId, label: request.itemTitle }, details: why ? `Declined deleting a confidential file: ${why}` : "Declined deleting a confidential file" }),
    ...notices,
  ] as [Batch, ...Batch[]]);
  kickDispatcher(c.env, c.executionCtx);
}

/** The Superadmin who asked takes the request back. */
export async function withdrawDeletion(c: Context<AppEnv>, viewer: Viewer, requestId: string): Promise<void> {
  const db = c.var.db;
  const request = await pendingRequest(db, requestId);
  if (request.requestedBy !== viewer.id) forbidden("Only the Superadmin who asked can withdraw this request. Decline it instead.");
  await db.batch([
    db.update(schema.libraryDeletionRequests).set({ status: "withdrawn", decidedBy: viewer.id, decidedAt: Date.now() }).where(eq(schema.libraryDeletionRequests.id, requestId)),
    auditInsert(db, c, { actorId: viewer.id, action: "document.deletion_withdrawn", target: { type: "document", id: request.itemId, label: request.itemTitle }, details: "Withdrew the request to delete a confidential file" }),
  ] as [Batch, ...Batch[]]);
}

import { schema, type Db } from "@big-brain/db";
import type { ProjectFile, ProjectFileCard } from "@big-brain/types";
import { projectFileBody } from "@big-brain/validation";
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import { auditInsert } from "../../common/audit";
import { forbidden, invalid, notFound } from "../../common/errors";
import { loadPersonRefs, refOrPlaceholder } from "../../common/people";
import { isAdmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { ctx } from "./context";
import { projectActivity } from "./chat-activity";
import { folderOf, placeStatement } from "./folders";
import { activityItems } from "./history";
import { assertEditable, projectAccess, type ProjectAccess } from "./service";
import { runBatch } from "./util";

/*
 * A project's Files tab: every file of the project, uploaded there or on a card, each with the open cards it sits
 * on. One file can sit on many cards (card_attachments); cards pick from here. Bytes go through /v1/files first
 * (owner module "card"); these routes record them.
 */
export const routes = new Hono<AppEnv>();

export type ProjectFileRow = typeof schema.projectFiles.$inferSelect;

/** A confirmed upload of the viewer's own, for a project file. Trust its stored name, size and type, not the client's. */
export async function ownUpload(db: Db, viewer: Viewer, fileId: string): Promise<typeof schema.files.$inferSelect> {
  const file = await db.select().from(schema.files).where(eq(schema.files.id, fileId)).get();
  if (!file || file.ownerModule !== "card" || file.uploadedBy !== viewer.id || file.confirmedAt === null) {
    invalid("Upload the file again, then attach it.", { fileId: "That upload was not found." });
  }
  return file;
}

/** The project's live file for an upload, when the same upload was recorded already (a retried request). */
export async function fileForUpload(db: Db, projectId: string, fileId: string): Promise<ProjectFileRow | undefined> {
  return db
    .select()
    .from(schema.projectFiles)
    .where(and(eq(schema.projectFiles.projectId, projectId), eq(schema.projectFiles.fileId, fileId), isNull(schema.projectFiles.deletedAt)))
    .get();
}

/** The uploader, Admins and Superadmins may delete a project file, while the project is open. */
function canDelete(viewer: Viewer, access: ProjectAccess, row: ProjectFileRow): boolean {
  return !access.archived && (row.uploadedBy === viewer.id || isAdmin(viewer));
}

/** The open cards each project file sits on, in card number order. One query. */
async function cardsOf(db: Db, projectId: string, only?: string): Promise<Map<string, ProjectFileCard[]>> {
  const rows = await db
    .select({ projectFileId: schema.cardAttachments.projectFileId, id: schema.cards.id, ref: schema.cards.reference, title: schema.cards.title, boardId: schema.cards.boardId })
    .from(schema.cardAttachments)
    .innerJoin(schema.cards, eq(schema.cards.id, schema.cardAttachments.cardId))
    .where(
      and(
        eq(schema.cards.projectId, projectId),
        isNull(schema.cards.archivedAt),
        isNull(schema.cardAttachments.deletedAt),
        only ? eq(schema.cardAttachments.projectFileId, only) : isNotNull(schema.cardAttachments.projectFileId),
      ),
    )
    .orderBy(asc(schema.cards.number))
    .all();
  const out = new Map<string, ProjectFileCard[]>();
  for (const r of rows) {
    const key = r.projectFileId as string;
    const list = out.get(key) ?? [];
    list.push({ id: r.id, ref: r.ref, title: r.title, boardId: r.boardId });
    out.set(key, list);
  }
  return out;
}

/** Project file rows as the Files tab shows them. `only`: the cards of that one file (all files' cards otherwise). */
export async function views(db: Db, origin: string, viewer: Viewer, access: ProjectAccess, rows: ProjectFileRow[], only?: string): Promise<ProjectFile[]> {
  const [cards, refs] = await Promise.all([cardsOf(db, access.projectId, only), loadPersonRefs(db, origin, rows.map((r) => r.uploadedBy))]);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    sizeBytes: r.sizeBytes,
    mimeType: r.mimeType,
    uploadedBy: refOrPlaceholder(refs, r.uploadedBy),
    uploadedAt: new Date(r.uploadedAt).toISOString(),
    ...(r.fileId ? { fileId: r.fileId } : {}),
    cards: cards.get(r.id) ?? [],
    canDelete: canDelete(viewer, access, r),
  }));
}

/** Every file of the project, newest first, with the open cards it sits on. Members and Admins; archived projects too. */
routes.get("/v1/projects/:id/files", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  const rows = await db
    .select()
    .from(schema.projectFiles)
    .where(and(eq(schema.projectFiles.projectId, access.projectId), isNull(schema.projectFiles.deletedAt)))
    .orderBy(desc(schema.projectFiles.uploadedAt), sql`${schema.projectFiles}.rowid desc`)
    .all();
  return c.json({ items: await views(db, origin, viewer, access, rows), nextCursor: null });
});

/** Records an upload in the Files tab, on no card yet, in a folder or at the top level. Anyone who can edit the project. */
routes.post("/v1/projects/:id/files", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  assertEditable(access);
  const { fileId, folderId: folderParam } = await parseBody(c, projectFileBody);
  const folderId = folderParam ? (await folderOf(db, access.projectId, folderParam)).id : null;
  const file = await ownUpload(db, viewer, fileId);
  const again = await fileForUpload(db, access.projectId, file.id);
  if (again) {
    // A retried request: the file is recorded already; it still goes where it was meant to.
    if (folderId) await placeStatement(db, access.projectId, "file", again.id, folderId);
    return c.json((await views(db, origin, viewer, access, [again], again.id))[0]);
  }
  const now = Date.now();
  const row: ProjectFileRow = {
    id: newId("pfl", now),
    projectId: access.projectId,
    fileId: file.id,
    name: file.filename,
    sizeBytes: file.sizeBytes,
    mimeType: file.contentType,
    uploadedBy: viewer.id,
    uploadedAt: now,
    deletedAt: null,
    deletedBy: null,
  };
  await runBatch(db, [
    db.insert(schema.projectFiles).values(row),
    ...(folderId ? [placeStatement(db, access.projectId, "file", row.id, folderId)] : []),
    ...activityItems(db, { projectId: access.projectId, actorId: viewer.id, now, events: [{ kind: "file_added", summary: `uploaded ${row.name} to Files` }] }),
  ]);
  const folder = folderId ? await folderOf(db, access.projectId, folderId) : null;
  await projectActivity(c, viewer, access.projectId, `uploaded ${row.name} to Files${folder ? ` (${folder.name})` : ""}`);
  return c.json((await views(db, origin, viewer, access, [row], row.id))[0], 201);
});

/**
 * Deletes a project file (soft) and takes it off every card it sits on, audited. The uploader, Admins and
 * Superadmins. The stored bytes stay (nothing is hard-deleted).
 */
routes.delete("/v1/projects/:id/files/:fileId", async (c) => {
  const { db, viewer } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  assertEditable(access);
  const row =
    (await db
      .select()
      .from(schema.projectFiles)
      .where(and(eq(schema.projectFiles.id, c.req.param("fileId")), eq(schema.projectFiles.projectId, access.projectId), isNull(schema.projectFiles.deletedAt)))
      .get()) ?? notFound("That file");
  if (!canDelete(viewer, access, row)) forbidden("Only the person who uploaded this file, Admins and Superadmins can delete it.");
  const onCards = (await cardsOf(db, access.projectId, row.id)).get(row.id) ?? [];
  const links = await db
    .select({ id: schema.cardAttachments.id, cardId: schema.cardAttachments.cardId })
    .from(schema.cardAttachments)
    .where(and(eq(schema.cardAttachments.projectFileId, row.id), isNull(schema.cardAttachments.deletedAt)))
    .all();
  const now = Date.now();
  const refs = onCards.map((k) => k.ref);
  const items: BatchItem<"sqlite">[] = [
    db.update(schema.projectFiles).set({ deletedAt: now, deletedBy: viewer.id }).where(eq(schema.projectFiles.id, row.id)),
    placeStatement(db, access.projectId, "file", row.id, null),
    ...(links.length > 0 ? [db.update(schema.cardAttachments).set({ deletedAt: now }).where(inArray(schema.cardAttachments.id, links.map((l) => l.id)))] : []),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "project.file_deleted",
      target: { type: "project_file", id: row.id, label: row.name },
      details: `Deleted the file "${row.name}" from ${access.name}${refs.length > 0 ? `, and from ${refs.length === 1 ? "card" : "cards"} ${refs.join(", ")}` : ""}`,
      metadata: { projectId: access.projectId, cardIds: links.map((l) => l.cardId) },
    }),
    ...activityItems(db, { projectId: access.projectId, actorId: viewer.id, now, events: [{ kind: "file_deleted", summary: `deleted ${row.name} from Files` }] }),
  ];
  // Each card it sat on shows the change in its history.
  for (const cardId of [...new Set(links.map((l) => l.cardId))]) {
    items.push(...activityItems(db, { projectId: access.projectId, cardId, actorId: viewer.id, now, events: [{ kind: "attachment_removed", summary: `removed ${row.name} (deleted from Files)` }] }));
  }
  await runBatch(db, items);
  await projectActivity(c, viewer, access.projectId, `deleted ${row.name} from Files${refs.length > 0 ? ` (it came off ${refs.join(", ")})` : ""}`);
  return c.body(null, 204);
});

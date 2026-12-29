import { schema, type Db } from "@big-brain/db";
import type { AuditAction, AuditTargetType, ActivityKind, ProjectNoteVersion } from "@big-brain/types";
import { noteImageIds } from "@big-brain/shared";
import { createProjectNoteBody, restoreNoteVersionBody, updateProjectNoteBody } from "@big-brain/validation";
import { and, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import { auditInsert } from "../../common/audit";
import { conflict, forbidden, invalid, notFound } from "../../common/errors";
import type { Viewer } from "../../common/session";
import { loadPersonRefs, refOrPlaceholder } from "../../common/people";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { projectActivity } from "./chat-activity";
import { ctx } from "./context";
import { activityItems } from "./history";
import { clock } from "../finance/rules";
import { PREVIEW_SOURCE, canEditNote, canManageNote, canSeeNote, noteSummary, noteView, shouldMergeHistory, visibleNoteSql, type NoteRow } from "./notes";
import { assertEditable, projectAccess, type ProjectAccess } from "./service";
import { runBatch } from "./util";

/*
 * A project's Notes tab. Notes are raw Markdown; every content save writes a project_note_history row in the same
 * db.batch(). Nothing is hard-deleted. Reading: project members, Admins and Superadmins (archived projects too).
 */
export const routes = new Hono<AppEnv>();

const STALE = "This note changed since you opened it. Reload to see it.";
// The shared ActivityKind / AuditAction unions do not list notes yet; these values are stored as plain text.
const NOTE_ACTIVITY = "project_updated" as ActivityKind;
const NOTE_DELETED = "project.note_deleted";
const NOTE_TARGET = "project_note";

/** A live note the viewer may read. A locked note they are not on reads as missing, so its existence is not revealed. */
async function liveNote(db: Db, access: ProjectAccess, noteId: string, viewer: Viewer): Promise<NoteRow> {
  const note = await db
    .select()
    .from(schema.projectNotes)
    .where(and(eq(schema.projectNotes.id, noteId), eq(schema.projectNotes.projectId, access.projectId), isNull(schema.projectNotes.deletedAt)))
    .get();
  if (!note || !canSeeNote(viewer, note)) notFound("That note");
  return note;
}

/** The people a note is locked to must be current members of its project. The author is always in. */
async function checkVisibleTo(db: Db, access: ProjectAccess, authorId: string, chosen: string[]): Promise<string[]> {
  const ids = [...new Set(chosen.filter((id) => id !== authorId))];
  if (ids.length === 0) invalid("Choose at least one other member, or unlock the note.", { visibleTo: "Choose at least one other member." });
  const rows = await db
    .select({ id: schema.projectMembers.userId })
    .from(schema.projectMembers)
    .where(and(eq(schema.projectMembers.projectId, access.projectId), inArray(schema.projectMembers.userId, ids), isNull(schema.projectMembers.removedAt)))
    .all();
  if (rows.length !== ids.length) invalid("Some of those people are not members of this project.", { visibleTo: "Choose project members." });
  return ids;
}

const activity = (db: Db, access: ProjectAccess, actorId: string, now: number, summary: string): BatchItem<"sqlite">[] =>
  activityItems(db, { projectId: access.projectId, actorId, now, events: [{ kind: NOTE_ACTIVITY, summary }] });

function historyRow(db: Db, row: NoteRow, editedBy: string, now: number, kind: "created" | "edited" | "restored"): BatchItem<"sqlite"> {
  return db.insert(schema.projectNoteHistory).values({ id: newId("nhi", now), noteId: row.id, version: row.version, title: row.title, body: row.body, editedBy, editedAt: now, kind });
}

/**
 * Ties the pictures named in the text to the note, so its readers may see them. Only the saver's own confirmed
 * uploads count: naming someone else's file id in a note never opens that file.
 */
function imageRows(db: Db, noteId: string, body: string, viewerId: string, now: number): BatchItem<"sqlite">[] {
  const ids = noteImageIds(body);
  if (ids.length === 0) return [];
  return [
    db
      .insert(schema.projectNoteImages)
      .select(
        sql`select ${noteId}, f.id, ${viewerId}, ${now} from files f where f.owner_module = 'note' and f.uploaded_by = ${viewerId} and f.confirmed_at is not null and f.id in (select value from json_each(${JSON.stringify(ids)}))`,
      )
      .onConflictDoNothing(),
  ];
}

/**
 * A write that lost a race is a 409. A second save of the same version fails on the unique history index (the batch
 * rolls back); a merged autosave or pin/share change has no such index, so the first statement (the note UPDATE,
 * guarded by `version = expected`) must report that it changed a row.
 */
async function saveOrStale(db: Db, items: BatchItem<"sqlite">[]): Promise<void> {
  let results: unknown;
  try {
    results = await db.batch(items as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  } catch {
    conflict(STALE);
  }
  const first = (results as { meta?: { changes?: number } }[])[0];
  if (first?.meta?.changes === 0) conflict(STALE);
}

async function respond(c: Parameters<typeof ctx>[0], access: ProjectAccess, row: NoteRow, status: 200 | 201 = 200) {
  const { db, viewer, origin } = ctx(c);
  const refs = await loadPersonRefs(db, origin, [row.createdBy, row.updatedBy]);
  return c.json(noteView(viewer, access, row, refs), status);
}

/** Every live note: pinned first, then newest edit. No body, only a preview. */
routes.get("/v1/projects/:id/notes", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  const rows = await db
    .select({ note: schema.projectNotes, head: sql<string>`substr(${schema.projectNotes.body}, 1, ${PREVIEW_SOURCE})` })
    .from(schema.projectNotes)
    .where(and(eq(schema.projectNotes.projectId, access.projectId), isNull(schema.projectNotes.deletedAt), visibleNoteSql(viewer.id)))
    .orderBy(desc(schema.projectNotes.pinned), desc(schema.projectNotes.updatedAt))
    .all();
  const refs = await loadPersonRefs(db, origin, rows.flatMap((r) => [r.note.createdBy, r.note.updatedBy]));
  return c.json(rows.map((r) => noteSummary(viewer, access, r.note, r.head, refs)));
});

routes.get("/v1/projects/:id/notes/:noteId", async (c) => {
  const { db, viewer } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  return respond(c, access, await liveNote(db, access, c.req.param("noteId"), viewer));
});

/** Any project member may create a note; they become its author. */
routes.post("/v1/projects/:id/notes", async (c) => {
  const { db, viewer } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  assertEditable(access);
  const input = await parseBody(c, createProjectNoteBody);
  const now = Date.now();
  const row: NoteRow = {
    id: newId("not", now),
    projectId: access.projectId,
    title: input.title,
    body: input.body,
    pinned: input.pinned ?? false,
    editableByOthers: input.editableByOthers ?? false,
    visibleTo: input.visibleTo ? await checkVisibleTo(db, access, viewer.id, input.visibleTo) : null,
    version: 1,
    createdBy: viewer.id,
    createdAt: now,
    updatedBy: viewer.id,
    updatedAt: now,
    deletedAt: null,
    deletedBy: null,
  };
  await runBatch(db, [db.insert(schema.projectNotes).values(row), historyRow(db, row, viewer.id, now, "created"), ...imageRows(db, row.id, row.body, viewer.id, now), ...activity(db, access, viewer.id, now, `added the note "${row.title}" to Notes`)]);
  // A note only some people may see is not announced: its title would show to the whole channel.
  if (row.visibleTo === null) await projectActivity(c, viewer, access.projectId, `added the note "${row.title}" to Notes`);
  return respond(c, access, row, 201);
});

/**
 * Edits a note. Text, title and pin need canEdit; `editableByOthers` needs canManage. A different
 * `expectedVersion` is a 409. Only a change to the title or text bumps the version and writes a history row.
 */
routes.patch("/v1/projects/:id/notes/:noteId", async (c) => {
  const { db, viewer } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  assertEditable(access);
  const note = await liveNote(db, access, c.req.param("noteId"), viewer);
  const input = await parseBody(c, updateProjectNoteBody);
  if (input.editableByOthers !== undefined && !canManageNote(viewer, access, note)) forbidden("Only the author, Admins and Superadmins can change who may edit this note.");
  if ((input.title !== undefined || input.body !== undefined || input.pinned !== undefined) && !canEditNote(viewer, access, note)) {
    forbidden("This note is view only. Ask its author to allow editing.");
  }
  if (input.visibleTo !== undefined && note.createdBy !== viewer.id) forbidden("Only the author can choose who sees this note.");
  if (input.expectedVersion !== note.version) conflict(STALE);
  const visibleTo = input.visibleTo === undefined ? note.visibleTo : input.visibleTo === null ? null : await checkVisibleTo(db, access, viewer.id, input.visibleTo);
  const lockChange = JSON.stringify(visibleTo) !== JSON.stringify(note.visibleTo);

  const now = clock.now();
  const isAuthor = note.createdBy === viewer.id;
  const content = (input.title !== undefined && input.title !== note.title) || (input.body !== undefined && input.body !== note.body);
  const pinChange = input.pinned !== undefined && input.pinned !== note.pinned;
  const shareChange = input.editableByOthers !== undefined && input.editableByOthers !== note.editableByOthers;
  if (!content && !pinChange && !shareChange && !lockChange) return respond(c, access, note);

  const next: NoteRow = {
    ...note,
    title: input.title ?? note.title,
    body: input.body ?? note.body,
    pinned: input.pinned ?? note.pinned,
    editableByOthers: input.editableByOthers ?? note.editableByOthers,
    visibleTo,
    ...(content ? { version: note.version + 1, updatedBy: viewer.id, updatedAt: now } : {}),
  };
  const items: BatchItem<"sqlite">[] = [
    db
      .update(schema.projectNotes)
      .set({ title: next.title, body: next.body, pinned: next.pinned, editableByOthers: next.editableByOthers, visibleTo: next.visibleTo, version: next.version, updatedBy: next.updatedBy, updatedAt: next.updatedAt })
      .where(and(eq(schema.projectNotes.id, note.id), eq(schema.projectNotes.version, note.version))),
  ];
  if (content) {
    // An autosave folds into the same person's newest history row when it is under 10 minutes old (kind stays).
    const newest = input.autosave
      ? await db.select().from(schema.projectNoteHistory).where(eq(schema.projectNoteHistory.noteId, note.id)).orderBy(desc(schema.projectNoteHistory.version)).limit(1).get()
      : undefined;
    if (newest && shouldMergeHistory(newest, viewer.id, now)) {
      items.push(
        db
          .update(schema.projectNoteHistory)
          .set({ title: next.title, body: next.body, editedAt: now, version: next.version })
          .where(and(eq(schema.projectNoteHistory.id, newest.id), eq(schema.projectNoteHistory.version, newest.version))),
      );
    } else {
      items.push(historyRow(db, next, viewer.id, now, "edited"), ...activity(db, access, viewer.id, now, `edited the note "${next.title}"`));
    }
  }
  if (next.body !== note.body) items.push(...imageRows(db, note.id, next.body, viewer.id, now));
  if (pinChange) items.push(...activity(db, access, viewer.id, now, `${next.pinned ? "pinned" : "unpinned"} the note "${next.title}"`));
  if (shareChange) {
    items.push(...activity(db, access, viewer.id, now, `${next.editableByOthers ? "allowed others to edit" : "made view only"} the note "${next.title}"`));
  }
  if (lockChange) items.push(...activity(db, access, viewer.id, now, `${visibleTo ? "locked" : "unlocked"} the note "${next.title}"`));
  if ((pinChange || shareChange) && !isAuthor) {
    items.push(
      auditInsert(db, c, {
        actorId: viewer.id,
        action: "project.note_changed",
        target: { type: NOTE_TARGET, id: note.id, label: note.title },
        details: `Changed the pin or editing setting of a note they did not write, in ${access.name}`,
        metadata: { projectId: access.projectId, pinned: next.pinned, editableByOthers: next.editableByOthers },
      }),
    );
  }
  await saveOrStale(db, items);
  return respond(c, access, next);
});

/** Soft delete. The author, Admins and Superadmins; audited when someone else deletes it. */
routes.delete("/v1/projects/:id/notes/:noteId", async (c) => {
  const { db, viewer } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  assertEditable(access);
  const note = await liveNote(db, access, c.req.param("noteId"), viewer);
  if (!canManageNote(viewer, access, note)) forbidden("Only the author, Admins and Superadmins can delete this note.");
  const now = Date.now();
  const items: BatchItem<"sqlite">[] = [
    db.update(schema.projectNotes).set({ deletedAt: now, deletedBy: viewer.id }).where(eq(schema.projectNotes.id, note.id)),
    ...activity(db, access, viewer.id, now, `deleted the note "${note.title}"`),
  ];
  if (note.createdBy !== viewer.id) {
    items.push(
      auditInsert(db, c, {
        actorId: viewer.id,
        action: NOTE_DELETED,
        target: { type: NOTE_TARGET, id: note.id, label: note.title },
        details: `Deleted the note "${note.title}" written by someone else, in ${access.name}`,
        metadata: { projectId: access.projectId, authorId: note.createdBy },
      }),
    );
  }
  await runBatch(db, items);
  return c.body(null, 204);
});

/** Undo for a delete. Same people as delete. */
routes.post("/v1/projects/:id/notes/:noteId/restore", async (c) => {
  const { db, viewer } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  assertEditable(access);
  const note =
    (await db
      .select()
      .from(schema.projectNotes)
      .where(and(eq(schema.projectNotes.id, c.req.param("noteId")), eq(schema.projectNotes.projectId, access.projectId), isNotNull(schema.projectNotes.deletedAt)))
      .get()) ?? notFound("That note");
  if (!canSeeNote(viewer, note)) notFound("That note");
  if (!canManageNote(viewer, access, note)) forbidden("Only the author, Admins and Superadmins can restore this note.");
  const now = Date.now();
  await runBatch(db, [
    db.update(schema.projectNotes).set({ deletedAt: null, deletedBy: null }).where(eq(schema.projectNotes.id, note.id)),
    ...activity(db, access, viewer.id, now, `restored the note "${note.title}"`),
  ]);
  return respond(c, access, { ...note, deletedAt: null, deletedBy: null });
});

/** Every saved version, newest first. Anyone who can read the note. */
routes.get("/v1/projects/:id/notes/:noteId/history", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  const note = await liveNote(db, access, c.req.param("noteId"), viewer);
  const rows = await db.select().from(schema.projectNoteHistory).where(eq(schema.projectNoteHistory.noteId, note.id)).orderBy(desc(schema.projectNoteHistory.version)).limit(200).all();
  const refs = await loadPersonRefs(db, origin, rows.map((r) => r.editedBy));
  const out: ProjectNoteVersion[] = rows.map((r) => ({
    version: r.version,
    title: r.title,
    body: r.body,
    editedBy: refOrPlaceholder(refs, r.editedBy),
    editedAt: new Date(r.editedAt).toISOString(),
    kind: r.kind as ProjectNoteVersion["kind"],
  }));
  return c.json(out);
});

/** Writes an old version's title and text as a new version of kind "restored". Needs canEdit. */
routes.post("/v1/projects/:id/notes/:noteId/restore-version", async (c) => {
  const { db, viewer } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  assertEditable(access);
  const note = await liveNote(db, access, c.req.param("noteId"), viewer);
  if (!canEditNote(viewer, access, note)) forbidden("This note is view only. Ask its author to allow editing.");
  const input = await parseBody(c, restoreNoteVersionBody);
  if (input.expectedVersion !== note.version) conflict(STALE);
  const old =
    (await db
      .select()
      .from(schema.projectNoteHistory)
      .where(and(eq(schema.projectNoteHistory.noteId, note.id), eq(schema.projectNoteHistory.version, input.version)))
      .get()) ?? notFound("That version");
  const now = Date.now();
  const next: NoteRow = { ...note, title: old.title, body: old.body, version: note.version + 1, updatedBy: viewer.id, updatedAt: now };
  await saveOrStale(db, [
    db
      .update(schema.projectNotes)
      .set({ title: next.title, body: next.body, version: next.version, updatedBy: viewer.id, updatedAt: now })
      .where(and(eq(schema.projectNotes.id, note.id), eq(schema.projectNotes.version, note.version))),
    historyRow(db, next, viewer.id, now, "restored"),
    ...activity(db, access, viewer.id, now, `restored an older version of the note "${next.title}"`),
  ]);
  return respond(c, access, next);
});

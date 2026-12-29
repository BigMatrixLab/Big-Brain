import { schema } from "@big-brain/db";
import { sql } from "drizzle-orm";
import type { PersonRef, ProjectNote, ProjectNoteSummary } from "@big-brain/types";
import { refOrPlaceholder } from "../../common/people";
import { isAdmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";
import type { ProjectAccess } from "./service";

/*
 * Project notes (the Notes tab): row shapes, who may do what, and the list preview. The server never parses
 * Markdown beyond the preview strip below (free plan: 10 ms CPU).
 */

export type NoteRow = typeof schema.projectNotes.$inferSelect;

/** Autosaves by the same person within this long of their last history row update that row instead of adding one. */
export const NOTE_MERGE_WINDOW_MS = 10 * 60 * 1000;

/** True when an autosave should fold into the newest history row: same editor, and that row is under 10 minutes old. */
export function shouldMergeHistory(newest: { editedBy: string; editedAt: number } | undefined, editorId: string, now: number): boolean {
  return !!newest && newest.editedBy === editorId && now - newest.editedAt < NOTE_MERGE_WINDOW_MS;
}

export const PREVIEW_LENGTH = 160;
/** How much of the body the list query reads: enough to fill a preview after the marks are stripped. */
export const PREVIEW_SOURCE = 800;

/** Whether the viewer may read the note. A locked note is for its author and the people they chose, nobody else. */
export function canSeeNote(viewer: Pick<Viewer, "id">, note: Pick<NoteRow, "createdBy" | "visibleTo">): boolean {
  return !note.visibleTo || note.createdBy === viewer.id || note.visibleTo.includes(viewer.id);
}

/** SQL form of canSeeNote, for the list. */
export function visibleNoteSql(viewerId: string) {
  return sql`(${schema.projectNotes.visibleTo} IS NULL OR ${schema.projectNotes.createdBy} = ${viewerId} OR EXISTS (SELECT 1 FROM json_each(${schema.projectNotes.visibleTo}) WHERE json_each.value = ${viewerId}))`;
}

/** The author, Admins and Superadmins may delete a note and change who can edit it, while the project is open. */
export function canManageNote(viewer: Viewer, access: ProjectAccess, note: Pick<NoteRow, "createdBy">): boolean {
  return !access.archived && (note.createdBy === viewer.id || isAdmin(viewer));
}

/** Managers always may edit the text; other members only when the author allowed it. */
export function canEditNote(viewer: Viewer, access: ProjectAccess, note: Pick<NoteRow, "createdBy" | "editableByOthers">): boolean {
  return canManageNote(viewer, access, note) || (!access.archived && note.editableByOthers);
}

/** The first 160 characters of the text with Markdown marks removed and whitespace collapsed. */
export function notePreview(markdown: string): string {
  const text = markdown
    .replace(/^\s*(```|~~~).*$/gm, " ")
    .replace(/!\[[^\]]*\]\(bb-file:[^)]*\)/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>\n]+>/g, " ")
    .replace(/^\s{0,3}(#{1,6}|>+|[-*+]\s+\[[ xX]\]|[-*+]|\d+[.)])\s+/gm, "")
    .replace(/^\s*([-*_]\s*){3,}$/gm, " ")
    .replace(/[*_~`|]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > PREVIEW_LENGTH ? text.slice(0, PREVIEW_LENGTH).trimEnd() : text;
}

type Refs = Map<string, PersonRef>;

/** A note as listed. `body` may be a head of the text: only the preview is used. */
export function noteSummary(viewer: Viewer, access: ProjectAccess, row: NoteRow, body: string, refs: Refs): ProjectNoteSummary {
  return {
    id: row.id,
    title: row.title,
    preview: notePreview(body),
    pinned: row.pinned,
    author: refOrPlaceholder(refs, row.createdBy),
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
    updatedBy: refOrPlaceholder(refs, row.updatedBy),
    editableByOthers: row.editableByOthers,
    locked: row.visibleTo !== null,
    visibleTo: row.visibleTo && row.createdBy === viewer.id ? row.visibleTo : [],
    canEdit: canEditNote(viewer, access, row),
    canManage: canManageNote(viewer, access, row),
  };
}

export function noteView(viewer: Viewer, access: ProjectAccess, row: NoteRow, refs: Refs): ProjectNote {
  return { ...noteSummary(viewer, access, row, row.body, refs), body: row.body, version: row.version };
}

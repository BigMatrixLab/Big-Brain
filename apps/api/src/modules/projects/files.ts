import { schema } from "@big-brain/db";
import { and, eq, isNull } from "drizzle-orm";
import { registerFileAccess } from "../../common/files";
import { isAdmin } from "../../common/permissions";
import { canSeeNote } from "./notes";

/**
 * Project files (the Files tab, and card attachments, which are project files on cards): members of the project
 * and Admins may read them while the file is not deleted. The uploader always can.
 */
registerFileAccess("card", async (c, viewer, file) => {
  if (isAdmin(viewer)) return true;
  const row = await c.var.db
    .select({ projectId: schema.projectFiles.projectId })
    .from(schema.projectFiles)
    .innerJoin(
      schema.projectMembers,
      and(eq(schema.projectMembers.projectId, schema.projectFiles.projectId), eq(schema.projectMembers.userId, viewer.id), isNull(schema.projectMembers.removedAt)),
    )
    .where(and(eq(schema.projectFiles.fileId, file.id), isNull(schema.projectFiles.deletedAt)))
    .get();
  return Boolean(row);
});

/**
 * Pictures in notes follow the note: members of its project and Admins, and for a locked note only its author and the
 * people it is shared with, Admins included in the refusal. A picture no saved note holds is its uploader's alone.
 */
registerFileAccess("note", async (c, viewer, file) => {
  const { projectNoteImages: images, projectNotes: notes, projectMembers: members } = schema;
  const rows = await c.var.db
    .select({ createdBy: notes.createdBy, visibleTo: notes.visibleTo, memberId: members.userId })
    .from(images)
    .innerJoin(notes, and(eq(notes.id, images.noteId), isNull(notes.deletedAt)))
    .leftJoin(members, and(eq(members.projectId, notes.projectId), eq(members.userId, viewer.id), isNull(members.removedAt)))
    .where(eq(images.fileId, file.id))
    .all();
  return rows.some((note) => (note.memberId !== null || isAdmin(viewer)) && canSeeNote(viewer, note));
});

import { schema } from "@big-brain/db";
import { and, eq, isNull } from "drizzle-orm";
import { registerFileAccess } from "../../common/files";
import { isAdmin } from "../../common/permissions";

// Who may read the files this module owns. Registered when the module loads.

/**
 * A Superadmin's signature image. Every signed-in person may read it: it prints on documents that other people
 * (the person a letter is issued to, Admins) open, so a narrower check would break those documents.
 */
registerFileAccess("signature", async () => true);

/** A person's own uploads: the person, Admins and Superadmins. */
registerFileAccess("person_file", async (c, viewer, file) => {
  if (isAdmin(viewer)) return true;
  const row = await c.var.db
    .select({ userId: schema.personFiles.userId })
    .from(schema.personFiles)
    .where(and(eq(schema.personFiles.fileId, file.id), isNull(schema.personFiles.deletedAt)))
    .get();
  return row?.userId === viewer.id;
});

/** A document's rendered file: the person it was issued to (once issued), Admins and Superadmins. */
registerFileAccess("document", async (c, viewer, file) => {
  if (isAdmin(viewer)) return true;
  const row = await c.var.db
    .select({ subject: schema.documents.subjectUserId, status: schema.documents.status })
    .from(schema.documents)
    .where(and(eq(schema.documents.fileId, file.id), isNull(schema.documents.deletedAt)))
    .get();
  return !!row && row.subject === viewer.id && row.status !== "draft";
});

/** An organisation file's stored files: Superadmins, and Admins unless it is confidential. */
registerFileAccess("library_file", async (c, viewer, file) => {
  if (viewer.level === "superadmin") return true;
  const row = await c.var.db
    .select({ confidential: schema.libraryItems.confidential, projectId: schema.libraryItems.projectId, archivedAt: schema.libraryItems.archivedAt })
    .from(schema.libraryFiles)
    .innerJoin(schema.libraryItems, eq(schema.libraryItems.id, schema.libraryFiles.itemId))
    .where(eq(schema.libraryFiles.fileId, file.id))
    .get();
  if (!row || row.confidential) return false;
  if (isAdmin(viewer)) return true;
  // Members: files linked to a project they belong to.
  if (!row.projectId || row.archivedAt) return false;
  const member = await c.var.db
    .select({ id: schema.projectMembers.userId })
    .from(schema.projectMembers)
    .where(and(eq(schema.projectMembers.projectId, row.projectId), eq(schema.projectMembers.userId, viewer.id), isNull(schema.projectMembers.removedAt)))
    .get();
  return !!member;
});

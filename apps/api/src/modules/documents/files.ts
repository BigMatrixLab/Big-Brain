import { schema } from "@big-brain/db";
import { and, eq, isNull } from "drizzle-orm";
import { registerFileAccess } from "../../common/files";
import { isAdmin } from "../../common/permissions";

// Who may read the files this module owns. Registered when the module loads.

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

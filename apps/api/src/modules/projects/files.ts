import { schema } from "@big-brain/db";
import { and, eq, isNull } from "drizzle-orm";
import { registerFileAccess } from "../../common/files";
import { isAdmin } from "../../common/permissions";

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

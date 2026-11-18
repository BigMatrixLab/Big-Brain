import { schema } from "@big-brain/db";
import { and, eq, isNull } from "drizzle-orm";
import { registerFileAccess } from "../../common/files";
import { isAdmin } from "../../common/permissions";

/** Card attachments: project members and Admins may read them (the uploader always can). */
registerFileAccess("card", async (c, viewer, file) => {
  if (isAdmin(viewer)) return true;
  const row = await c.var.db
    .select({ projectId: schema.cards.projectId })
    .from(schema.cardAttachments)
    .innerJoin(schema.cards, eq(schema.cards.id, schema.cardAttachments.cardId))
    .innerJoin(
      schema.projectMembers,
      and(eq(schema.projectMembers.projectId, schema.cards.projectId), eq(schema.projectMembers.userId, viewer.id), isNull(schema.projectMembers.removedAt)),
    )
    .where(and(eq(schema.cardAttachments.fileId, file.id), isNull(schema.cardAttachments.deletedAt)))
    .get();
  return Boolean(row);
});

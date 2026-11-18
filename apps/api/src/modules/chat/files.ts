import { schema } from "@big-brain/db";
import { eq } from "drizzle-orm";
import { registerFileAccess } from "../../common/files";
import { canRead, findConversation, findMember } from "./access";

/** A chat file is readable by whoever may read the conversation it was sent in (the uploader always may). */
registerFileAccess("chat", async (c, viewer, file) => {
  const db = c.var.db;
  const link = await db.select().from(schema.chatAttachments).where(eq(schema.chatAttachments.fileId, file.id)).get();
  if (!link) return false;
  const conv = await findConversation(db, link.conversationId);
  if (!conv) return false;
  return canRead(conv, await findMember(db, conv.id, viewer.id), viewer);
});

import { schema, type Db } from "@big-brain/db";
import { eq } from "drizzle-orm";
import { newId } from "../../lib/ids";
import type { ConversationRow } from "./access";

/** The sorted member ids joined with commas: the same people always reach the same DM. */
export function dmKeyOf(memberIds: readonly string[]): string {
  return [...new Set(memberIds)].sort().join(",");
}

/** Opens the DM between these people (the creator included), creating it when it does not exist yet. */
export async function openDm(db: Db, creatorId: string, otherIds: readonly string[], now = Date.now()): Promise<ConversationRow> {
  const memberIds = [...new Set([creatorId, ...otherIds])].sort();
  const key = dmKeyOf(memberIds);
  const find = () => db.select().from(schema.conversations).where(eq(schema.conversations.dmKey, key)).get();
  const existing = await find();
  if (existing) return existing;
  const id = newId("dm", now);
  const row: typeof schema.conversations.$inferInsert = {
    id,
    kind: "dm",
    name: "",
    topic: null,
    projectId: null,
    entityId: null,
    postLevel: "member",
    dmKey: key,
    lastMessageAt: null,
    createdBy: creatorId,
    createdAt: now,
  };
  try {
    await db.batch([
      db.insert(schema.conversations).values(row),
      db.insert(schema.conversationMembers).values(
        memberIds.map((userId) => ({
          conversationId: id,
          userId,
          lastReadAt: now,
          unreadCount: 0,
          mentioned: false,
          muted: false,
          clearClutter: false,
          joinedAt: now,
        })),
      ),
    ]);
  } catch (e) {
    // Two people opened the same DM at once: the other request won.
    const winner = await find();
    if (winner) return winner;
    throw e;
  }
  return { ...row, archivedAt: null, archivedBy: null } as ConversationRow;
}

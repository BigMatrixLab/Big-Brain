import { schema, type Db } from "@big-brain/db";
import type { ChatReadPosition } from "@big-brain/types";
import { and, eq, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { ConversationRow } from "./access";
import type { WriteMeta } from "./do-types";

/*
 * Unread state lives in D1 on conversation_members (decision 0006): a counter
 * and a "mentioned" flag per person, so the sidebar needs no Durable Object calls.
 */

const m = schema.conversationMembers;

export type Statements = [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]];

/** Where everyone else has read to, as this person may see it: current members who have opened the conversation. */
export async function readPositions(db: Db, conversationId: string, viewerId: string, memberIds: ReadonlySet<string>): Promise<ChatReadPosition[]> {
  const rows = await db
    .select({ personId: m.userId, at: m.seenAt })
    .from(m)
    .where(and(eq(m.conversationId, conversationId), ne(m.userId, viewerId), isNull(m.leftAt), isNotNull(m.seenAt)))
    .all();
  return rows.flatMap((r) => (r.at !== null && memberIds.has(r.personId) ? [{ personId: r.personId, at: new Date(r.at).toISOString() }] : []));
}

/** Makes sure a person has a row. Company channels create it on first use; project channels never do (Admins reading without joining). */
export function upsertReadRow(db: Db, conv: Pick<ConversationRow, "id" | "kind">, userId: string, readAt: number, lastReadMessageId: string | null = null): BatchItem<"sqlite"> {
  // No message in the channel itself (a thread reply, an empty channel): nothing the others would see as read.
  const seen = lastReadMessageId === null ? {} : { seenAt: readAt };
  if (conv.kind !== "company") {
    return db
      .update(m)
      .set({ lastReadAt: readAt, lastReadMessageId, unreadCount: 0, mentioned: false, ...seen })
      .where(and(eq(m.conversationId, conv.id), eq(m.userId, userId), isNull(m.leftAt)));
  }
  return db
    .insert(m)
    .values({ conversationId: conv.id, userId, lastReadAt: readAt, lastReadMessageId, unreadCount: 0, mentioned: false, muted: false, clearClutter: false, joinedAt: readAt, ...seen })
    .onConflictDoUpdate({ target: [m.conversationId, m.userId], set: { lastReadAt: readAt, lastReadMessageId, unreadCount: 0, mentioned: false, leftAt: null, ...seen } });
}

/** Statements for a new message: last_message_at, everyone else's unread count and mention flag, the author's read position. */
export function newMessageStatements(db: Db, conv: ConversationRow, authorId: string, meta: WriteMeta, messageId: string): Statements {
  const items: BatchItem<"sqlite">[] = [];
  if (meta.inChannel) {
    // A secret message does not move the channel's last-message time or anyone else's unread count outside its audience.
    if (!meta.audienceIds) items.push(db.update(schema.conversations).set({ lastMessageAt: meta.createdAt }).where(eq(schema.conversations.id, conv.id)));
    const everyoneElse = and(eq(m.conversationId, conv.id), ne(m.userId, authorId), isNull(m.leftAt));
    const others = meta.audienceIds ? and(everyoneElse, inArray(m.userId, meta.audienceIds.slice(0, 100))) : everyoneElse;
    items.push(db.update(m).set({ unreadCount: sql`${m.unreadCount} + 1` }).where(others));
    if (meta.mentionsEveryone) items.push(db.update(m).set({ mentioned: true }).where(others));
    else if (meta.mentionIds.length > 0) items.push(db.update(m).set({ mentioned: true }).where(and(others, inArray(m.userId, meta.mentionIds.slice(0, 50)))));
  }
  items.push(upsertReadRow(db, conv, authorId, meta.createdAt, meta.inChannel ? messageId : null));
  return items as Statements;
}

/** A delete or undo of a message that others may not have read yet: -1 or +1 on their unread count. */
export function unreadAdjustment(db: Db, conv: Pick<ConversationRow, "id">, authorId: string, createdAt: number, delta: 1 | -1, audienceIds: string[] | null = null): BatchItem<"sqlite"> {
  const who = audienceIds ? inArray(m.userId, audienceIds.slice(0, 100)) : undefined;
  return db
    .update(m)
    .set({ unreadCount: sql`max(${m.unreadCount} + ${delta}, 0)` })
    .where(and(eq(m.conversationId, conv.id), ne(m.userId, authorId), isNull(m.leftAt), or(isNull(m.lastReadAt), lt(m.lastReadAt, createdAt)), who));
}

/** Puts a person's read position just before a message, so the channel shows unread from there. What others see (`seenAt`) stays: they did read it. */
export function setUnreadFrom(db: Db, conv: Pick<ConversationRow, "id" | "kind">, userId: string, at: { createdAt: number; previousId: string | null; count: number }): BatchItem<"sqlite"> {
  const set = { lastReadAt: at.createdAt - 1, lastReadMessageId: at.previousId, unreadCount: at.count, mentioned: false };
  if (conv.kind !== "company") return db.update(m).set(set).where(and(eq(m.conversationId, conv.id), eq(m.userId, userId), isNull(m.leftAt)));
  return db
    .insert(m)
    .values({ conversationId: conv.id, userId, ...set, muted: false, clearClutter: false, joinedAt: at.createdAt - 1 })
    .onConflictDoUpdate({ target: [m.conversationId, m.userId], set: { ...set, leftAt: null } });
}

import { schema, type Db } from "@big-brain/db";
import { and, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { ConversationRow } from "./access";
import type { WriteMeta } from "./do-types";

/*
 * Unread state lives in D1 on conversation_members (decision 0006): a counter
 * and a "mentioned" flag per person, so the sidebar needs no Durable Object calls.
 */

const m = schema.conversationMembers;

export type Statements = [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]];

/** Makes sure a person has a row. Company channels create it on first use; project channels never do (Admins reading without joining). */
export function upsertReadRow(db: Db, conv: Pick<ConversationRow, "id" | "kind">, userId: string, readAt: number, lastReadMessageId: string | null = null): BatchItem<"sqlite"> {
  if (conv.kind !== "company") {
    return db
      .update(m)
      .set({ lastReadAt: readAt, lastReadMessageId, unreadCount: 0, mentioned: false })
      .where(and(eq(m.conversationId, conv.id), eq(m.userId, userId), isNull(m.leftAt)));
  }
  return db
    .insert(m)
    .values({ conversationId: conv.id, userId, lastReadAt: readAt, lastReadMessageId, unreadCount: 0, mentioned: false, muted: false, clearClutter: false, joinedAt: readAt })
    .onConflictDoUpdate({ target: [m.conversationId, m.userId], set: { lastReadAt: readAt, lastReadMessageId, unreadCount: 0, mentioned: false, leftAt: null } });
}

/** Statements for a new message: last_message_at, everyone else's unread count and mention flag, the author's read position. */
export function newMessageStatements(db: Db, conv: ConversationRow, authorId: string, meta: WriteMeta, messageId: string): Statements {
  const items: BatchItem<"sqlite">[] = [];
  if (meta.inChannel) {
    items.push(db.update(schema.conversations).set({ lastMessageAt: meta.createdAt }).where(eq(schema.conversations.id, conv.id)));
    const others = and(eq(m.conversationId, conv.id), ne(m.userId, authorId), isNull(m.leftAt));
    items.push(db.update(m).set({ unreadCount: sql`${m.unreadCount} + 1` }).where(others));
    if (meta.mentionsEveryone) items.push(db.update(m).set({ mentioned: true }).where(others));
    else if (meta.mentionIds.length > 0) items.push(db.update(m).set({ mentioned: true }).where(and(others, inArray(m.userId, meta.mentionIds.slice(0, 50)))));
  }
  items.push(upsertReadRow(db, conv, authorId, meta.createdAt, meta.inChannel ? messageId : null));
  return items as Statements;
}

/** A delete or undo of a message that others may not have read yet: -1 or +1 on their unread count. */
export function unreadAdjustment(db: Db, conv: Pick<ConversationRow, "id">, authorId: string, createdAt: number, delta: 1 | -1): BatchItem<"sqlite"> {
  return db
    .update(m)
    .set({ unreadCount: sql`max(${m.unreadCount} + ${delta}, 0)` })
    .where(and(eq(m.conversationId, conv.id), ne(m.userId, authorId), isNull(m.leftAt), or(isNull(m.lastReadAt), lt(m.lastReadAt, createdAt))));
}

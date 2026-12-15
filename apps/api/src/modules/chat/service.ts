import { schema, type Db } from "@big-brain/db";
import { and, count, eq, inArray, isNull, ne } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Context } from "hono";
import type { AppEnv } from "../../env";
import { HttpError } from "../../common/errors";
import { chunk, projectConversationId } from "./ids";
import { openDm } from "./dm";
import { postMessage } from "./post";

/*
 * Exported services of the chat module, used by projects and meetings.
 * Owned and implemented by the chat module; signatures are a contract.
 */

export { projectConversationId };
export { mentionsOfReference, postToProjectChannel, readableConversation } from "./cross-module";
export { postProjectActivity, type ProjectActivity } from "./project-activity";

/** "Ledger Mobile" -> "ledger-mobile": the channel name of a project. */
export function channelNameOf(projectName: string): string {
  return projectName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "project";
}

type MemberInsert = typeof schema.conversationMembers.$inferInsert;

function memberRow(conversationId: string, userId: string, now: number): MemberInsert {
  return { conversationId, userId, lastReadAt: now, unreadCount: 0, mentioned: false, muted: false, clearClutter: false, joinedAt: now };
}

/**
 * D1 rows that create a project's channel and add its members. The projects
 * module puts these in the same db.batch() as the new project.
 */
export function projectConversationItems(
  db: Db,
  input: { projectId: string; name: string; entityId: string | null; memberIds: string[]; createdBy: string; now: number },
): BatchItem<"sqlite">[] {
  const id = projectConversationId(input.projectId);
  const items: BatchItem<"sqlite">[] = [
    db.insert(schema.conversations).values({
      id,
      kind: "project",
      projectId: input.projectId,
      entityId: input.entityId,
      name: channelNameOf(input.name),
      topic: null,
      postLevel: "member",
      dmKey: null,
      lastMessageAt: null,
      createdBy: input.createdBy,
      createdAt: input.now,
    }),
  ];
  // 10 columns a row, 100 bound parameters a query.
  for (const part of chunk([...new Set(input.memberIds)], 9)) {
    items.push(db.insert(schema.conversationMembers).values(part.map((userId) => memberRow(id, userId, input.now))));
  }
  return items;
}

/** D1 rows that bring a project channel's members in line with the project (adds new, marks removed as left). */
export async function projectConversationMemberItems(
  db: Db,
  input: { projectId: string; memberIds: string[]; now: number },
): Promise<BatchItem<"sqlite">[]> {
  const id = projectConversationId(input.projectId);
  const m = schema.conversationMembers;
  const exists = await db.select({ id: schema.conversations.id }).from(schema.conversations).where(eq(schema.conversations.id, id)).get();
  if (!exists) return [];
  const rows = await db.select({ userId: m.userId, leftAt: m.leftAt }).from(m).where(eq(m.conversationId, id)).all();
  const wanted = new Set(input.memberIds);
  const active = new Set(rows.filter((r) => r.leftAt === null).map((r) => r.userId));
  const toAdd = [...wanted].filter((u) => !active.has(u));
  const toRemove = [...active].filter((u) => !wanted.has(u));
  const items: BatchItem<"sqlite">[] = [];
  for (const part of chunk(toAdd, 9)) {
    items.push(
      db
        .insert(m)
        .values(part.map((userId) => memberRow(id, userId, input.now)))
        .onConflictDoUpdate({ target: [m.conversationId, m.userId], set: { leftAt: null, joinedAt: input.now, lastReadAt: input.now, unreadCount: 0, mentioned: false } }),
    );
  }
  for (const part of chunk(toRemove)) {
    items.push(db.update(m).set({ leftAt: input.now }).where(and(eq(m.conversationId, id), inArray(m.userId, part), isNull(m.leftAt))));
  }
  return items;
}

/** Archives or restores a project's channel along with the project. */
export function projectConversationArchiveItem(db: Db, input: { projectId: string; archived: boolean; by: string; now: number }): BatchItem<"sqlite"> {
  return db
    .update(schema.conversations)
    .set(input.archived ? { archivedAt: input.now, archivedBy: input.by } : { archivedAt: null, archivedBy: null })
    .where(eq(schema.conversations.id, projectConversationId(input.projectId)));
}

/** A free request may use 50 D1 queries; each recipient takes about four. */
const MAX_DIRECT_RECIPIENTS = 10;

/**
 * Sends a direct message from one person to others (one DM per recipient,
 * created if needed), for example a meeting organizer's invite note.
 */
export async function sendDirectMessages(c: Context<AppEnv>, input: { fromId: string; toIds: string[]; text: string }): Promise<void> {
  const db = c.var.db;
  const recipients = [...new Set(input.toIds)].filter((id) => id !== input.fromId);
  if (recipients.length === 0) return;
  if (recipients.length > MAX_DIRECT_RECIPIENTS) {
    throw new HttpError("invalid_input", `Send a direct message to up to ${MAX_DIRECT_RECIPIENTS} people at a time.`, 400);
  }
  const from = await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(eq(schema.users.id, input.fromId)).get();
  if (!from) return;
  for (const toId of recipients) {
    const conv = await openDm(db, from.id, [toId]);
    await postMessage(c, conv, from, { text: input.text }, [
      { userId: from.id, muted: false, notifyLevel: "all" },
      { userId: toId, muted: false, notifyLevel: "mentions" },
    ]);
  }
}

/** Channels (project, company and private; not DMs) a person is a member of and has not left (1 query). */
export async function channelCountOf(db: Db, userId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(schema.conversationMembers)
    .innerJoin(schema.conversations, eq(schema.conversations.id, schema.conversationMembers.conversationId))
    .where(and(eq(schema.conversationMembers.userId, userId), isNull(schema.conversationMembers.leftAt), ne(schema.conversations.kind, "dm"), isNull(schema.conversations.archivedAt)));
  return row?.n ?? 0;
}

/** One statement that takes a person out of every channel. Messages stay as history; DMs are kept. */
export function leaveChannelsItem(db: Db, userId: string, now: number): BatchItem<"sqlite"> {
  const m = schema.conversationMembers;
  return db
    .update(m)
    .set({ leftAt: now })
    .where(and(eq(m.userId, userId), isNull(m.leftAt), inArray(m.conversationId, db.select({ id: schema.conversations.id }).from(schema.conversations).where(ne(schema.conversations.kind, "dm")))));
}

export { searchChannels } from "./search";

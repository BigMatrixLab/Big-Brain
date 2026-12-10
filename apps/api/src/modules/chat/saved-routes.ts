import { schema } from "@big-brain/db";
import type { ChatMessageRecord, ChatSavedMessage, Page } from "@big-brain/types";
import { and, desc, eq, inArray, isNull, lt, or } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { requireViewer } from "../../common/session";
import { requireMessageAccess } from "./access";
import { callConversation } from "./do-client";

/*
 * Saved messages (a star in the message menu). Each person keeps their own list in D1 with a short excerpt, so the
 * list loads from one query and never opens a conversation. A deleted message keeps its row with an empty excerpt.
 */
export const savedRoutes = new Hono<AppEnv>();

const PAGE = 30;
const EXCERPT = 200;
const s = schema.savedMessages;

export function excerptOf(record: Pick<ChatMessageRecord, "text" | "attachments" | "media">): string {
  const text = record.text.replace(/\s+/g, " ").trim();
  if (text) return text.length > EXCERPT ? `${text.slice(0, EXCERPT - 1)}…` : text;
  return record.attachments.length > 0 || record.media ? "Attachment" : "Message";
}

savedRoutes.put("/v1/messages/:id/saved", async (c) => {
  const viewer = requireViewer(c);
  const messageId = c.req.param("id");
  const { conv } = await requireMessageAccess(c, viewer, messageId);
  const record = await callConversation<ChatMessageRecord>(c, conv.id, viewer.id, { op: "get", messageId });
  if (record.deletedAt || record.kind === "system") return c.json({ error: { code: "invalid_input", message: "That message cannot be saved." } }, 400);
  const now = Date.now();
  const values = { excerpt: excerptOf(record), authorName: record.author?.name ?? "Someone", savedAt: now, deletedAt: null };
  await c.var.db
    .insert(s)
    .values({ userId: viewer.id, conversationId: conv.id, messageId, ...values })
    .onConflictDoUpdate({ target: [s.userId, s.messageId], set: values });
  return c.body(null, 204);
});

savedRoutes.delete("/v1/messages/:id/saved", async (c) => {
  const viewer = requireViewer(c);
  const messageId = c.req.param("id");
  await requireMessageAccess(c, viewer, messageId);
  await c.var.db.update(s).set({ deletedAt: Date.now() }).where(and(eq(s.userId, viewer.id), eq(s.messageId, messageId)));
  return c.body(null, 204);
});

/** The ids of everything saved, so message menus can say "Remove from saved". Newest 500. */
savedRoutes.get("/v1/chat/saved/ids", async (c) => {
  const viewer = requireViewer(c);
  const rows = await c.var.db.select({ id: s.messageId }).from(s).where(and(eq(s.userId, viewer.id), isNull(s.deletedAt))).orderBy(desc(s.savedAt)).limit(500).all();
  return c.json(rows.map((r) => r.id));
});

/** The Saved list, newest first. Only conversations the person can still read: channels for everyone, others while a member. */
savedRoutes.get("/v1/chat/saved", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const before = Number(c.req.query("before"));
  const rows = await db
    .select({
      messageId: s.messageId,
      channelId: s.conversationId,
      kind: schema.conversations.kind,
      name: schema.conversations.name,
      authorName: s.authorName,
      excerpt: s.excerpt,
      savedAt: s.savedAt,
      memberLeft: schema.conversationMembers.leftAt,
      memberUser: schema.conversationMembers.userId,
    })
    .from(s)
    .innerJoin(schema.conversations, and(eq(schema.conversations.id, s.conversationId), isNull(schema.conversations.deletedAt)))
    .leftJoin(schema.conversationMembers, and(eq(schema.conversationMembers.conversationId, s.conversationId), eq(schema.conversationMembers.userId, viewer.id)))
    .where(and(eq(s.userId, viewer.id), isNull(s.deletedAt), Number.isFinite(before) && before > 0 ? lt(s.savedAt, before) : undefined, or(eq(schema.conversations.kind, "company"), and(isNull(schema.conversationMembers.leftAt), inArray(schema.conversations.kind, ["project", "private", "dm"])))))
    .orderBy(desc(s.savedAt))
    .limit(PAGE + 1)
    .all();
  const visible = rows.filter((r) => r.kind === "company" || r.memberUser !== null);
  const more = visible.length > PAGE;
  const items: ChatSavedMessage[] = visible.slice(0, PAGE).map((r) => ({
    messageId: r.messageId,
    channelId: r.channelId,
    channelName: r.kind === "dm" ? "Direct message" : r.name,
    authorName: r.authorName,
    excerpt: r.excerpt,
    savedAt: new Date(r.savedAt).toISOString(),
  }));
  const last = visible[PAGE - 1];
  return c.json({ items, nextCursor: more && last ? String(last.savedAt) : null } satisfies Page<ChatSavedMessage>);
});

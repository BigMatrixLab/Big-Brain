import { schema } from "@big-brain/db";
import type { ChatMessageRecord, ChatReminder } from "@big-brain/types";
import { chatReminderInput } from "@big-brain/validation";
import { and, asc, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { invalid, notFound } from "../../common/errors";
import { requireViewer } from "../../common/session";
import { parseBody } from "../../common/validate";
import { newId } from "../../lib/ids";
import { requireMessageAccess } from "./access";
import { callConversation } from "./do-client";

/*
 * Remind me. A reminder is a row in D1 (nothing in the conversation), so only its owner ever sees it. The 5 minute
 * job `chat-reminders` sends it as a notification that opens the message.
 */
export const reminderRoutes = new Hono<AppEnv>();

const MIN_AHEAD_MS = 60_000;
const MAX_AHEAD_MS = 366 * 86_400_000;
const MAX_OPEN = 100;
const r = schema.chatReminders;

export function reminderExcerpt(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > 140 ? `${t.slice(0, 139)}…` : t;
}

reminderRoutes.post("/v1/chat/reminders", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const input = await parseBody(c, chatReminderInput);
  const now = Date.now();
  const at = Date.parse(input.remindAt);
  if (at < now + MIN_AHEAD_MS) invalid("Choose a time at least a minute from now.", { remindAt: "Choose a later time." });
  if (at > now + MAX_AHEAD_MS) invalid("Choose a time within a year.", { remindAt: "Choose a nearer time." });
  const open = await db.select({ id: r.id }).from(r).where(and(eq(r.userId, viewer.id), isNull(r.sentAt), isNull(r.canceledAt))).limit(MAX_OPEN + 1).all();
  if (open.length >= MAX_OPEN) invalid(`You have ${MAX_OPEN} reminders waiting. Cancel one first.`);

  let conversationId: string | null = null;
  let excerpt = "";
  if (input.messageId) {
    const { conv } = await requireMessageAccess(c, viewer, input.messageId);
    const record = await callConversation<ChatMessageRecord>(c, conv.id, viewer.id, { op: "get", messageId: input.messageId });
    if (record.deletedAt || record.kind === "system") invalid("That message cannot be set as a reminder.");
    conversationId = conv.id;
    excerpt = reminderExcerpt(record.text) || "Attachment";
  }
  const row = { id: newId("rem", now), userId: viewer.id, conversationId, messageId: input.messageId ?? null, note: input.note ?? "", excerpt, remindAt: at, createdAt: now };
  await db.insert(r).values(row);
  return c.json(toReminder(row), 201);
});

reminderRoutes.get("/v1/chat/reminders", async (c) => {
  const viewer = requireViewer(c);
  const rows = await c.var.db.select().from(r).where(and(eq(r.userId, viewer.id), isNull(r.sentAt), isNull(r.canceledAt))).orderBy(asc(r.remindAt)).limit(MAX_OPEN).all();
  return c.json(rows.map(toReminder));
});

reminderRoutes.delete("/v1/chat/reminders/:id", async (c) => {
  const viewer = requireViewer(c);
  const id = c.req.param("id");
  const row = await c.var.db.select({ id: r.id }).from(r).where(and(eq(r.id, id), eq(r.userId, viewer.id), isNull(r.sentAt), isNull(r.canceledAt))).get();
  if (!row) notFound("That reminder");
  await c.var.db.update(r).set({ canceledAt: Date.now() }).where(eq(r.id, id));
  return c.body(null, 204);
});

function toReminder(row: { id: string; conversationId: string | null; messageId: string | null; note: string; excerpt: string; remindAt: number }): ChatReminder {
  return { id: row.id, channelId: row.conversationId, messageId: row.messageId, note: row.note, excerpt: row.excerpt, remindAt: new Date(row.remindAt).toISOString() };
}

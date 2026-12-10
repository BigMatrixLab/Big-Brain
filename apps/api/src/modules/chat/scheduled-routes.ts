import { schema } from "@big-brain/db";
import { SCHEDULED_MAX_OPEN, type ChatScheduledMessage } from "@big-brain/types";
import { scheduleMessageInput } from "@big-brain/validation";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { forbidden, invalid, notFound } from "../../common/errors";
import { requireViewer } from "../../common/session";
import { parseBody } from "../../common/validate";
import { newId } from "../../lib/ids";
import { requireAccess } from "./access";

/*
 * Scheduled send. The text waits in D1 (not in the conversation), so only its author ever sees it. The 5 minute
 * job `scheduled-messages` posts it through the normal posting path, checking access again at that moment.
 */
export const scheduledRoutes = new Hono<AppEnv>();

const MIN_AHEAD_MS = 60_000;
const MAX_AHEAD_MS = 366 * 86_400_000;
const s = schema.scheduledMessages;

scheduledRoutes.post("/v1/conversations/:id/scheduled", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const { conv, postRestriction } = await requireAccess(c, viewer, c.req.param("id"));
  if (postRestriction) forbidden(postRestriction);
  const input = await parseBody(c, scheduleMessageInput);
  const now = Date.now();
  const at = Date.parse(input.sendAt);
  if (at < now + MIN_AHEAD_MS) invalid("Choose a time at least a minute from now.", { sendAt: "Choose a later time." });
  if (at > now + MAX_AHEAD_MS) invalid("Choose a time within a year.", { sendAt: "Choose a nearer time." });
  const open = await db.select({ id: s.id }).from(s).where(and(eq(s.userId, viewer.id), isNull(s.sentAt), isNull(s.canceledAt), isNull(s.failedAt))).limit(SCHEDULED_MAX_OPEN + 1).all();
  if (open.length >= SCHEDULED_MAX_OPEN) invalid(`You have ${SCHEDULED_MAX_OPEN} scheduled messages waiting. Cancel one first.`);
  const row = { id: newId("sch", now), userId: viewer.id, conversationId: conv.id, text: input.text, sendAt: at, createdAt: now };
  await db.insert(s).values(row);
  return c.json(toScheduled(row, conv.name), 201);
});

scheduledRoutes.get("/v1/chat/scheduled", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const rows = await db.select().from(s).where(and(eq(s.userId, viewer.id), isNull(s.sentAt), isNull(s.canceledAt), isNull(s.failedAt))).orderBy(asc(s.sendAt)).limit(SCHEDULED_MAX_OPEN).all();
  const ids = [...new Set(rows.map((r) => r.conversationId))];
  const convs = ids.length ? await db.select({ id: schema.conversations.id, name: schema.conversations.name, kind: schema.conversations.kind }).from(schema.conversations).where(inArray(schema.conversations.id, ids)).all() : [];
  const nameOf = new Map(convs.map((x) => [x.id, x.kind === "dm" ? "Direct message" : x.name]));
  return c.json(rows.map((r) => toScheduled(r, nameOf.get(r.conversationId) ?? "a conversation")));
});

scheduledRoutes.delete("/v1/chat/scheduled/:id", async (c) => {
  const viewer = requireViewer(c);
  const id = c.req.param("id");
  const row = await c.var.db.select({ id: s.id }).from(s).where(and(eq(s.id, id), eq(s.userId, viewer.id), isNull(s.sentAt), isNull(s.canceledAt), isNull(s.failedAt))).get();
  if (!row) notFound("That scheduled message");
  await c.var.db.update(s).set({ canceledAt: Date.now() }).where(eq(s.id, id));
  return c.body(null, 204);
});

function toScheduled(row: { id: string; conversationId: string; text: string; sendAt: number }, channelName: string): ChatScheduledMessage {
  return { id: row.id, channelId: row.conversationId, channelName: channelName, text: row.text, sendAt: new Date(row.sendAt).toISOString() };
}

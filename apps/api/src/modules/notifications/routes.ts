import { schema } from "@big-brain/db";
import type { Notification, NotificationKind, Page } from "@big-brain/types";
import { and, count, desc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../env";
import { invalid } from "../../common/errors";
import { apiOrigin, loadPersonRefs } from "../../common/people";
import { requireViewer } from "../../common/session";
import { parseBody, parseQuery } from "../../common/validate";

// The notification centre (docs/07-api, "Notifications"). Preferences and push live in the people module.

const FILTER_KINDS: Record<"mentions" | "approvals" | "logbook", NotificationKind[]> = {
  mentions: ["mention"],
  approvals: ["expense_submitted", "expense_approved", "expense_rejected", "expense_paid", "leave_requested", "leave_decided", "leave_cancelled"],
  logbook: ["logbook_missing"],
};

const listQuery = z.object({
  filter: z.enum(["unread", "mentions", "approvals", "logbook"]).optional(),
  cursor: z.string().regex(/^\d+$/, "That page is no longer available. Load the list again.").optional(),
  limit: z.coerce.number().int().min(1, "Ask for between 1 and 100 notifications.").max(100, "Ask for between 1 and 100 notifications.").optional(),
});

const idsBody = z.union([z.object({ ids: z.array(z.string().max(100)).max(500) }), z.object({ all: z.literal(true) })]);

export const routes = new Hono<AppEnv>();

routes.get("/v1/me/notifications", async (c) => {
  const viewer = requireViewer(c, { allowMissingTwoFactor: true });
  const q = parseQuery(c, listQuery);
  const limit = q.limit ?? 20;
  const offset = q.cursor ? Number(q.cursor) : 0;
  const db = c.var.db;
  const t = schema.notifications;
  const where: SQL[] = [eq(t.userId, viewer.id)];
  if (q.filter === "unread") where.push(isNull(t.readAt));
  else if (q.filter) where.push(inArray(t.kind, FILTER_KINDS[q.filter]));
  const cond = and(...where);
  const [rows, total] = await Promise.all([
    db.select().from(t).where(cond).orderBy(desc(t.createdAt), desc(t.id)).limit(limit).offset(offset).all(),
    db.select({ n: count() }).from(t).where(cond).get(),
  ]);
  const refs = await loadPersonRefs(db, apiOrigin(c), rows.map((r) => r.payload.actorId ?? "").filter(Boolean));
  const items: Notification[] = rows.map((r) => {
    const item: Notification = {
      id: r.id,
      kind: r.kind as NotificationKind,
      title: r.payload.title,
      link: r.payload.link,
      createdAt: new Date(r.createdAt).toISOString(),
      readAt: r.readAt ? new Date(r.readAt).toISOString() : null,
    };
    if (r.payload.body) item.body = r.payload.body;
    const actor = r.payload.actorId ? refs.get(r.payload.actorId) : undefined;
    if (actor) item.actor = actor;
    return item;
  });
  const next = offset + items.length;
  const totalCount = total?.n ?? 0;
  const page: Page<Notification> = { items, nextCursor: next < totalCount ? String(next) : null, total: totalCount };
  return c.json(page);
});

routes.get("/v1/me/notifications/unread-count", async (c) => {
  const viewer = requireViewer(c, { allowMissingTwoFactor: true });
  const t = schema.notifications;
  const row = await c.var.db.select({ n: count() }).from(t).where(and(eq(t.userId, viewer.id), isNull(t.readAt))).get();
  return c.json({ count: row?.n ?? 0 });
});

routes.post("/v1/me/notifications/read", async (c) => {
  const viewer = requireViewer(c, { allowMissingTwoFactor: true });
  const body = await parseBody(c, idsBody);
  const t = schema.notifications;
  const base = and(eq(t.userId, viewer.id), isNull(t.readAt));
  if ("all" in body) {
    await c.var.db.update(t).set({ readAt: Date.now() }).where(base);
  } else if (body.ids.length) {
    await c.var.db.update(t).set({ readAt: Date.now() }).where(and(base, inArray(t.id, body.ids)));
  }
  return c.body(null, 204);
});

routes.post("/v1/me/notifications/unread", async (c) => {
  const viewer = requireViewer(c, { allowMissingTwoFactor: true });
  const body = await parseBody(c, idsBody);
  if ("all" in body) invalid("Choose which notifications to mark unread.");
  const t = schema.notifications;
  if (body.ids.length) await c.var.db.update(t).set({ readAt: null }).where(and(eq(t.userId, viewer.id), inArray(t.id, body.ids)));
  return c.body(null, 204);
});

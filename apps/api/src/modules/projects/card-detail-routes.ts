import { schema } from "@big-brain/db";
import { attachmentBody, checklistItemBody, checklistItemUpdateBody, commentBody } from "@big-brain/validation";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import { forbidden, invalid, notFound } from "../../common/errors";
import { activityItems as recordActivity } from "../../common/activity";
import { kickDispatcher, notifyItems } from "../../common/notify";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { cardLink, cardOr404, editableCard } from "./card-routes";
import { ctx } from "./context";
import { activityItems } from "./history";
import { projectAccess } from "./service";
import { mentionsIn, place, POSITION_STEP, runBatch } from "./util";
import { cardDetail, loadMembers } from "./views";

export const routes = new Hono<AppEnv>();

async function detail(c: Parameters<typeof editableCard>[0], cardId: string) {
  const { db, viewer, origin } = ctx(c);
  const card = await cardOr404(db, cardId);
  const access = await projectAccess(db, viewer, card.projectId);
  return cardDetail(db, origin, viewer, card, access);
}

// ---------- Checklist ----------

routes.post("/v1/cards/:idOrRef/checklists", async (c) => {
  const { x, card } = await editableCard(c, c.req.param("idOrRef"));
  const { text } = await parseBody(c, checklistItemBody);
  const last = await x.db
    .select({ p: sql<number | null>`max(${schema.checklistItems.position})` })
    .from(schema.checklistItems)
    .where(eq(schema.checklistItems.cardId, card.id))
    .get();
  const now = Date.now();
  await runBatch(x.db, [
    x.db.insert(schema.checklistItems).values({ id: newId("chk", now), cardId: card.id, text, position: (last?.p ?? 0) + POSITION_STEP, createdAt: now }),
    ...activityItems(x.db, { projectId: card.projectId, cardId: card.id, actorId: x.viewer.id, now, events: [{ kind: "checklist", summary: `added ${text} to the checklist` }] }),
  ]);
  return c.json(await detail(c, card.id), 201);
});

routes.patch("/v1/checklist-items/:id", async (c) => {
  const found = await ctx(c).db
    .select({ item: schema.checklistItems })
    .from(schema.checklistItems)
    .where(and(eq(schema.checklistItems.id, c.req.param("id")), isNull(schema.checklistItems.deletedAt)))
    .get();
  if (!found) notFound("That checklist item");
  const { x, card } = await editableCard(c, found.item.cardId);
  const item = found.item;
  const body = await parseBody(c, checklistItemUpdateBody);
  const now = Date.now();
  const set: Partial<typeof schema.checklistItems.$inferInsert> = {};
  const events: { kind: "checklist"; summary: string }[] = [];
  if (body.text !== undefined && body.text !== item.text) {
    set.text = body.text;
    events.push({ kind: "checklist", summary: `renamed the checklist item ${item.text} to ${body.text}` });
  }
  if (body.done !== undefined && body.done !== (item.doneAt !== null)) {
    Object.assign(set, body.done ? { doneAt: now, doneBy: x.viewer.id } : { doneAt: null, doneBy: null });
    events.push({ kind: "checklist", summary: body.done ? `completed ${item.text}` : `marked ${item.text} as not done` });
  }
  const items: BatchItem<"sqlite">[] = [];
  if (body.position !== undefined) {
    const others = (
      await x.db
        .select({ position: schema.checklistItems.position })
        .from(schema.checklistItems)
        .where(and(eq(schema.checklistItems.cardId, card.id), isNull(schema.checklistItems.deletedAt), sql`${schema.checklistItems.id} != ${item.id}`))
        .orderBy(asc(schema.checklistItems.position), asc(schema.checklistItems.id))
        .all()
    ).map((r) => r.position);
    const at = place(others, body.position);
    if (at.renumber) {
      const k = schema.checklistItems;
      items.push(
        x.db
          .update(k)
          .set({
            position: sql`(select (count(*) + 1) * ${POSITION_STEP} from checklist_items o
              where o.card_id = ${k.cardId} and o.deleted_at is null and o.id != ${item.id}
              and (o.position < ${k.position} or (o.position = ${k.position} and o.id < ${k.id})))`,
          })
          .where(and(eq(k.cardId, card.id), isNull(k.deletedAt), sql`${k.id} != ${item.id}`)),
      );
    }
    set.position = at.position;
  }
  if (Object.keys(set).length > 0) items.push(x.db.update(schema.checklistItems).set(set).where(eq(schema.checklistItems.id, item.id)));
  if (events.length > 0) items.push(...activityItems(x.db, { projectId: card.projectId, cardId: card.id, actorId: x.viewer.id, now, events }));
  else if (body.position !== undefined) items.push(x.db.update(schema.cards).set({ updatedAt: now }).where(eq(schema.cards.id, card.id)));
  await runBatch(x.db, items);
  return c.json(await detail(c, card.id));
});

routes.delete("/v1/checklist-items/:id", async (c) => {
  const found = await ctx(c).db
    .select({ item: schema.checklistItems })
    .from(schema.checklistItems)
    .where(and(eq(schema.checklistItems.id, c.req.param("id")), isNull(schema.checklistItems.deletedAt)))
    .get();
  if (!found) notFound("That checklist item");
  const { x, card } = await editableCard(c, found.item.cardId);
  const now = Date.now();
  await runBatch(x.db, [
    x.db.update(schema.checklistItems).set({ deletedAt: now, deletedBy: x.viewer.id }).where(eq(schema.checklistItems.id, found.item.id)),
    ...activityItems(x.db, { projectId: card.projectId, cardId: card.id, actorId: x.viewer.id, now, events: [{ kind: "checklist", summary: `removed ${found.item.text} from the checklist` }] }),
  ]);
  return c.json(await detail(c, card.id));
});

// ---------- Attachments ----------

routes.post("/v1/cards/:idOrRef/attachments", async (c) => {
  const { x, card, access } = await editableCard(c, c.req.param("idOrRef"));
  const body = await parseBody(c, attachmentBody);
  let { name, sizeBytes, mimeType } = body;
  if (body.fileId) {
    // Bytes went through /v1/files: trust the stored record, not the client's numbers.
    const file = await x.db.select().from(schema.files).where(eq(schema.files.id, body.fileId)).get();
    if (!file || file.ownerModule !== "card" || file.uploadedBy !== x.viewer.id) invalid("Upload the file again, then attach it.", { fileId: "That upload was not found." });
    ({ filename: name, sizeBytes, contentType: mimeType } = file);
  }
  const now = Date.now();
  const attached = await recordActivity(x.db, c.env, {
    event: "projects.card_file_attached",
    actorId: x.viewer.id,
    text: `attached ${name} to ${card.title}`,
    place: access.name,
    link: cardLink(card.projectId, card.reference),
    at: now,
  });
  await runBatch(x.db, [
    x.db.insert(schema.cardAttachments).values({ id: newId("att", now), cardId: card.id, fileId: body.fileId ?? null, name, sizeBytes: Math.round(sizeBytes), mimeType, uploadedBy: x.viewer.id, uploadedAt: now }),
    ...activityItems(x.db, { projectId: card.projectId, cardId: card.id, actorId: x.viewer.id, now, events: [{ kind: "attachment_added", summary: `attached ${name}` }] }),
    ...attached,
  ]);
  kickDispatcher(c.env, c.executionCtx);
  return c.json(await detail(c, card.id), 201);
});

// ---------- Comments ----------

routes.post("/v1/cards/:idOrRef/comments", async (c) => {
  const { x, card, access } = await editableCard(c, c.req.param("idOrRef"));
  const { text } = await parseBody(c, commentBody);
  const now = Date.now();
  const { byProject } = await loadMembers(x.db, x.origin, [card.projectId]);
  const members = (byProject.get(card.projectId) ?? []).map((m) => ({ id: m.person.id, name: m.person.name }));
  const mentioned = mentionsIn(text, members).map((m) => m.id);
  const watchers = (await x.db.select({ userId: schema.cardWatchers.userId }).from(schema.cardWatchers).where(eq(schema.cardWatchers.cardId, card.id)).all()).map((w) => w.userId);
  const link = cardLink(card.projectId, card.reference);
  const items: BatchItem<"sqlite">[] = [
    x.db.insert(schema.cardComments).values({ id: newId("cmt", now), cardId: card.id, authorId: x.viewer.id, body: text, createdAt: now }),
    x.db.insert(schema.cardWatchers).values({ cardId: card.id, userId: x.viewer.id }).onConflictDoNothing(),
    ...activityItems(x.db, { projectId: card.projectId, cardId: card.id, actorId: x.viewer.id, now, events: [{ kind: "comment_added", summary: "commented on this card" }] }),
    ...(await recordActivity(x.db, c.env, { event: "projects.card_comment", actorId: x.viewer.id, text: `commented on ${card.title}`, place: access.name, link, at: now })),
    ...(await notifyItems(x.db, c.env, {
      recipientIds: mentioned,
      kind: "mention",
      event: "cards",
      title: `${x.viewer.name} mentioned you in a comment on ${card.reference} ${card.title}`,
      body: text.slice(0, 140),
      link,
      actorId: x.viewer.id,
      push: true,
    })),
    ...(await notifyItems(x.db, c.env, {
      recipientIds: watchers.filter((id) => !mentioned.includes(id)),
      kind: "comment",
      title: `${x.viewer.name} commented on ${card.reference} ${card.title}`,
      body: text.slice(0, 140),
      link,
      actorId: x.viewer.id,
      push: true,
    })),
  ];
  await runBatch(x.db, items);
  kickDispatcher(c.env, c.executionCtx);
  return c.json(await detail(c, card.id), 201);
});

routes.patch("/v1/cards/:idOrRef/comments/:commentId", async (c) => {
  const { x, card } = await editableCard(c, c.req.param("idOrRef"));
  const comment =
    (await x.db
      .select()
      .from(schema.cardComments)
      .where(and(eq(schema.cardComments.id, c.req.param("commentId")), eq(schema.cardComments.cardId, card.id), isNull(schema.cardComments.deletedAt)))
      .get()) ?? notFound("That comment");
  if (comment.authorId !== x.viewer.id) forbidden("You can edit only your own comments.");
  const { text } = await parseBody(c, commentBody);
  if (text !== comment.body) {
    const now = Date.now();
    await runBatch(x.db, [
      x.db.update(schema.cardComments).set({ body: text, editedAt: now }).where(eq(schema.cardComments.id, comment.id)),
      ...activityItems(x.db, { projectId: card.projectId, cardId: card.id, actorId: x.viewer.id, now, events: [{ kind: "comment_added", summary: "edited a comment" }] }),
    ]);
  }
  return c.json(await detail(c, card.id));
});

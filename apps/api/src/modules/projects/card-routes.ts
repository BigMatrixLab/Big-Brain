import { schema, type Db } from "@big-brain/db";
import { cardCreateBody, cardMoveBody, cardUpdateBody } from "@big-brain/validation";
import { and, asc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import type { Context } from "hono";
import { conflict, invalid, notFound } from "../../common/errors";
import { notifyItems, kickDispatcher } from "../../common/notify";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newCardItems, touchProject } from "./card-create";
import { checkedSource } from "./card-source";
import { cardActivity, cardEditActivity } from "./chat-activity";
import { ctx, type Ctx } from "./context";
import { activityItems, type ActivityDraft } from "./history";
import { laneFinished } from "./finished";
import { boundToCard, closeRequests } from "./relief";
import { assertEditable, projectAccess, projectMemberIds, type ProjectAccess } from "./service";
import { dateWords, place, POSITION_STEP, runBatch } from "./util";
import { boardLabels, cardDetail, cardSummary } from "./views";

export const routes = new Hono<AppEnv>();

export type CardRow = typeof schema.cards.$inferSelect;

/** A card by id or reference ("SCR-42"). */
export async function cardOr404(db: Db, idOrRef: string): Promise<CardRow> {
  const key = idOrRef.trim();
  const card = await db
    .select()
    .from(schema.cards)
    .where(or(eq(schema.cards.id, key), sql`lower(${schema.cards.reference}) = ${key.toLowerCase()}`))
    .get();
  return card ?? notFound("That card");
}

/** The card, and the viewer's access to its project, which must be editable. */
export async function editableCard(c: Context<AppEnv>, idOrRef: string): Promise<{ x: Ctx; card: CardRow; access: ProjectAccess }> {
  const x = ctx(c);
  const card = await cardOr404(x.db, idOrRef);
  const access = await projectAccess(x.db, x.viewer, card.projectId);
  assertEditable(access);
  return { x, card, access };
}

export function cardLink(projectId: string, reference: string): string {
  return `/projects/board/?id=${projectId}&card=${reference}`;
}

/** Statement that spreads a list's open cards (except `exceptId`) into dense 1024 steps, keeping their order. */
function renumberCards(db: Db, listId: string, exceptId: string) {
  const k = schema.cards;
  return db
    .update(k)
    .set({
      position: sql`(select (count(*) + 1) * ${POSITION_STEP} from cards o
        where o.list_id = ${k.listId} and o.archived_at is null and o.id != ${exceptId}
        and (o.position < ${k.position} or (o.position = ${k.position} and o.id < ${k.id})))`,
    })
    .where(and(eq(k.listId, listId), isNull(k.archivedAt), ne(k.id, exceptId)));
}

routes.get("/v1/cards/:idOrRef", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const card = await cardOr404(db, c.req.param("idOrRef"));
  const access = await projectAccess(db, viewer, card.projectId);
  return c.json(await cardDetail(db, origin, viewer, card, access));
});

routes.post("/v1/lists/:id/cards", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const list = (await db.select().from(schema.lists).where(and(eq(schema.lists.id, c.req.param("id")), isNull(schema.lists.archivedAt))).get()) ?? notFound("That lane");
  const board = (await db.select().from(schema.boards).where(eq(schema.boards.id, list.boardId)).get()) ?? notFound("That board");
  const access = await projectAccess(db, viewer, board.projectId);
  assertEditable(access);
  const body = await parseBody(c, cardCreateBody);
  if (body.boardId && body.boardId !== board.id) invalid("That lane is on another board.");
  const source = body.source ? await checkedSource(db, viewer, board.projectId, body.source) : null;
  const now = Date.now();
  // The reference comes from the project's counter inside the batch, so two creates never share a number.
  const made = newCardItems(db, {
    projectId: board.projectId,
    target: { boardId: board.id, listId: list.id, listName: list.name },
    actorId: viewer.id,
    now,
    title: body.title,
    ...(body.description !== undefined ? { description: body.description } : {}),
    ...(source ? { source } : {}),
  });
  const id = made.id;
  const items: BatchItem<"sqlite">[] = [...made.items, touchProject(db, board.projectId, now)];
  await runBatch(db, items);
  const summary = await cardSummary(db, origin, viewer, id);
  await cardActivity(c, viewer, { projectId: board.projectId, reference: summary.ref }, "created", ` in ${list.name}`);
  return c.json(summary, 201);
});

routes.patch("/v1/cards/:idOrRef", async (c) => {
  const { x, card, access } = await editableCard(c, c.req.param("idOrRef"));
  const { db, viewer, origin } = x;
  if (card.archivedAt) conflict("This card is archived. Restore it to make changes.");
  const body = await parseBody(c, cardUpdateBody);
  const set: Partial<typeof schema.cards.$inferInsert> = {};
  const events: ActivityDraft[] = [];
  const items: BatchItem<"sqlite">[] = [];

  if (body.title !== undefined && body.title !== card.title) {
    set.title = body.title;
    events.push({ kind: "card_updated", summary: `renamed this card to ${body.title}` });
  }
  if (body.description !== undefined && body.description !== card.description) {
    set.description = body.description;
    events.push({ kind: "card_updated", summary: body.description.trim() ? "updated the description" : "cleared the description" });
  }
  const startOn = body.startOn === "" ? null : body.startOn;
  const dueOn = body.dueOn === "" ? null : body.dueOn;
  for (const [field, value] of [["startOn", startOn], ["dueOn", dueOn]] as const) {
    if (value && Number.isNaN(Date.parse(value))) invalid("Enter a date like 20 Nov 2026.", { [field]: "Enter a date like 20 Nov 2026." });
  }
  const nextStart = startOn === undefined ? card.startOn : startOn;
  const nextDue = dueOn === undefined ? card.dueOn : dueOn;
  if (nextStart && nextDue && nextStart > nextDue) {
    const field = startOn !== undefined ? "startOn" : "dueOn";
    invalid("Set the start date on or before the due date.", { [field]: "Set the start date on or before the due date." });
  }
  if (startOn !== undefined && startOn !== card.startOn) {
    set.startOn = startOn;
    events.push({ kind: "card_dates", summary: startOn ? `set the start date to ${dateWords(startOn)}` : "removed the start date" });
  }
  if (dueOn !== undefined && dueOn !== card.dueOn) {
    set.dueOn = dueOn;
    events.push({ kind: "card_dates", summary: dueOn ? `set the due date to ${dateWords(dueOn)}` : "removed the due date" });
  }

  if (body.priority !== undefined && body.priority !== card.priority) {
    set.priority = body.priority;
    events.push({ kind: "card_updated", summary: `set the priority to ${body.priority === "high" ? "High" : body.priority === "low" ? "Low" : "Medium"}` });
  }

  let addedAssignees: string[] = [];
  if (body.assigneeIds !== undefined) {
    const next = [...new Set(body.assigneeIds)];
    const members = new Set(await projectMemberIds(db, card.projectId));
    if (next.some((id) => !members.has(id))) invalid("Assign only people who are members of this project.", { assigneeIds: "Assign only people who are members of this project." });
    const rows = await db.select({ userId: schema.cardAssignees.userId, assignedBy: schema.cardAssignees.assignedBy }).from(schema.cardAssignees).where(eq(schema.cardAssignees.cardId, card.id)).all();
    const current = rows.map((r) => r.userId);
    addedAssignees = next.filter((id) => !current.includes(id));
    const removed = current.filter((id) => !next.includes(id));
    const mine = rows.find((r) => r.userId === viewer.id);
    if (mine && removed.includes(viewer.id) && boundToCard(mine.assignedBy, viewer.id, access)) {
      const lane = await db.select({ finished: laneFinished }).from(schema.lists).where(eq(schema.lists.id, card.listId)).get();
      if (!lane?.finished) conflict("Someone else assigned you, so you cannot take yourself off this card. Ask for relief on the card instead.");
    }
    const names = await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(inArray(schema.users.id, [...addedAssignees, ...removed, ""])).all();
    const nameOf = (id: string) => names.find((n) => n.id === id)?.name ?? id;
    if (removed.length) {
      items.push(db.delete(schema.cardAssignees).where(and(eq(schema.cardAssignees.cardId, card.id), inArray(schema.cardAssignees.userId, removed))));
      items.push(closeRequests(db, { cardId: card.id, userIds: removed, status: "relieved", by: viewer.id, now: Date.now() }));
    }
    if (addedAssignees.length) {
      items.push(db.insert(schema.cardAssignees).values(addedAssignees.map((userId) => ({ cardId: card.id, userId, assignedBy: viewer.id }))));
      // Assignees watch the card so they hear about changes.
      items.push(db.insert(schema.cardWatchers).values(addedAssignees.map((userId) => ({ cardId: card.id, userId }))).onConflictDoNothing());
      events.push({ kind: "card_assigned", summary: `assigned ${addedAssignees.map(nameOf).join(" and ")}` });
    }
    if (removed.length) events.push({ kind: "card_assigned", summary: `unassigned ${removed.map(nameOf).join(" and ")}` });
  }

  if (body.labelIds !== undefined) {
    const next = [...new Set(body.labelIds)];
    const labels = await boardLabels(db, card.boardId);
    if (next.some((id) => !labels.some((l) => l.id === id))) invalid("Choose labels from this board.", { labelIds: "Choose labels from this board." });
    const current = (await db.select({ labelId: schema.cardLabels.labelId }).from(schema.cardLabels).where(eq(schema.cardLabels.cardId, card.id)).all()).map((r) => r.labelId);
    const added = next.filter((id) => !current.includes(id));
    const removed = current.filter((id) => !next.includes(id));
    const name = (id: string) => labels.find((l) => l.id === id)?.name ?? id;
    if (removed.length) items.push(db.delete(schema.cardLabels).where(and(eq(schema.cardLabels.cardId, card.id), inArray(schema.cardLabels.labelId, removed))));
    if (added.length) {
      items.push(db.insert(schema.cardLabels).values(added.map((labelId) => ({ cardId: card.id, labelId }))));
      events.push({ kind: "card_labels", summary: `added the label ${added.map(name).join(" and ")}` });
    }
    if (removed.length) events.push({ kind: "card_labels", summary: `removed the label ${removed.map(name).join(" and ")}` });
  }

  if (events.length > 0) {
    const now = Date.now();
    if (Object.keys(set).length > 0) items.push(db.update(schema.cards).set(set).where(eq(schema.cards.id, card.id)));
    items.push(...activityItems(db, { projectId: card.projectId, cardId: card.id, actorId: viewer.id, now, events }));
    if (addedAssignees.length) {
      items.push(
        ...(await notifyItems(db, c.env, {
          recipientIds: addedAssignees,
          kind: "card_assigned",
          title: `${viewer.name} assigned you ${card.reference} ${set.title ?? card.title}`,
          link: cardLink(card.projectId, card.reference),
          actorId: viewer.id,
          push: true,
        })),
      );
    }
    await runBatch(db, items);
    if (addedAssignees.length) kickDispatcher(c.env, c.executionCtx);
    await cardEditActivity(c, viewer, card, events.map((e) => e.summary));
  }
  const fresh = await cardOr404(db, card.id);
  return c.json(await cardDetail(db, origin, viewer, fresh, access));
});

routes.post("/v1/cards/:idOrRef/move", async (c) => {
  const { x, card } = await editableCard(c, c.req.param("idOrRef"));
  const { db, viewer, origin } = x;
  if (card.archivedAt) conflict("This card is archived. Restore it to move it.");
  const body = await parseBody(c, cardMoveBody);
  const target = (await db.select().from(schema.lists).where(and(eq(schema.lists.id, body.listId), isNull(schema.lists.archivedAt))).get()) ?? notFound("That lane");
  if (target.boardId !== card.boardId) invalid("Move cards only between lanes on the same board.");
  const from = (await db.select().from(schema.lists).where(eq(schema.lists.id, card.listId)).get())!;
  const others = (
    await db
      .select({ id: schema.cards.id, position: schema.cards.position })
      .from(schema.cards)
      .where(and(eq(schema.cards.listId, target.id), isNull(schema.cards.archivedAt), ne(schema.cards.id, card.id)))
      .orderBy(asc(schema.cards.position), asc(schema.cards.id))
      .all()
  ).map((r) => r.position);
  const at = place(others, body.position);
  const now = Date.now();
  const set: Partial<typeof schema.cards.$inferInsert> = { listId: target.id, position: at.position, updatedAt: now };
  // A card counts as completed by whoever moves it into a Done list.
  if (target.isDone && !from.isDone) Object.assign(set, { completedAt: now, completedBy: viewer.id });
  if (!target.isDone) Object.assign(set, { completedAt: null, completedBy: null });
  const items: BatchItem<"sqlite">[] = [];
  if (at.renumber) items.push(renumberCards(db, target.id, card.id));
  items.push(db.update(schema.cards).set(set).where(eq(schema.cards.id, card.id)));
  if (from.id !== target.id) {
    items.push(...activityItems(db, { projectId: card.projectId, cardId: card.id, actorId: viewer.id, now, events: [{ kind: "card_moved", summary: `moved this card from ${from.name} to ${target.name}` }] }));
  }
  await runBatch(db, items);
  if (from.id !== target.id) await cardActivity(c, viewer, card, "moved", ` from ${from.name} to ${target.name}`);
  return c.json(await cardSummary(db, origin, viewer, card.id));
});

async function setArchived(c: Context<AppEnv>, archived: boolean) {
  const { x, card } = await editableCard(c, c.req.param("idOrRef") ?? "");
  if (Boolean(card.archivedAt) !== archived) {
    const now = Date.now();
    await runBatch(x.db, [
      x.db.update(schema.cards).set({ archivedAt: archived ? now : null, archivedBy: archived ? x.viewer.id : null }).where(eq(schema.cards.id, card.id)),
      ...activityItems(x.db, {
        projectId: card.projectId,
        cardId: card.id,
        actorId: x.viewer.id,
        now,
        events: [{ kind: archived ? "card_archived" : "card_restored", summary: archived ? "archived this card" : "restored this card" }],
      }),
    ]);
    await cardActivity(c, x.viewer, card, archived ? "archived" : "restored");
  }
  return c.json(await cardSummary(x.db, x.origin, x.viewer, card.id));
}

routes.delete("/v1/cards/:idOrRef", (c) => setArchived(c, true));
routes.post("/v1/cards/:idOrRef/restore", (c) => setArchived(c, false));

routes.post("/v1/cards/:idOrRef/watchers", async (c) => watch(c, true));
routes.delete("/v1/cards/:idOrRef/watchers", async (c) => watch(c, false));

async function watch(c: Context<AppEnv>, watching: boolean) {
  const { db, viewer, origin } = ctx(c);
  const card = await cardOr404(db, c.req.param("idOrRef") ?? "");
  const access = await projectAccess(db, viewer, card.projectId);
  await runBatch(db, [
    watching
      ? db.insert(schema.cardWatchers).values({ cardId: card.id, userId: viewer.id }).onConflictDoNothing()
      : db.delete(schema.cardWatchers).where(and(eq(schema.cardWatchers.cardId, card.id), eq(schema.cardWatchers.userId, viewer.id))),
  ]);
  return c.json(await cardDetail(db, origin, viewer, card, access));
}

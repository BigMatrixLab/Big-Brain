import { schema } from "@big-brain/db";
import { noReturnAt, pastNoReturn } from "@big-brain/shared";
import { reliefAnswerBody, reliefBody } from "@big-brain/validation";
import { and, eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import { conflict, forbidden, invalid, notFound } from "../../common/errors";
import { kickDispatcher, notifyItems } from "../../common/notify";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { cardLink, cardOr404, editableCard } from "./card-routes";
import { cardEditActivity } from "./chat-activity";
import { laneFinished } from "./finished";
import { activityItems } from "./history";
import { boundToCard, closeRequests, mayAnswer, openRequests, reliefRecipients } from "./relief";
import { projectMemberIds } from "./service";
import { runBatch } from "./util";
import { cardDetail } from "./views";

export const routes = new Hono<AppEnv>();

const ca = schema.cardAssignees;

routes.post("/v1/cards/:idOrRef/relief", async (c) => {
  const { x, card, access } = await editableCard(c, c.req.param("idOrRef"));
  const { db, viewer, origin } = x;
  const { reason } = await parseBody(c, reliefBody);
  const [mine, lane, open] = await Promise.all([
    db.select({ assignedBy: ca.assignedBy }).from(ca).where(and(eq(ca.cardId, card.id), eq(ca.userId, viewer.id))).get(),
    db.select({ finished: laneFinished }).from(schema.lists).where(eq(schema.lists.id, card.listId)).get(),
    openRequests(db, card.id),
  ]);
  if (!mine) conflict("You are not assigned to this card.");
  if (!boundToCard(mine.assignedBy, viewer.id, access)) conflict("You can take yourself off this card. Press Edit card and change the assignees.");
  if (card.archivedAt || lane?.finished) conflict("This card is finished, so there is nothing to be relieved from.");
  if (open.some((r) => r.userId === viewer.id)) conflict("You already asked. Wait for the answer, or withdraw the request.");
  const now = Date.now();
  if (pastNoReturn(noReturnAt(card.dueOn), now)) conflict("PoNR reached: the card is due in less than 24 hours, so you can no longer be relieved.");
  await runBatch(db, [
    // A request left open from an earlier time on this card.
    closeRequests(db, { cardId: card.id, userIds: [viewer.id], status: "withdrawn", by: viewer.id, now }),
    db.insert(schema.cardReliefRequests).values({ id: newId("rlf", now), cardId: card.id, userId: viewer.id, reason, askedAt: now }),
    ...activityItems(db, { projectId: card.projectId, cardId: card.id, actorId: viewer.id, now, events: [{ kind: "card_assigned", summary: "asked to be relieved from this card" }] }),
    ...(await notifyItems(db, c.env, {
      recipientIds: await reliefRecipients(db, card.projectId, mine.assignedBy),
      kind: "relief_requested",
      title: `${viewer.name} asks to be relieved from ${card.reference} ${card.title}`,
      body: reason,
      link: cardLink(card.projectId, card.reference),
      actorId: viewer.id,
      // The reason can be personal: not on a lock screen.
      push: { body: "Open the card to read the reason and answer." },
    })),
  ]);
  kickDispatcher(c.env, c.executionCtx);
  return c.json(await cardDetail(db, origin, viewer, await cardOr404(db, card.id), access), 201);
});

routes.delete("/v1/cards/:idOrRef/relief", async (c) => {
  const { x, card, access } = await editableCard(c, c.req.param("idOrRef"));
  const { db, viewer, origin } = x;
  if (!(await openRequests(db, card.id)).some((r) => r.userId === viewer.id)) notFound("That request");
  const now = Date.now();
  await runBatch(db, [
    closeRequests(db, { cardId: card.id, userIds: [viewer.id], status: "withdrawn", by: viewer.id, now }),
    ...activityItems(db, { projectId: card.projectId, cardId: card.id, actorId: viewer.id, now, events: [{ kind: "card_assigned", summary: "withdrew the request for relief" }] }),
  ]);
  return c.json(await cardDetail(db, origin, viewer, await cardOr404(db, card.id), access));
});

routes.post("/v1/cards/:idOrRef/relief/:requestId/answer", async (c) => {
  const { x, card, access } = await editableCard(c, c.req.param("idOrRef"));
  const { db, viewer, origin } = x;
  const { relieve, assignTo } = await parseBody(c, reliefAnswerBody);
  const request = (await openRequests(db, card.id)).find((r) => r.id === c.req.param("requestId"));
  if (!request) conflict("This request was already answered or withdrawn. Reload the card.");
  if (!mayAnswer(request, viewer.id, access)) forbidden("Only the person who assigned them, or a Lead, the Overseer or an Admin, can answer.");
  const now = Date.now();
  const names = new Map((await db.select({ id: schema.users.id, name: schema.users.name, status: schema.users.status }).from(schema.users).all()).map((u) => [u.id, u]));
  const nameOf = (id: string) => names.get(id)?.name ?? "someone";
  const link = cardLink(card.projectId, card.reference);
  const about = `${card.reference} ${card.title}`;
  const givenTo = relieve ? assignTo : null;
  const items: BatchItem<"sqlite">[] = [closeRequests(db, { cardId: card.id, userIds: [request.userId], status: relieve ? "relieved" : "declined", by: viewer.id, givenTo, now })];
  let summary = `declined ${nameOf(request.userId)}'s request for relief`;

  if (relieve) {
    if (givenTo === request.userId) invalid("Choose someone else.", { assignTo: "Choose someone else." });
    if (givenTo && (names.get(givenTo)?.status !== "active" || !(await projectMemberIds(db, card.projectId)).includes(givenTo))) {
      invalid("Choose an active member of this project.", { assignTo: "Choose an active member of this project." });
    }
    items.push(db.delete(ca).where(and(eq(ca.cardId, card.id), eq(ca.userId, request.userId))));
    if (givenTo) {
      items.push(db.insert(ca).values({ cardId: card.id, userId: givenTo, assignedBy: viewer.id }).onConflictDoNothing());
      items.push(db.insert(schema.cardWatchers).values({ cardId: card.id, userId: givenTo }).onConflictDoNothing());
      items.push(
        ...(await notifyItems(db, c.env, { recipientIds: [givenTo], kind: "card_assigned", title: `${viewer.name} assigned you ${about}`, link, actorId: viewer.id, push: true })),
      );
    }
    summary = givenTo ? `relieved ${nameOf(request.userId)} and assigned ${nameOf(givenTo)}` : `relieved ${nameOf(request.userId)} from this card`;
  }
  items.push(
    ...activityItems(db, { projectId: card.projectId, cardId: card.id, actorId: viewer.id, now, events: [{ kind: "card_assigned", summary }] }),
    ...(await notifyItems(db, c.env, {
      recipientIds: [request.userId],
      kind: "relief_answered",
      title: relieve ? `${viewer.name} relieved you from ${about}` : `${viewer.name} declined your request for relief from ${about}`,
      link,
      actorId: viewer.id,
      push: true,
    })),
  );
  await runBatch(db, items);
  kickDispatcher(c.env, c.executionCtx);
  if (relieve) await cardEditActivity(c, viewer, card, [summary]);
  return c.json(await cardDetail(db, origin, viewer, await cardOr404(db, card.id), access));
});

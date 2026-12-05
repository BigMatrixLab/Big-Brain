import { schema } from "@big-brain/db";
import { dhakaDayKey, formatDayKey } from "@big-brain/shared";
import type { Offboarding, OffboardResult } from "@big-brain/types";
import { offboardBody } from "@big-brain/validation";
import { eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { conflict, invalid } from "../../common/errors";
import { activityItems } from "../../common/activity";
import { kickDispatcher, notifyItems } from "../../common/notify";
import { apiOrigin } from "../../common/people";
import { endAllSessions, requireLevel } from "../../common/session";
import { leaveChannelsItem } from "../chat/service";
import { decideExpenseItems } from "../finance/service";
import { reassignFundCallItems } from "../fund-tracker/service";
import { decideLeaveItems } from "../leave/person";
import { offboardMeetingItems } from "../meetings/offboarding";
import { reassignCardItems, replaceLeadershipItems } from "../projects/service";
import { loadHeld, loadOffboarding } from "./offboard-read";
import { auditPerson, bad, findPerson, guardLastSuperadmin, loadAccount, parseFieldBody, personLink, sessionCounts } from "./service";

// Offboarding (docs/01-product/connected-plan.md, 1.3): what a person holds, handing it over in one batch,
// and deactivating now or at 18:00 Dhaka on their last day. The bare /deactivate route still works.

export const routes = new Hono<AppEnv>();

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

routes.get("/v1/users/:id/offboarding", async (c) => {
  requireLevel(c, "superadmin", "Only Superadmins can offboard people.");
  const db = c.var.db;
  const target = (await findPerson(db, apiOrigin(c), c.req.param("id"))).user;
  return c.json<Offboarding>(await loadOffboarding(c, db, target, Date.now()));
});

routes.post("/v1/users/:id/offboard", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can offboard people.");
  const db = c.var.db;
  const input = await parseFieldBody(c, offboardBody);
  const target = (await findPerson(db, apiOrigin(c), c.req.param("id"))).user;
  if (target.id === viewer.id) conflict("You cannot offboard your own account. Ask another Superadmin.");
  if (target.status === "deactivated") conflict(`${target.name}'s account is already deactivated.`);
  const now = Date.now();
  const today = dhakaDayKey(now);
  const lastDay = input.deactivateOn ?? null;
  if (lastDay !== null && (Number.isNaN(Date.parse(`${lastDay}T00:00:00Z`)) || lastDay < today)) bad("deactivateOn", "Pick today or a later day for the last working day.");
  await guardLastSuperadmin(db, target);
  for (const h of input.cards ?? []) if (h.assignTo === target.id) invalid("Give their cards to someone else.", { cardId: h.cardId });

  const held = await loadHeld(db, target.id, now);
  const cards = await reassignCardItems(db, { fromId: target.id, actorId: viewer.id, handovers: input.cards ?? [], now });
  const leads = await replaceLeadershipItems(db, { personId: target.id, actorId: viewer.id, handovers: input.leads ?? [], now });
  const meetings = await offboardMeetingItems(db, c.env, { personId: target.id, actorId: viewer.id, actorName: viewer.name, actions: input.meetings ?? [], now });
  const decided = (kind: "expense" | "leave") =>
    (input.requests ?? []).filter((r) => r.kind === kind && r.action !== "skip").map((r) => ({ id: r.id, action: r.action as "approve" | "reject" | "cancel", ...(r.note ? { note: r.note } : {}) }));
  const expenses = await decideExpenseItems(c, db, { personId: target.id, actorId: viewer.id, decisions: decided("expense"), now });
  const leaves = await decideLeaveItems(c, db, { personId: target.id, personName: target.name, actorId: viewer.id, decisions: decided("leave"), now });
  const funds = await reassignFundCallItems(db, { env: c.env, fromId: target.id, actorId: viewer.id, actorName: viewer.name, handovers: input.fundCalls ?? [], now });

  const items: BatchItem<"sqlite">[] = [...cards.items, ...leads.items, ...meetings.items, ...expenses.items, ...leaves.items, ...funds.items];
  // The people who receive cards or a project role hear about it.
  for (const [to, got] of cards.received) {
    const first = got[0];
    items.push(
      ...(await notifyItems(db, c.env, {
        recipientIds: [to],
        kind: "card_assigned",
        title: got.length === 1 && first ? `${viewer.name} gave you ${first.reference} ${first.title}, from ${target.name}` : `${viewer.name} gave you ${got.length} cards from ${target.name}`,
        body: got.length > 1 ? got.map((x) => x.reference).join(", ") : undefined,
        link: got.length === 1 && first ? `/projects/board/?id=${first.projectId}&card=${first.reference}` : "/home/",
        actorId: viewer.id,
        push: true,
      })),
    );
  }
  for (const [to, got] of leads.received) {
    items.push(
      ...(await notifyItems(db, c.env, {
        recipientIds: [to],
        kind: "role_changed",
        title: `${viewer.name} made you ${got.map((x) => `${x.role === "lead" ? "a Lead" : "the Overseer"} of ${x.projectName}`).join(" and ")}`,
        link: `/projects/board/?id=${got[0]?.projectId ?? ""}`,
        actorId: viewer.id,
        push: true,
      })),
    );
  }

  const handedOver = [...cards.lines, ...leads.lines, ...meetings.lines, ...expenses.lines, ...leaves.lines, ...funds.lines];
  const skipped: string[] = [];
  const left = (n: number, what: string) => n > 0 && skipped.push(what);
  left(held.cards.length - cards.lines.length, `${plural(held.cards.length - cards.lines.length, "open card")} left as they are`);
  left(held.leadership.length - leads.lines.length, `${plural(held.leadership.length - leads.lines.length, "project role")} left as they are`);
  left(held.meetings.length - meetings.lines.length, `${plural(held.meetings.length - meetings.lines.length, "meeting")} left as they are`);
  const requestsLeft = held.expenses.length + held.leaves.length - expenses.lines.length - leaves.lines.length;
  left(requestsLeft, `${plural(requestsLeft, "pending request")} left for another Superadmin`);
  left(held.calls.length - funds.lines.length, `${plural(held.calls.length - funds.lines.length, "funding call")} left as they are`);

  const deactivateNow = lastDay === null;
  const lead = `Handed over ${plural(handedOver.length, "item")}`;
  const rest = skipped.length > 0 ? `. Left as they were: ${skipped.join("; ")}` : "";
  if (deactivateNow) {
    const ended = (await sessionCounts(db, [target.id])).get(target.id) ?? 0;
    items.push(
      db.update(schema.users).set({ status: "deactivated", deactivatedAt: now, deactivatedBy: viewer.id, deactivateOn: null, deactivateScheduledBy: null, updatedAt: now }).where(eq(schema.users.id, target.id)),
      endAllSessions(db, target.id),
      leaveChannelsItem(db, target.id, now),
      auditPerson(db, c, viewer, "person.offboarded", target, `${lead}${rest}. Deactivated now, signed out of ${plural(ended, "session")}`),
      ...(await activityItems(db, c.env, { event: "people.offboarding_finished", actorId: viewer.id, text: `finished offboarding for ${target.name}`, place: "People", link: personLink(target.id), at: now })),
    );
  } else {
    items.push(
      db.update(schema.users).set({ deactivateOn: lastDay, deactivateScheduledBy: viewer.id, updatedAt: now }).where(eq(schema.users.id, target.id)),
      auditPerson(db, c, viewer, "person.deactivation_scheduled", target, `${lead}${rest}. Deactivation set for 18:00 on ${formatDayKey(lastDay)}`),
      ...(await activityItems(db, c.env, { event: "people.offboarding_started", actorId: viewer.id, text: `started offboarding for ${target.name}, last working day ${formatDayKey(lastDay)}`, place: "People", link: personLink(target.id), at: now })),
    );
  }
  const [first, ...more] = items;
  if (first) await db.batch([first, ...more]);
  kickDispatcher(c.env, c.executionCtx);
  return c.json<OffboardResult>({ person: await loadAccount(db, apiOrigin(c), target.id), handedOver, skipped, deactivatedNow: deactivateNow, scheduledFor: deactivateNow ? null : lastDay });
});

routes.delete("/v1/users/:id/offboard-schedule", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can change a scheduled deactivation.");
  const db = c.var.db;
  const target = (await findPerson(db, apiOrigin(c), c.req.param("id"))).user;
  if (target.deactivateOn && target.status !== "deactivated") {
    await db.batch([
      db.update(schema.users).set({ deactivateOn: null, deactivateScheduledBy: null, updatedAt: Date.now() }).where(eq(schema.users.id, target.id)),
      auditPerson(db, c, viewer, "person.deactivation_cancelled", target, `Cancelled the deactivation set for ${formatDayKey(target.deactivateOn)}. Handovers already made stay`),
    ]);
  }
  return c.json(await loadAccount(db, apiOrigin(c), target.id));
});

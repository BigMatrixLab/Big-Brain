import { type Db } from "@big-brain/db";
import type { Offboarding, ScheduledDeactivation } from "@big-brain/types";
import type { Context } from "hono";
import { apiOrigin, loadPersonRefs } from "../../common/people";
import type { AppEnv } from "../../env";
import { channelCountOf } from "../chat/service";
import { memberAccountOf, pendingExpenseRequestsOf } from "../finance/service";
import { fundCallsOfPerson } from "../fund-tracker/service";
import { pendingLeaveRequestsOf } from "../leave/person";
import { organisedMeetings } from "../meetings/offboarding";
import { leadershipOf, membersOfProjects, openCardsOfPerson, projectRefsOf } from "../projects/service";
import { loadAccount, type UserRow } from "./service";

// What a person holds, for the offboarding sheet (docs/01-product/connected-plan.md, 1.3).

/** The scheduled deactivation on a user row, or null (1 query for the scheduler's name). */
export async function scheduledOf(db: Db, origin: string, user: Pick<UserRow, "deactivateOn" | "deactivateScheduledBy" | "status">): Promise<ScheduledDeactivation | null> {
  if (!user.deactivateOn || user.status === "deactivated") return null;
  const by = user.deactivateScheduledBy ? (await loadPersonRefs(db, origin, [user.deactivateScheduledBy])).get(user.deactivateScheduledBy) : undefined;
  return { on: user.deactivateOn, by: by ?? null };
}

/** What can be handed over: open cards, led projects, future meetings, pending requests and owned funding calls (about 10 queries). */
export async function loadHeld(db: Db, userId: string, nowMs: number) {
  const [cards, leadership, meetings, expenses, leaves, calls] = await Promise.all([
    openCardsOfPerson(db, userId),
    leadershipOf(db, userId),
    organisedMeetings(db, userId, nowMs),
    pendingExpenseRequestsOf(db, userId),
    pendingLeaveRequestsOf(db, userId),
    fundCallsOfPerson(db, userId),
  ]);
  return { cards, leadership, meetings, expenses, leaves, calls: calls.filter((x) => x.role === "owner") };
}

/** Everything the person holds (about 20 queries). */
export async function loadOffboarding(c: Context<AppEnv>, db: Db, user: UserRow, nowMs: number): Promise<Offboarding> {
  const origin = apiOrigin(c);
  const [person, held, account, channelCount, scheduled] = await Promise.all([
    loadAccount(db, origin, user.id),
    loadHeld(db, user.id, nowMs),
    memberAccountOf(c, db, user.id),
    channelCountOf(db, user.id),
    scheduledOf(db, origin, user),
  ]);
  const { cards, leadership, meetings, expenses, leaves, calls } = held;
  const projectIds = [...new Set([...cards.map((x) => x.projectId), ...leadership.map((l) => l.projectId)])];
  const [projectMembers, projects] = await Promise.all([membersOfProjects(db, origin, projectIds), projectRefsOf(db, meetings.map((m) => m.projectId ?? ""))]);
  return {
    person,
    status: user.status,
    cards: cards.map((x) => ({ id: x.id, reference: x.reference, title: x.title, dueOn: x.dueOn, project: { id: x.projectId, name: x.projectName, key: x.projectKey } })),
    leadership: leadership.map((l) => ({ project: { id: l.projectId, name: l.name, key: l.key }, role: l.role, replacementRequired: l.replacementRequired })),
    meetings: meetings.map((m) => ({
      id: m.id,
      series: m.series,
      title: m.title,
      startsAt: new Date(m.startsAt).toISOString(),
      project: m.projectId ? (projects.get(m.projectId) ?? null) : null,
      inviteeCount: m.inviteeIds.length,
    })),
    requests: [...expenses, ...leaves],
    moneyDue: { duePoisha: account.duePoisha, paidPoisha: account.paidPoisha, totalPoisha: account.totalPoisha },
    fundCalls: calls.map((x) => ({ id: x.id, title: x.title, funder: x.funder, stage: x.stage })),
    channelCount,
    projectMembers,
    scheduledDeactivation: scheduled,
  };
}

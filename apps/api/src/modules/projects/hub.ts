import { schema, type Db } from "@big-brain/db";
import type { ProjectAvailability, ProjectLogbookMentions, ProjectMoney } from "@big-brain/types";
import { eq } from "drizzle-orm";
import type { Context } from "hono";
import { notFound } from "../../common/errors";
import { loadPersonRefs, refOrPlaceholder } from "../../common/people";
import type { Viewer } from "../../common/session";
import type { AppEnv } from "../../env";
import { auditProjectMoneyView, expenseRequestsForProject, fundsForProject } from "../finance/service";
import { leaveForPeople } from "../leave/service";
import { linesWithReferences } from "../logbook/service";
import { loadMembers } from "./views";

// Builders for the project hub endpoints (docs/07-api, "Projects"). Each calls other modules only
// through their exported service functions. The routes check who may call them.

/** Most expense requests the Money tab lists. */
export const MONEY_REQUEST_LIMIT = 200;

/** Funds that pay for the project, their totals and the project's expense requests. (about 8 queries) */
export async function projectMoney(c: Context<AppEnv>, db: Db, viewer: Viewer, project: { id: string; name: string }): Promise<ProjectMoney> {
  const [funds, requests] = await Promise.all([fundsForProject(db, project.id), expenseRequestsForProject(c, db, project.id)]);
  const sum = (pick: (f: (typeof funds)[number]) => number) => funds.reduce((n, f) => n + pick(f), 0);
  const waiting = (status: string) => requests.filter((r) => r.status === status).reduce((n, r) => n + r.amountPoisha, 0);
  await auditProjectMoneyView(db, c, viewer, project);
  return {
    funds: funds.map((f) => ({
      id: f.id,
      name: f.name,
      code: f.code,
      type: f.type,
      entityId: f.entityId,
      status: f.status,
      awardPoisha: f.totalPoisha,
      receivedPoisha: f.receivedPoisha,
      spentPoisha: f.spentPoisha,
      remainingPoisha: f.totalPoisha - f.spentPoisha,
      balancePoisha: f.balancePoisha,
    })),
    awardPoisha: sum((f) => f.totalPoisha),
    receivedPoisha: sum((f) => f.receivedPoisha),
    spentPoisha: sum((f) => f.spentPoisha),
    remainingPoisha: sum((f) => f.totalPoisha - f.spentPoisha),
    balancePoisha: sum((f) => f.balancePoisha),
    requests: requests.slice(0, MONEY_REQUEST_LIMIT).map((r) => ({
      id: r.id,
      reference: r.reference,
      purpose: r.purpose,
      amountPoisha: r.amountPoisha,
      status: r.status,
      requester: r.requester,
      expenseDate: r.expenseDate,
      submittedAt: r.submittedAt,
    })),
    pendingPoisha: waiting("pending"),
    approvedUnpaidPoisha: waiting("approved"),
  };
}

/** Each member's leave between two days, redacted for the viewer like the leave calendar. (about 7 queries) */
export async function projectAvailability(db: Db, viewer: Viewer, origin: string, projectId: string, from: string, to: string): Promise<ProjectAvailability> {
  const { byProject } = await loadMembers(db, origin, [projectId]);
  const members = byProject.get(projectId) ?? [];
  const leave = await leaveForPeople(db, viewer, members.map((m) => m.person.id), from, to);
  const rows = members.map((m) => {
    const own = leave.get(m.person.id);
    return { person: m.person, blocks: own?.blocks ?? [], leaveDays: own?.days ?? [] };
  });
  return { from, to, memberCount: rows.length, offCount: rows.filter((r) => r.leaveDays.length > 0).length, members: rows };
}

/** Submitted Log Book lines that name this project's cards, newest week first. (about 4 queries) */
export async function projectLogbookMentions(db: Db, origin: string, projectId: string, weeks: number, nowMs: number): Promise<ProjectLogbookMentions> {
  const project = await db.select({ key: schema.projects.key }).from(schema.projects).where(eq(schema.projects.id, projectId)).get();
  if (!project) notFound("That project");
  const { fromWeekId, hits } = await linesWithReferences(db, project.key, weeks, nowMs);
  const refs = await loadPersonRefs(db, origin, hits.map((h) => h.userId));
  return {
    weeks,
    fromWeekId,
    items: hits.map((h) => ({
      person: refOrPlaceholder(refs, h.userId),
      weekId: h.weekId,
      lineId: h.lineId,
      line: h.text,
      references: h.references,
      submittedAt: new Date(h.submittedAt).toISOString(),
    })),
  };
}

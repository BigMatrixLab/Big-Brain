import { dhakaDayKey, formatDayKey } from "@big-brain/shared";
import type { Offboarding, OffboardInput, OffboardResult, PersonAccount, PersonRef } from "@big-brain/types";
import type { Http } from "../http";
import { ApiError } from "../errors";
import { personRef, people as fixturePeople } from "../mock/fixtures";
import { mockRead } from "../mock/transport";
import { mockFinanceApi } from "./finance";
import { mockFundTrackerApi } from "./fund-tracker";
import { mockLeaveApi } from "./leave";
import { mockLogBookNow } from "./logbook";
import { mockMeetingsApi, mockOrganisedMeetings } from "./meetings";
import type { PeopleMockInternals } from "./people-hub";
import { mockCardsSnapshot, mockProjectsApi, mockProjectsSnapshot } from "./projects";

/*
 * Offboarding (docs/01-product/connected-plan.md, 1.3): what a person holds, handing it over, and deactivating
 * now or on their last working day. The mock follows the server's rules and checks everything before it changes
 * anything. Meeting handovers and cancelled requests are remembered here, because the other mocks have no
 * call for them.
 */

export interface OffboardingApi {
  /** Everything the person holds. Superadmin only. */
  offboarding(id: string): Promise<Offboarding>;
  /**
   * Hands over what is listed and deactivates now (or at 18:00 on `deactivateOn`). Every list is optional and an
   * item left out is skipped: a skipped card stays as it is. A project must keep a Lead and an Overseer.
   */
  offboard(id: string, input: OffboardInput): Promise<OffboardResult>;
  /** Cancels a scheduled deactivation. Handovers already made stay. */
  cancelScheduledDeactivation(id: string): Promise<PersonAccount>;
}

export function httpOffboarding(http: Http): OffboardingApi {
  const user = (id: string) => `/v1/users/${encodeURIComponent(id)}`;
  return {
    offboarding: (id) => http.get(`${user(id)}/offboarding`),
    offboard: (id, input) => http.post(`${user(id)}/offboard`, input),
    cancelScheduledDeactivation: (id) => http.delete(`${user(id)}/offboard-schedule`),
  };
}

// ---------- Mock ----------

const OPEN_CALL_STAGES = ["found", "applying", "applied"];
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const today = () => dhakaDayKey(mockLogBookNow());

/** Meeting ids handed to someone else, and request ids cancelled, since the other mocks cannot record these. */
const moved = new Set<string>();
const withdrawn = new Set<string>();

/** For tests: forget handovers made in the mock. */
export function resetOffboardingMock(): void {
  moved.clear();
  withdrawn.clear();
}

function fail(code: "forbidden" | "invalid_input" | "conflict" | "not_found", message: string, status: number, details?: Record<string, unknown>): never {
  throw new ApiError(code, message, status, details);
}

function ref(id: string): PersonRef {
  return personRef(id);
}

export function mockOffboarding(x: PeopleMockInternals): OffboardingApi {
  const finance = mockFinanceApi();
  const leave = mockLeaveApi();
  const projects = mockProjectsApi();
  const meetings = mockMeetingsApi();
  const fundTracker = mockFundTrackerApi();

  const needSuperadmin = () => {
    const who = x.me();
    if (who.level !== "superadmin") fail("forbidden", "Only Superadmins can offboard people.", 403);
    return who;
  };

  /** What can be handed over (the mock's version of the server's holdings). */
  async function held(id: string) {
    const cards = mockCardsSnapshot().filter((c) => c.assigneeIds.includes(id) && !c.done);
    const snapshot = mockProjectsSnapshot();
    const activeProjects = snapshot.filter((p) => p.status === "active");
    const open = cards.filter((c) => activeProjects.some((p) => p.id === c.projectId));
    const leadership = activeProjects
      .filter((p) => p.leadIds.includes(id) || p.overseerId === id)
      .flatMap((p) => [
        ...(p.leadIds.includes(id) ? [{ project: p, role: "lead" as const, replacementRequired: p.leadIds.length <= 1 }] : []),
        ...(p.overseerId === id ? [{ project: p, role: "overseer" as const, replacementRequired: true }] : []),
      ]);
    const organised = mockOrganisedMeetings(id).filter((m) => !moved.has(m.id));
    const expenses = (await finance.allRequests()).filter((r) => r.requester.id === id && r.status === "pending" && !withdrawn.has(r.id));
    const leaves = (await leave.listRequests()).filter((r) => r.person.id === id && r.status === "pending" && !withdrawn.has(r.id));
    const calls = (await fundTracker.list()).filter((o) => o.owner?.id === id && OPEN_CALL_STAGES.includes(o.stage));
    const rows = (await finance.allAccounts()).rows.filter((r) => r.person.id === id);
    return { open, snapshot, leadership, organised, expenses, leaves, calls, rows };
  }

  async function load(id: string): Promise<Offboarding> {
    const person = x.toAccount(id);
    const h = await held(id);
    const keyOf = (projectId: string) => h.snapshot.find((p) => p.id === projectId);
    const projectIds = [...new Set([...h.open.map((c) => c.projectId), ...h.leadership.map((l) => l.project.id)])];
    const sum = (key: "totalPoisha" | "paidPoisha" | "duePoisha") => h.rows.reduce((total, r) => total + r[key], 0);
    return {
      person,
      status: person.status,
      cards: h.open.map((c) => ({ id: c.id, reference: c.ref, title: c.title, dueOn: c.dueOn, project: { id: c.projectId, name: keyOf(c.projectId)?.name ?? "", key: keyOf(c.projectId)?.key ?? "" } })),
      leadership: h.leadership.map((l) => ({ project: { id: l.project.id, name: l.project.name, key: l.project.key }, role: l.role, replacementRequired: l.replacementRequired })),
      meetings: h.organised.map((m) => {
        const project = m.summary.project ? keyOf(m.summary.project.id) : undefined;
        return {
          id: m.id,
          series: m.series,
          title: m.summary.title,
          startsAt: m.summary.start,
          project: project ? { id: project.id, name: project.name, key: project.key } : null,
          inviteeCount: m.summary.invitees.length,
        };
      }),
      requests: [
        ...h.expenses.map((r) => ({ kind: "expense" as const, id: r.id, label: `${r.reference} ${r.purpose}`, amountPoisha: r.amountPoisha })),
        ...h.leaves.map((r) => ({ kind: "leave" as const, id: r.id, label: `${r.type.name} leave, ${formatDayKey(r.startOn)} to ${formatDayKey(r.endOn)}` })),
      ],
      moneyDue: { duePoisha: sum("duePoisha"), paidPoisha: sum("paidPoisha"), totalPoisha: sum("totalPoisha") },
      fundCalls: h.calls.map((o) => ({ id: o.id, title: o.title, funder: o.funder, stage: o.stage })),
      // Project channels, plus the company channel of each entity.
      channelCount: h.snapshot.filter((p) => p.status === "active" && p.memberIds.includes(id)).length + person.entityIds.length,
      projectMembers: Object.fromEntries(projectIds.map((pid) => [pid, (keyOf(pid)?.memberIds ?? []).filter((m) => fixturePeople.find((p) => p.id === m)?.status !== "deactivated").map(ref)])),
      scheduledDeactivation: person.deactivateOn ? { on: person.deactivateOn, by: null } : null,
    };
  }

  return {
    offboarding: async (id) => {
      await mockRead(() => 0);
      needSuperadmin();
      x.find(id);
      return load(id);
    },

    offboard: async (id, input) => {
      await mockRead(() => 0);
      const actor = needSuperadmin();
      const target = x.find(id);
      if (target.id === actor.id) fail("conflict", "You cannot offboard your own account. Ask another Superadmin.", 409);
      if (target.status === "deactivated") fail("conflict", `${target.name}'s account is already deactivated.`, 409);
      const lastDay = input.deactivateOn ?? null;
      if (lastDay !== null && (Number.isNaN(Date.parse(`${lastDay}T00:00:00Z`)) || lastDay < today())) fail("invalid_input", "Pick today or a later day for the last working day.", 400, { field: "deactivateOn" });
      x.guardLastSuperadmin(id);
      const h = await held(id);
      const active = (personId: string) => x.find(personId).status === "active";
      const lines: string[] = [];
      const run: (() => Promise<unknown>)[] = [];
      const seen = new Set<string>();
      const once = (key: string, what: string) => {
        if (seen.has(key)) fail("invalid_input", `${what} can only be listed once.`, 400);
        seen.add(key);
      };

      for (const c of input.cards ?? []) {
        const card = h.open.find((k) => k.id === c.cardId) ?? fail("invalid_input", "One of the cards is not open and assigned to this person any more. Reload the list.", 400, { cardId: c.cardId });
        once(`card:${c.cardId}`, "A card");
        const project = h.snapshot.find((p) => p.id === card.projectId);
        if (c.assignTo !== null && (c.assignTo === id || !project?.memberIds.includes(c.assignTo) || !active(c.assignTo))) {
          fail("invalid_input", `Assign ${card.ref} to an active member of ${project?.name ?? "its project"}.`, 400, { cardId: c.cardId });
        }
        lines.push(c.assignTo === null ? `${card.ref} unassigned` : `${card.ref} given to ${x.find(c.assignTo).name}`);
        run.push(async () => {
          const current = (await projects.card(card.id)).assignees.map((a) => a.id).filter((a) => a !== id);
          await projects.updateCard(card.id, { assigneeIds: c.assignTo === null ? current : [...new Set([...current, c.assignTo])] });
        });
      }

      for (const l of input.leads ?? []) {
        const mine = h.leadership.find((k) => k.project.id === l.projectId && k.role === l.role) ?? fail("invalid_input", `${target.name} does not hold that role any more. Reload the list.`, 400, { projectId: l.projectId });
        once(`lead:${l.projectId}:${l.role}`, "A project");
        const word = l.role === "lead" ? "Lead" : "Overseer";
        if (l.replaceWith === null) {
          if (mine.replacementRequired) {
            fail(
              "conflict",
              l.role === "overseer"
                ? `${target.name} is the Overseer of ${mine.project.name}. A project needs exactly one Overseer, so pick a replacement.`
                : `${target.name} is the only Lead of ${mine.project.name}. A project needs at least one Lead, so pick a replacement.`,
              409,
              { projectId: l.projectId },
            );
          }
          lines.push(`${mine.project.name}: ${target.name} removed as ${word}`);
          run.push(() => projects.removeMember(l.projectId, id));
          continue;
        }
        const to = l.replaceWith;
        if (to === id || !active(to)) fail("invalid_input", `Pick an active person to take over ${mine.project.name}.`, 400, { projectId: l.projectId });
        const current = mine.project.leadIds.includes(to) ? "lead" : mine.project.overseerId === to ? "overseer" : mine.project.memberIds.includes(to) ? "member" : null;
        if (current && current !== "member" && current !== l.role) fail("invalid_input", `${x.find(to).name} already holds another role in ${mine.project.name}. Pick someone else.`, 400, { projectId: l.projectId });
        lines.push(`${mine.project.name}: ${x.find(to).name} takes over as ${word}`);
        run.push(async () => {
          if (current === null) await projects.addMember(l.projectId, to, l.role);
          else if (current !== l.role) await projects.setMemberRole(l.projectId, to, l.role);
          // The Overseer's seat is taken over first, so the person can leave as an ordinary member.
          if (l.role === "overseer") await projects.setMemberRole(l.projectId, id, "member").catch(() => undefined);
          await projects.removeMember(l.projectId, id);
        });
      }

      for (const m of input.meetings ?? []) {
        const meeting = h.organised.find((k) => k.id === m.meetingId) ?? fail("invalid_input", "One of the meetings is not organised by this person any more. Reload the list.", 400, { meetingId: m.meetingId });
        once(`meeting:${m.meetingId}`, "A meeting");
        if (m.action === "handover") {
          if (m.to === id || !active(m.to)) fail("invalid_input", `Pick an active person to organise ${meeting.summary.title}.`, 400, { meetingId: m.meetingId });
          lines.push(`${meeting.summary.title}: ${x.find(m.to).name} organises it now`);
          run.push(async () => void moved.add(meeting.id));
        } else {
          lines.push(`${meeting.summary.title}: cancelled`);
          run.push(() => meetings.cancel(meeting.id, "The organiser left", meeting.series ? "following" : "this"));
        }
      }

      let skippedRequests = 0;
      for (const r of input.requests ?? []) {
        if (r.action === "skip") continue;
        once(`request:${r.id}`, "A request");
        const note = r.note?.trim() || undefined;
        if (r.kind === "expense") {
          const row = h.expenses.find((k) => k.id === r.id) ?? fail("invalid_input", "One of the expense requests is not pending any more. Reload the list.", 400, { id: r.id });
          lines.push(`${row.reference} ${r.action === "approve" ? "approved" : r.action === "reject" ? "rejected" : "withdrawn"}`);
          run.push(async () => {
            if (r.action === "approve") await finance.approveRequest(row.id);
            else if (r.action === "reject") await finance.rejectRequest(row.id, note ?? "Closed when the account was offboarded");
            else withdrawn.add(row.id);
          });
        } else {
          const row = h.leaves.find((k) => k.id === r.id) ?? fail("invalid_input", "One of the leave requests is not pending any more. Reload the list.", 400, { id: r.id });
          const span = row.startOn === row.endOn ? formatDayKey(row.startOn) : `${formatDayKey(row.startOn)} to ${formatDayKey(row.endOn)}`;
          lines.push(`Leave ${span} ${r.action === "approve" ? "approved" : r.action === "reject" ? "declined" : "withdrawn"}`);
          run.push(async () => {
            if (r.action === "approve") await leave.approve(row.id, { note });
            else if (r.action === "reject") await leave.decline(row.id, { note: note ?? "Closed when the account was offboarded" });
            else withdrawn.add(row.id);
          });
        }
      }
      skippedRequests = h.expenses.length + h.leaves.length - (input.requests ?? []).filter((r) => r.action !== "skip").length;

      for (const f of input.fundCalls ?? []) {
        const call = h.calls.find((k) => k.id === f.id) ?? fail("invalid_input", "One of the funding calls is not owned by this person any more. Reload the list.", 400, { id: f.id });
        once(`fund:${f.id}`, "A funding call");
        if (f.ownerId !== null && (f.ownerId === id || !active(f.ownerId))) fail("invalid_input", `Pick an active person to own ${call.title}.`, 400, { id: f.id });
        lines.push(f.ownerId === null ? `${call.title}: no owner` : `${call.title}: ${x.find(f.ownerId).name} is the new owner`);
        run.push(() =>
          fundTracker.update(call.id, {
            title: call.title,
            funder: call.funder,
            type: call.type,
            entityId: call.entityId,
            amountPoisha: call.amountPoisha,
            currency: call.currency,
            closesOn: call.closesOn,
            link: call.link,
            ownerId: f.ownerId,
            assigneeIds: call.assignees.map((a) => a.id).filter((a) => a !== f.ownerId),
            projectId: call.project?.id ?? null,
            notes: call.notes,
          }),
        );
      }

      for (const step of run) await step();

      const skipped: string[] = [];
      const left = (n: number, text: string) => n > 0 && skipped.push(text);
      const handled = (input.cards ?? []).length;
      left(h.open.length - handled, `${plural(h.open.length - handled, "open card")} left as they are`);
      left(h.leadership.length - (input.leads ?? []).length, `${plural(h.leadership.length - (input.leads ?? []).length, "project role")} left as they are`);
      left(h.organised.length - (input.meetings ?? []).length, `${plural(h.organised.length - (input.meetings ?? []).length, "meeting")} left as they are`);
      left(skippedRequests, `${plural(skippedRequests, "pending request")} left for another Superadmin`);
      left(h.calls.length - (input.fundCalls ?? []).length, `${plural(h.calls.length - (input.fundCalls ?? []).length, "funding call")} left as they are`);

      const lead = `Handed over ${plural(lines.length, "item")}`;
      const rest = skipped.length > 0 ? `. Left as they were: ${skipped.join("; ")}` : "";
      if (lastDay === null) {
        x.deactivate(id, "person.offboarded", `${lead}${rest}. Deactivated now`);
      } else {
        x.schedule(id, lastDay, "person.deactivation_scheduled", `${lead}${rest}. Deactivation set for 18:00 on ${formatDayKey(lastDay)}`);
      }
      return { person: x.toAccount(id), handedOver: lines, skipped, deactivatedNow: lastDay === null, scheduledFor: lastDay };
    },

    cancelScheduledDeactivation: async (id) => {
      await mockRead(() => 0);
      needSuperadmin();
      const target = x.toAccount(id);
      if (target.deactivateOn && target.status !== "deactivated") {
        x.schedule(id, null, "person.deactivation_cancelled", `Cancelled the deactivation set for ${formatDayKey(target.deactivateOn)}. Handovers already made stay`);
      }
      return x.toAccount(id);
    },
  };
}

/**
 * Mock of the "scheduled-deactivations" job: deactivates everyone whose last working day has come
 * (from 18:00 on the day, or any later day). Returns how many it deactivated.
 */
export function mockRunScheduledDeactivations(x: PeopleMockInternals, now: Date = mockLogBookNow()): number {
  const day = dhakaDayKey(now);
  const afterSix = Number(new Date(now.getTime() + 6 * 3_600_000).toISOString().slice(11, 13)) >= 18;
  let count = 0;
  for (const s of x.scheduled()) {
    if (s.on < day || (s.on === day && afterSix)) {
      try {
        x.guardLastSuperadmin(s.id);
      } catch {
        continue;
      }
      x.deactivate(s.id, "person.deactivated", `Deactivated on schedule (last working day ${formatDayKey(s.on)})`);
      count += 1;
    }
  }
  return count;
}

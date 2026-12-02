import { cardReferencesIn, eachDayKey, isWorkingDay, recentLogWeeks } from "@big-brain/shared";
import type {
  ProjectAvailability,
  ProjectAvailabilityQuery,
  ProjectLeaveBlock,
  ProjectLogbookMention,
  ProjectLogbookMentions,
  ProjectLogbookMentionsQuery,
  ProjectMoney,
  ProjectOrigin,
} from "@big-brain/types";
import type { Http } from "../http";
import { qs } from "../http";
import { personRef } from "../mock/fixtures";
import { hasLevel, invalid, mockRead, requireLevel } from "../mock/transport";
import { mockFundsOfProject, mockRequestsOfProject } from "./finance";
import { mockApprovedCalls } from "./fund-tracker";
import { calendarEntries, holidayDays } from "./leave-mock";
import { entries as logBookEntries, mockLogBookNow } from "./logbook";
import { mockChannelOfProject } from "./voice-mock-access";

/*
 * The project hub (docs/01-product/connected-plan.md, Phase 2): Money (Superadmin), team availability and
 * Log Book mentions. The mock applies the server's rules: Money is Superadmin only (forbidden), the other two
 * are for project members, Admins and Superadmins (forbidden for an outsider), and availability is redacted
 * like the leave calendar. It reads the finance, leave, Log Book, Fund tracker and Voice mocks.
 */

export interface ProjectHubApi {
  /** Superadmin only. Linked funds with award, received, spent and remaining, and the project's expense requests. */
  money(projectId: string): Promise<ProjectMoney>;
  /** Project members, Admins and Superadmins. Each member's leave between two days (at most 62), "On leave" only unless Superadmin or the person. */
  availability(projectId: string, query: ProjectAvailabilityQuery): Promise<ProjectAvailability>;
  /** Project members, Admins and Superadmins. Submitted Log Book lines that name the project's cards. Default 4 weeks, at most 12. */
  logbookMentions(projectId: string, query?: ProjectLogbookMentionsQuery): Promise<ProjectLogbookMentions>;
}

export function httpProjectHub(http: Http): ProjectHubApi {
  const project = (id: string) => `/v1/projects/${encodeURIComponent(id)}`;
  return {
    money: (id) => http.get(`${project(id)}/money`),
    availability: (id, query) => http.get(`${project(id)}/availability${qs({ from: query.from, to: query.to })}`),
    logbookMentions: (id, query = {}) => http.get(`${project(id)}/logbook-mentions${qs({ weeks: query.weeks })}`),
  };
}

// ---------- Mock ----------

/** What the mock projects module lends the hub: the project the viewer may open, or the error the server gives. */
export interface HubProject {
  id: string;
  key: string;
  memberIds: string[];
}

const MONEY_ONLY = "A project's money is limited to Superadmins.";
const MAX_DAYS = 62;
const MAX_WEEKS = 12;
const REQUEST_LIMIT = 200;
const MENTION_LIMIT = 200;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The hub fields of a project summary for the signed-in viewer. The funding call shows to Superadmins only. */
export function mockProjectExtras(projectId: string): { voiceChannelId: string | null; origin: ProjectOrigin | null } {
  const voiceChannelId = mockChannelOfProject(projectId);
  if (!hasLevel("superadmin")) return { voiceChannelId, origin: null };
  const funds = new Set(mockFundsOfProject(projectId).map((f) => f.id));
  const call = mockApprovedCalls().find((c) => c.projectId === projectId || (c.fundId !== null && funds.has(c.fundId)));
  return { voiceChannelId, origin: call ? { fundCallId: call.id, title: call.title } : null };
}

function checkRange(query: ProjectAvailabilityQuery): void {
  const { from, to } = query;
  if (!DAY.test(from ?? "") || !DAY.test(to ?? "") || Number.isNaN(Date.parse(`${from}T00:00:00Z`)) || Number.isNaN(Date.parse(`${to}T00:00:00Z`))) {
    invalid("Use real dates like 2026-11-20.", { from: "format", to: "format" });
  }
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
  if (days < 1) invalid("The end date must be on or after the start date.", { to: "custom" });
  if (days > MAX_DAYS) invalid(`Ask for ${MAX_DAYS} days or fewer at a time.`, { to: "custom" });
}

export function mockProjectHub(open: (id: string) => HubProject): ProjectHubApi {
  return {
    money: (id) =>
      mockRead(() => {
        requireLevel("superadmin", MONEY_ONLY);
        const project = open(id);
        const funds = mockFundsOfProject(project.id);
        const requests = mockRequestsOfProject(project.id).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt) || b.reference.localeCompare(a.reference));
        const sum = (pick: (f: (typeof funds)[number]) => number) => funds.reduce((n, f) => n + pick(f), 0);
        const waiting = (status: string) => requests.filter((r) => r.status === status).reduce((n, r) => n + r.amountPoisha, 0);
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
          requests: requests.slice(0, REQUEST_LIMIT).map((r) => ({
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
        } satisfies ProjectMoney;
      }),

    availability: (id, query) =>
      mockRead(() => {
        const project = open(id);
        checkRange(query);
        const { from, to } = query;
        const calendar = calendarEntries(from, to);
        const members = project.memberIds.map((personId) => {
          const blocks: ProjectLeaveBlock[] = calendar
            .filter((e) => e.person.id === personId)
            .map((e) => ({
              id: e.id,
              startOn: e.startOn,
              endOn: e.endOn,
              part: e.part,
              halfDays: e.halfDays,
              status: e.status,
              redacted: e.redacted,
              ...(e.type ? { type: e.type } : {}),
              ...(e.reason !== undefined ? { reason: e.reason } : {}),
            }));
          const holidays = holidayDays(personId);
          const days = new Set<string>();
          for (const b of blocks.filter((x) => x.status === "approved")) {
            for (const day of eachDayKey(b.startOn < from ? from : b.startOn, b.endOn > to ? to : b.endOn)) {
              if (isWorkingDay(day) && !holidays.has(day)) days.add(day);
            }
          }
          return { person: personRef(personId), blocks, leaveDays: [...days].sort() };
        });
        return { from, to, memberCount: members.length, offCount: members.filter((m) => m.leaveDays.length > 0).length, members } satisfies ProjectAvailability;
      }),

    logbookMentions: (id, query = {}) =>
      mockRead(() => {
        const project = open(id);
        const weeks = query.weeks ?? 4;
        if (!Number.isInteger(weeks) || weeks < 1) invalid("Ask for at least 1 week.", { weeks: "min" });
        if (weeks > MAX_WEEKS) invalid(`Ask for ${MAX_WEEKS} weeks or fewer.`, { weeks: "max" });
        const fromWeekId = recentLogWeeks(mockLogBookNow(), weeks)[0]?.id ?? "";
        const hits: (ProjectLogbookMention & { order: string })[] = [];
        for (const entry of logBookEntries().values()) {
          if (!entry.submittedAt || entry.weekId < fromWeekId) continue;
          for (const line of entry.lines) {
            const references = cardReferencesIn(line.text, project.key);
            if (references.length === 0) continue;
            hits.push({ person: personRef(entry.personId), weekId: entry.weekId, lineId: line.id, line: line.text, references, submittedAt: entry.submittedAt, order: entry.submittedAt });
          }
        }
        hits.sort((a, b) => b.weekId.localeCompare(a.weekId) || a.order.localeCompare(b.order) || a.lineId.localeCompare(b.lineId));
        const items = hits.slice(0, MENTION_LIMIT).map(({ order: _order, ...rest }) => rest);
        return { weeks, fromWeekId, items } satisfies ProjectLogbookMentions;
      }),
  };
}

import { schema } from "@big-brain/db";
import { dhakaDayKey, dhakaToUtc, logWeekFor, shiftLogWeek } from "@big-brain/shared";
import type {
  DashboardEntityFilter,
  DashboardLogBookCounts,
  DashboardLogBookRow,
  DashboardMeeting,
  DashboardTeamMember,
  EntityDashboard,
  HomeLogBook,
  HomeSummary,
  Level,
  MeetingSummary,
} from "@big-brain/types";
import { and, count, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../env";
import { apiOrigin, loadPeople } from "../../common/people";
import { isSuperadmin } from "../../common/permissions";
import { requireLevel, requireViewer } from "../../common/session";
import { parseQuery } from "../../common/validate";
import { recentDocuments } from "../documents/service";
import { financeSummary, pendingApprovals } from "../finance/service";
import { logBookGrid, missingWeeksFor, toApiWeek } from "../logbook/service";
import { meetingsForViewer, meetingsInRange } from "../meetings/service";
import { myDueCards, projectHealth } from "../projects/dashboard";
import { homeApprovals } from "./approvals";

// Home (GET /v1/me/home) and the entity dashboard (GET /v1/dashboard), built from each module's services.

const DAY_MS = 86_400_000;

function startOfDhakaDay(nowMs: number): number {
  const [y, m, d] = dhakaDayKey(nowMs).split("-").map(Number) as [number, number, number];
  return dhakaToUtc(y, m, d, 0, 0).getTime();
}

function toDashboardMeeting(m: MeetingSummary): DashboardMeeting {
  const meeting: DashboardMeeting = {
    id: m.id,
    title: m.title,
    start: m.start,
    end: m.end,
    kind: m.kind,
    entityIds: m.entityId ? [m.entityId] : ["solutions", "lab"],
    organizer: m.organizer,
    inviteeCount: m.invitees.length + 1,
  };
  const place = m.place ?? (m.link ? "Online" : null);
  if (place) meeting.place = place;
  if (m.project) meeting.project = { id: m.project.id, name: m.project.name };
  return meeting;
}

const live = (m: MeetingSummary) => m.status !== "cancelled";
const byStart = (a: DashboardMeeting, b: DashboardMeeting) => a.start.localeCompare(b.start);

export const routes = new Hono<AppEnv>();

routes.get("/v1/me/home", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const origin = apiOrigin(c);
  const now = Date.now();
  const todayKey = dhakaDayKey(now);
  const dayStart = startOfDhakaDay(now);

  const week = logWeekFor(now);
  const [cards, meetings, unread, entry, missing, approvals] = await Promise.all([
    myDueCards(db, origin, viewer.id, todayKey),
    meetingsForViewer(db, viewer, dayStart, now + 7 * DAY_MS, { origin }),
    db.select({ n: count() }).from(schema.notifications).where(and(eq(schema.notifications.userId, viewer.id), isNull(schema.notifications.readAt))).get(),
    viewer.logbookExempt
      ? Promise.resolve(undefined)
      : db.select().from(schema.logbookEntries).where(and(eq(schema.logbookEntries.userId, viewer.id), eq(schema.logbookEntries.weekStartOn, week.id))).get(),
    viewer.logbookExempt ? Promise.resolve([]) : missingWeeksFor(db, viewer.id, now),
    homeApprovals(db, viewer, origin, todayKey),
  ]);

  let logBook: HomeLogBook | null = null;
  if (!viewer.logbookExempt) {
    const lines = entry?.bullets ?? [];
    const submitted = entry?.status === "submitted";
    logBook = {
      week: toApiWeek(week),
      state: submitted ? "submitted" : lines.length > 0 ? "draft" : "not_started",
      loggedDays: [...new Set(lines.map((l) => l.day).filter((d): d is string => Boolean(d)))].sort(),
      lineCount: lines.length,
      submittedAt: submitted && entry?.submittedAt ? new Date(entry.submittedAt).toISOString() : null,
      missingWeeks: missing,
    };
  }

  const mine = meetings.filter(live).map(toDashboardMeeting).sort(byStart);
  const summary: HomeSummary = {
    myCards: cards,
    logBook,
    meetingsToday: mine.filter((m) => dhakaDayKey(m.start) === todayKey),
    meetingsUpcoming: mine.filter((m) => dhakaDayKey(m.start) !== todayKey),
    unreadNotifications: unread?.n ?? 0,
    approvals,
  };
  return c.json(summary);
});

const entityQuery = z.object({
  entity: z.enum(["all", "solutions", "lab"], { message: "Entity must be all, solutions or lab." }).default("all"),
});

const LEVEL_ORDER: Record<Level, number> = { superadmin: 0, admin: 1, member: 2 };

function countWeek(rows: DashboardLogBookRow[], weekId: string): DashboardLogBookCounts {
  const counts: DashboardLogBookCounts = { weekId, submitted: 0, late: 0, missing: 0, open: 0, expected: 0 };
  for (const row of rows) {
    const state = row.weeks[weekId];
    if (!state || state === "exempt" || state === "future") continue;
    counts.expected += 1;
    if (state === "submitted") counts.submitted += 1;
    else if (state === "late") counts.late += 1;
    else if (state === "missing") counts.missing += 1;
    else if (state === "open") counts.open += 1;
  }
  return counts;
}

routes.get("/v1/dashboard", async (c) => {
  const viewer = requireLevel(c, "admin", "Only Admins and Superadmins can open the dashboard.");
  const { entity } = parseQuery(c, entityQuery) as { entity: DashboardEntityFilter };
  const db = c.var.db;
  const origin = apiOrigin(c);
  const now = Date.now();
  const superadmin = isSuperadmin(viewer);
  const one = entity === "all" ? undefined : entity;

  const [health, grid, meetings, everyone, finance, approvals, documents] = await Promise.all([
    projectHealth(db, origin, entity, dhakaDayKey(now)),
    logBookGrid(db, 6, entity, { origin, nowMs: now }),
    meetingsInRange(db, startOfDhakaDay(now), now + 7 * DAY_MS, entity, viewer, { origin }),
    loadPeople(db, origin),
    superadmin ? financeSummary(db, entity) : Promise.resolve(null),
    superadmin ? pendingApprovals(db, 50, origin, entity) : Promise.resolve(null),
    superadmin ? recentDocuments(db, origin, 10, one, now - 14 * DAY_MS) : Promise.resolve(null),
  ]);

  const rows: DashboardLogBookRow[] = grid.rows.map((r) => {
    const { entityIds, title: _title, ...person } = r.person;
    return { person, entityIds, weeks: r.states };
  });
  const current = logWeekFor(now);
  const team: DashboardTeamMember[] = [...everyone.values()]
    .filter((p) => p.status !== "deactivated" && (entity === "all" || p.entityIds.includes(entity)))
    .sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || a.name.localeCompare(b.name))
    .map((p) => {
      const member: DashboardTeamMember = {
        person: { id: p.id, name: p.name, role: p.role, ...(p.avatarUrl ? { avatarUrl: p.avatarUrl } : {}) },
        level: p.level,
        entityIds: p.entityIds,
        status: p.status === "invited" ? "invited" : "active",
      };
      if (p.title) member.title = p.title;
      return member;
    });
  const meetingList = meetings.filter(live).map(toDashboardMeeting).sort(byStart);

  const dashboard: EntityDashboard = {
    entity,
    stats: {
      activeProjects: health.projects.length,
      overdueCards: health.overdueCards.length,
      logBook: countWeek(rows, current.id),
      logBookLastWeek: countWeek(rows, shiftLogWeek(current, -1).id),
      meetingsThisWeek: meetingList.length,
      teamCount: team.filter((t) => t.status === "active").length,
    },
    projects: health.projects,
    overdueCards: health.overdueCards,
    logBook: { weeks: grid.weeks, people: rows },
    meetings: meetingList,
    team,
    finance,
    approvals: approvals ? approvals.waiting : null,
    recentDocuments: documents,
  };
  return c.json(dashboard);
});

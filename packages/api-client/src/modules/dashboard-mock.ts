import type { DashboardEntityFilter, DashboardLogBookCounts, DashboardLogBookRow, DashboardProject, DashboardProjectStatus, DashboardTeamMember, EntityDashboard, EntityId, HomeSummary, Person } from "@big-brain/types";
import { dhakaDayKey, shiftLogWeek } from "@big-brain/shared";
import { people, personRef } from "../mock/fixtures";
import { hasLevel, invalid, mockList, requireLevel, viewer } from "../mock/transport";
import { mockHomeApprovals } from "./dashboard-approvals";
import { mockUnreadNotificationCount } from "./notifications";
import { mockProjectsSnapshot, type MockProjectSnapshot } from "./projects";
import type { DashboardApi } from "./dashboard";
import { CURRENT_WEEK, type CardView, TODAY_KEY, byDue, countWeek, funds, homeLogBook, inWindow, invitees, isOpen, isOverdue, liveCards, meetingSeeds, mockLogBookState, mustLog, myCards, pendingRequests, recentDocuments, sixWeeks, toApiWeek, toCard, toMeeting } from "./dashboard-mock-data";

/** Project health from its overdue cards: none is on track, one is at risk, more is behind. */
export function projectStatus(overdueCards: number): DashboardProjectStatus {
  if (overdueCards === 0) return "on_track";
  return overdueCards === 1 ? "at_risk" : "behind";
}

export function toProject(project: MockProjectSnapshot, cards: CardView[]): DashboardProject {
  const own = cards.filter((v) => v.project.id === project.id);
  const overdue = own.filter(isOverdue).length;
  return {
    id: project.id,
    name: project.name,
    entityId: project.entityIds[0] ?? "solutions",
    status: projectStatus(overdue),
    lead: personRef(project.leadIds[0] ?? project.memberIds[0] ?? ""),
    overseer: project.overseerId ? personRef(project.overseerId) : null,
    memberCount: project.memberIds.length,
    openCards: own.filter(isOpen).length,
    overdueCards: overdue,
  };
}

// Builders

export const LEVEL_ORDER: Record<Person["level"], number> = { superadmin: 0, admin: 1, member: 2 };

export function inEntity(entityIds: readonly EntityId[], entity: DashboardEntityFilter): boolean {
  return entity === "all" || entityIds.includes(entity);
}

export function parseEntity(raw: unknown): DashboardEntityFilter {
  if (raw === undefined) return "all";
  if (raw === "all" || raw === "solutions" || raw === "lab") return raw;
  return invalid("Entity must be all, solutions or lab.", { entity: raw });
}

export function buildHome(who: Person, unreadNotifications: number): HomeSummary {
  const mine = meetingSeeds.filter((m) => inWindow(m) && (m.organizerId === who.id || invitees(m).includes(who.id))).map(toMeeting);
  return {
    myCards: myCards(who),
    logBook: homeLogBook(who),
    meetingsToday: mine.filter((m) => dhakaDayKey(m.start) === TODAY_KEY),
    meetingsUpcoming: mine.filter((m) => dhakaDayKey(m.start) !== TODAY_KEY),
    unreadNotifications,
    approvals: mockHomeApprovals(who),
  };
}

export function emptyHome(who: Person): HomeSummary {
  const log = homeLogBook(who);
  return {
    myCards: [],
    logBook: log ? { ...log, state: "not_started", loggedDays: [], lineCount: 0, submittedAt: null, missingWeeks: [] } : null,
    meetingsToday: [],
    meetingsUpcoming: [],
    unreadNotifications: 0,
    approvals: hasLevel("superadmin", who) ? { count: 0, expenseCount: 0, totalPoisha: 0, waiting: [], items: [] } : null,
  };
}

export function buildEntity(who: Person, entity: DashboardEntityFilter): EntityDashboard {
  const superadmin = hasLevel("superadmin", who);
  const projects = mockProjectsSnapshot().filter((p) => p.status === "active" && inEntity(p.entityIds, entity));
  const projectIds = new Set<string>(projects.map((p) => p.id));
  const cards = liveCards().filter((v) => projectIds.has(v.project.id));
  const overdueCards = cards.filter(isOverdue).map(toCard).sort(byDue);

  const weeks = sixWeeks();
  const rows: DashboardLogBookRow[] = mustLog()
    .filter((p) => inEntity(p.entityIds, entity))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => ({
      person: personRef(p.id),
      entityIds: p.entityIds,
      weeks: Object.fromEntries(weeks.map((w) => [w.id, mockLogBookState(p.id, w)])),
    }));

  const meetings = meetingSeeds.filter((m) => inWindow(m) && m.entityIds.some((e) => inEntity([e], entity))).map(toMeeting);

  const team: DashboardTeamMember[] = people
    .filter((p) => p.status !== "deactivated" && inEntity(p.entityIds, entity))
    .sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || a.name.localeCompare(b.name))
    .map((p) => ({
      person: personRef(p.id),
      level: p.level,
      title: p.title,
      entityIds: p.entityIds,
      status: p.status === "invited" ? "invited" : "active",
    }));

  const lastWeek = shiftLogWeek(CURRENT_WEEK, -1);
  return {
    entity,
    stats: {
      activeProjects: projects.length,
      overdueCards: overdueCards.length,
      logBook: countWeek(rows, CURRENT_WEEK.id),
      logBookLastWeek: countWeek(rows, lastWeek.id),
      meetingsThisWeek: meetings.length,
      teamCount: team.filter((t) => t.status === "active").length,
    },
    projects: projects.map((p) => toProject(p, cards)).sort((a, b) => a.name.localeCompare(b.name)),
    overdueCards,
    logBook: { weeks: weeks.map(toApiWeek), people: rows },
    meetings,
    team,
    finance: superadmin ? { funds: funds.filter((f) => inEntity([f.entityId], entity)) } : null,
    approvals: superadmin
      ? pendingRequests.filter((r) => inEntity([r.entityId], entity)).sort((a, b) => a.submittedAt.localeCompare(b.submittedAt))
      : null,
    recentDocuments: superadmin
      ? recentDocuments.filter((d) => inEntity([d.entityId], entity)).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt))
      : null,
  };
}

export function emptyEntity(who: Person, entity: DashboardEntityFilter): EntityDashboard {
  const superadmin = hasLevel("superadmin", who);
  const zero = (weekId: string): DashboardLogBookCounts => ({ weekId, submitted: 0, late: 0, missing: 0, open: 0, expected: 0 });
  return {
    entity,
    stats: {
      activeProjects: 0,
      overdueCards: 0,
      logBook: zero(CURRENT_WEEK.id),
      logBookLastWeek: zero(shiftLogWeek(CURRENT_WEEK, -1).id),
      meetingsThisWeek: 0,
      teamCount: 0,
    },
    projects: [],
    overdueCards: [],
    logBook: { weeks: sixWeeks().map(toApiWeek), people: [] },
    meetings: [],
    team: [],
    finance: superadmin ? { funds: [] } : null,
    approvals: superadmin ? [] : null,
    recentDocuments: superadmin ? [] : null,
  };
}

export const DASHBOARD_FORBIDDEN = "Only Admins and Superadmins can open the dashboard.";

export function mockDashboardApi(): DashboardApi {
  return {
    // The unread count comes from the notifications mock, so Home and the bell always agree.
    home: () =>
      mockList(
        () => buildHome(viewer(), mockUnreadNotificationCount()),
        () => emptyHome(viewer()),
      ),
    entity: (query = {}) =>
      mockList(
        () => {
          requireLevel("admin", DASHBOARD_FORBIDDEN);
          return buildEntity(viewer(), parseEntity(query.entity));
        },
        () => {
          requireLevel("admin", DASHBOARD_FORBIDDEN);
          return emptyEntity(viewer(), parseEntity(query.entity));
        },
      ),
  };
}

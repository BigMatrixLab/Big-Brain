import { homeRoutes } from "@big-brain/shared";

// Paths match `routes` in shared/nav/routes.ts; they are written out here so this file stays free of React and unit-testable.
const PROJECTS = "/projects/";
const MEETINGS = "/meetings/";
const LOG_BOOK_TEAM = "/logbook/team/";
const PEOPLE = "/people/";
const EXPENSE_REQUESTS = "/finance/requests/";

/**
 * Where each Dashboard number links to. The list behind a number is the same list the
 * number counts, narrowed with a query parameter the list page reads (see ../README.md).
 */
export const drilldown = {
  /** Active projects: the Projects list, Active tab. */
  activeProjects: () => `${PROJECTS}?status=active`,
  /** A project's open cards: its board. */
  openCards: (projectId: string) => homeRoutes.board(projectId),
  /** A project's overdue cards: its board, filtered to overdue. */
  overdueCards: (projectId: string) => `${homeRoutes.board(projectId)}&filter=overdue`,
  /** Log Book people in one state for one week (the week starts on a Sunday, YYYY-MM-DD). */
  logBook: (weekId: string, status: "submitted" | "late" | "missing" | "open") =>
    `${LOG_BOOK_TEAM}?week=${encodeURIComponent(weekId)}&status=${status}`,
  /** Meetings today and in the next 7 days. */
  meetings: () => `${MEETINGS}?filter=next7`,
  /** Active people. */
  team: () => `${PEOPLE}?status=active`,
  /** Expense requests waiting for a Superadmin: the Approvals tab. */
  approvals: () => `${EXPENSE_REQUESTS}?tab=approvals`,
};

/** "12 overdue cards, open the list". Names a number's link for screen readers. */
export function linkName(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}, open the list`;
}

import type {
  Notification,
  NotificationFilter,
  NotificationKind,
  NotificationListQuery,
  NotificationPageQuery,
  Page,
  Person,
  ProjectNotice,
} from "@big-brain/types";
import type { Http } from "../http";
import { qs } from "../http";
import { logWeekFor, logWeekNumber } from "@big-brain/shared";
import { hoursFromNow, personRef } from "../mock/fixtures";
import { hasLevel, invalid, mockList, mockWrite, viewer } from "../mock/transport";
import { mockMissingWeeksFor } from "./logbook";

export interface NotificationsApi {
  /** The signed-in person's notifications, newest first. */
  list(query?: NotificationListQuery): Promise<Notification[]>;
  /** How many are unread, for the bell badge. */
  unreadCount(): Promise<number>;
  /** Marks these notifications read. Unknown ids are ignored. */
  markRead(ids: string[]): Promise<void>;
  markAllRead(): Promise<void>;
  /** Marks what is unread about one place read: the card or the channel this app path opens. */
  markLinkRead(link: string): Promise<void>;
  /** Unread ones about cards and chat channels, newest first (at most 300), for the numbers on the Projects list. */
  forProjects(): Promise<ProjectNotice[]>;
  /**
   * One page of the notification centre, newest first, for the Notifications page.
   * `total` is how many match the filter.
   */
  page(query?: NotificationPageQuery): Promise<Page<Notification>>;
  /** Marks these notifications unread again, for Undo. Unknown ids are ignored. */
  markUnread(ids: string[]): Promise<void>;
}

/** Which kinds each filter on the Notifications page shows. "all" and "unread" do not filter by kind. */
export const NOTIFICATION_FILTER_KINDS: Record<Exclude<NotificationFilter, "all" | "unread">, readonly NotificationKind[]> = {
  mentions: ["mention"],
  approvals: ["expense_submitted", "expense_approved", "expense_rejected", "expense_paid", "leave_requested", "leave_decided", "leave_cancelled"],
  logbook: ["logbook_missing"],
};

/** True when a notification belongs under a filter. */
export function matchesNotificationFilter(
  item: Pick<Notification, "kind" | "readAt">,
  filter: NotificationFilter = "all",
): boolean {
  if (filter === "all") return true;
  if (filter === "unread") return item.readAt === null;
  return NOTIFICATION_FILTER_KINDS[filter].includes(item.kind);
}

export const NOTIFICATION_PAGE_SIZE = 20;

// ---------- Mock ----------

export type Draft = Omit<Notification, "id" | "readAt"> & { read?: boolean; minLevel?: Person["level"] };

/** The Friday 10:00 reminder for the latest missing Log Book week, if any. */
function missingLogDrafts(who: Person): Draft[] {
  const latest = mockMissingWeeksFor(who.id).at(-1);
  if (!latest || who.logBookExempt) return [];
  return [
    {
      kind: "logbook_missing",
      title: `Your log for week ${logWeekNumber(latest.weekId)} is missing`,
      body: "Fill it in any time. It will be marked Late.",
      link: `/logbook/?week=${latest.weekId}`,
      createdAt: hoursFromNow(-48.5),
    },
  ];
}

/**
 * Older history, all read: about 25 notifications from one to five weeks ago,
 * plus the Friday reminders for earlier missing Log Book weeks. Gives the
 * Notifications page something to page through.
 */
function olderDrafts(who: Person): Draft[] {
  const reminders: Draft[] = who.logBookExempt
    ? []
    : mockMissingWeeksFor(who.id)
        .slice(0, -1)
        .map((week) => ({
          kind: "logbook_missing" as const,
          title: `Your log for week ${logWeekNumber(week.weekId)} is missing`,
          body: "Fill it in any time. It will be marked Late.",
          link: `/logbook/?week=${week.weekId}`,
          createdAt: logWeekFor(week.start).reminderAt.toISOString(),
        }));
  const daysAgo = (days: number, hours = 0) => hoursFromNow(-(days * 24 + hours));
  const history: Draft[] = [
    { kind: "comment", title: "Farhan Mahmud commented on SCR-37 Fix cursor jump after undo", body: "Looks good, merging after lunch.", link: "/projects/board/?id=prj_scriptor&card=SCR-37", actor: personRef("usr_farhan"), createdAt: daysAgo(7, 2) },
    { kind: "mention", title: "Rafiul Islam mentioned you in #ledger-mobile", body: "Can you take the release notes this time?", link: "/chat/?c=ch_ledger", actor: personRef("usr_rafi"), createdAt: daysAgo(7, 6) },
    { kind: "meeting_changed", title: "Rafiul Islam moved Ledger Mobile planning to 14:00", body: "Sun 8 Nov, Meeting room 2", link: "/meetings/view/?id=mtg_ledger_planning", actor: personRef("usr_rafi"), createdAt: daysAgo(8, 1) },
    { kind: "card_assigned", title: "Rafiul Islam assigned you LGR-15 Sync conflicts when two people edit a voucher", link: "/projects/board/?id=prj_ledger&card=LGR-15", actor: personRef("usr_rafi"), createdAt: daysAgo(8, 5) },
    { kind: "expense_submitted", title: "Nadia Karim sent an expense request for ৳3,450.00", body: "Field visit to Sylhet, Monsoon Sensors", link: "/approvals/?id=exp_201", actor: personRef("usr_nadia"), createdAt: daysAgo(9, 3), minLevel: "superadmin" },
    { kind: "thread_reply", title: "Imran Hossain replied to your thread in #scriptor", link: "/chat/?c=ch_scriptor", actor: personRef("usr_imran"), createdAt: daysAgo(9, 7) },
    { kind: "document_issued", title: "Payslip for October 2026 issued to you", body: "Reference SOL-2026-109", link: "/documents/", actor: personRef("usr_tanvir"), createdAt: daysAgo(10, 2) },
    { kind: "expense_paid", title: "Your expense request for ৳2,750.00 was paid", link: "/finance/requests/?id=exp_169", actor: personRef("usr_tanvir"), createdAt: daysAgo(11, 4) },
    { kind: "mention", title: "Abdul Karim mentioned you in a comment on LGR-12 Scan receipts with the camera", body: "Can you share the receipt photos you tested with?", link: "/projects/board/?id=prj_ledger&card=LGR-12", actor: personRef("usr_karim"), createdAt: daysAgo(12, 1) },
    { kind: "card_due", title: "LGR-9 Chart of accounts import is due tomorrow", link: "/projects/board/?id=prj_ledger&card=LGR-9", createdAt: daysAgo(13, 3) },
    { kind: "meeting_invite", title: "Farhan Mahmud invited you to Scriptor sprint review", body: "Thu 5 Nov, 15:00", link: "/meetings/view/?id=mtg_sprint_review", actor: personRef("usr_farhan"), createdAt: daysAgo(14, 2) },
    { kind: "direct_message", title: "Farhan Mahmud sent you a message", body: "Pairing on the export bug after standup?", link: "/chat/?c=dm_farhan", actor: personRef("usr_farhan"), createdAt: daysAgo(15, 5) },
    { kind: "expense_approved", title: "Tanvir Hasan approved your expense request for ৳2,750.00", link: "/finance/requests/?id=exp_169", actor: personRef("usr_tanvir"), createdAt: daysAgo(16, 2) },
    { kind: "comment", title: "Ayesha Rahman commented on MON-5 Dashboard for live readings", body: "Readings look stable since Tuesday.", link: "/projects/board/?id=prj_monsoon&card=MON-5", actor: personRef("usr_ayesha"), createdAt: daysAgo(17, 6), minLevel: "admin" },
    { kind: "password_reset_requested", title: "Abdul Karim asked for a password reset", link: "/people/view/?id=usr_karim", actor: personRef("usr_karim"), createdAt: daysAgo(18, 1), minLevel: "superadmin" },
    { kind: "card_assigned", title: "Farhan Mahmud assigned you SCR-34 Page size and margins", link: "/projects/board/?id=prj_scriptor&card=SCR-34", actor: personRef("usr_farhan"), createdAt: daysAgo(19, 3) },
    { kind: "mention", title: "Tahmina Akter mentioned you in #bangla-nlp", body: "The tokenizer numbers are in the sheet.", link: "/chat/?c=ch_bangla_nlp", actor: personRef("usr_tahmina"), createdAt: daysAgo(20, 4) },
    { kind: "expense_submitted", title: "Imran Hossain sent an expense request for ৳8,900.00", body: "USB test devices, Scriptor", link: "/approvals/?id=exp_199", actor: personRef("usr_imran"), createdAt: daysAgo(21, 2), minLevel: "superadmin" },
    { kind: "meeting_invite", title: "Tanvir Hasan invited you to Town hall", body: "Sun 1 Nov, 11:00", link: "/meetings/view/?id=mtg_town_hall", actor: personRef("usr_tanvir"), createdAt: daysAgo(22, 5) },
    { kind: "thread_reply", title: "Nadia Karim replied to your thread in #lab-general", link: "/chat/?c=lab-general", actor: personRef("usr_nadia"), createdAt: daysAgo(24, 3) },
    { kind: "expense_rejected", title: "Tanvir Hasan rejected your expense request for ৳12,000.00", body: "Please attach the receipt.", link: "/finance/requests/?id=exp_160", actor: personRef("usr_tanvir"), createdAt: daysAgo(26, 2) },
    { kind: "document_issued", title: "Payslip for September 2026 issued to you", body: "Reference SOL-2026-087", link: "/documents/", actor: personRef("usr_tanvir"), createdAt: daysAgo(28, 2) },
    { kind: "role_changed", title: "Tanvir Hasan gave you Admin permission", link: "/settings/", actor: personRef("usr_tanvir"), createdAt: daysAgo(30, 4), minLevel: "admin" },
    { kind: "two_factor_reminder", title: "Turn on two-step sign-in to protect your account", link: "/settings/security/2fa/", createdAt: daysAgo(32, 1) },
    { kind: "card_due", title: "LGR-10 PIN lock on app open is overdue", link: "/projects/board/?id=prj_ledger&card=LGR-10", createdAt: daysAgo(7, 4) },
  ];
  return [...reminders, ...history].map((draft) => ({ ...draft, read: true }));
}

/**
 * About 15 notifications over the last week, relative to FIXTURE_NOW. Links use the app's routes.
 * Card links point at real cards on the Projects mock's boards, and "assigned you" and "is due"
 * point at cards the fixture Member (Misbah) is assigned to (see notifications-page.test.ts).
 */
export function draftsFor(who: Person): Draft[] {
  const drafts: Draft[] = [
    { kind: "mention", title: "Nadia Karim mentioned you in #lab-general", body: "Can you check the sensor data before the 3 pm call?", link: "/chat/?c=lab-general", actor: personRef("usr_nadia"), createdAt: hoursFromNow(-0.05) },
    { kind: "card_assigned", title: "Farhan Mahmud assigned you SCR-42 Export to PDF", link: "/projects/board/?id=prj_scriptor&card=SCR-42", actor: personRef("usr_farhan"), createdAt: hoursFromNow(-0.6) },
    { kind: "expense_submitted", title: "Ayesha Rahman sent an expense request for ৳12,500.00", body: "Lab reagents, Lab general fund", link: "/approvals/?id=exp_204", actor: personRef("usr_ayesha"), createdAt: hoursFromNow(-1.2), minLevel: "superadmin" },
    { kind: "meeting_soon", title: "Scriptor weekly sync starts at 11:00 AM BST", link: "/meetings/view/?id=mtg_sync", createdAt: hoursFromNow(-1.5) },
    { kind: "comment", title: "Imran Hossain commented on SCR-38 Login rate limit", body: "Pushed a fix, ready for review.", link: "/projects/board/?id=prj_scriptor&card=SCR-38", actor: personRef("usr_imran"), createdAt: hoursFromNow(-3) },
    { kind: "direct_message", title: "Tanvir Hasan sent you a message", body: "Thanks for the update this morning.", link: "/chat/?c=dm_tanvir", actor: personRef("usr_tanvir"), createdAt: hoursFromNow(-5), read: true },
    ...missingLogDrafts(who),
    { kind: "expense_approved", title: "Tanvir Hasan approved your expense request for ৳3,200.00", link: "/finance/requests/?id=exp_198", actor: personRef("usr_tanvir"), createdAt: hoursFromNow(-22) },
    { kind: "meeting_invite", title: "Rafiul Islam invited you to Lab quarterly review", body: "Thu 26 Nov, 3:00 PM BST", link: "/meetings/view/?id=mtg_review", actor: personRef("usr_rafi"), createdAt: hoursFromNow(-26), read: true },
    { kind: "thread_reply", title: "Ayesha Rahman replied to your thread in #scriptor", link: "/chat/?c=scriptor", actor: personRef("usr_ayesha"), createdAt: hoursFromNow(-30), read: true },
    { kind: "document_issued", title: "Experience letter issued to you", body: "Reference SOL-2026-118", link: "/documents/", actor: personRef("usr_sadia"), createdAt: hoursFromNow(-49), read: true },
    { kind: "password_reset_requested", title: "Imran Hossain asked for a password reset", link: "/people/view/?id=usr_imran", actor: personRef("usr_imran"), createdAt: hoursFromNow(-54), read: true, minLevel: "superadmin" },
    { kind: "expense_rejected", title: "Tanvir Hasan rejected your expense request for ৳45,000.00", body: "Please split it by budget head.", link: "/finance/requests/?id=exp_181", actor: personRef("usr_tanvir"), createdAt: hoursFromNow(-74), read: true },
    { kind: "card_due", title: "SCR-35 Onboarding emails is due tomorrow", link: "/projects/board/?id=prj_scriptor&card=SCR-35", createdAt: hoursFromNow(-98), read: true },
    { kind: "expense_paid", title: "Your expense request for ৳1,850.00 was paid", link: "/finance/requests/?id=exp_176", actor: personRef("usr_tanvir"), createdAt: hoursFromNow(-122), read: true },
    { kind: "role_changed", title: "Tanvir Hasan changed your role to Software Developer", link: "/settings/", actor: personRef("usr_tanvir"), createdAt: hoursFromNow(-150), read: true },
    ...olderDrafts(who),
  ];
  return drafts
    .filter((d) => (!d.minLevel || hasLevel(d.minLevel, who)) && d.actor?.id !== who.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Notifications per viewer, so marking read in one mock account does not affect another. */
const store = new Map<string, Notification[]>();

function inbox(): Notification[] {
  const who = viewer();
  let items = store.get(who.id);
  if (!items) {
    items = draftsFor(who).map((draft, i) => {
      const { read, minLevel: _minLevel, ...rest } = draft;
      return { ...rest, id: `ntf_${who.id.slice(4)}_${String(i + 1).padStart(2, "0")}`, readAt: read ? rest.createdAt : null };
    });
    store.set(who.id, items);
  }
  return items;
}

export function mockNotificationsApi(): NotificationsApi {
  return {
    list: (query = {}) =>
      mockList(
        () => inbox().filter((n) => !query.unreadOnly || n.readAt === null),
        () => [],
      ),
    unreadCount: () =>
      mockList(
        () => inbox().filter((n) => n.readAt === null).length,
        () => 0,
      ),
    markRead: (ids) =>
      mockWrite(() => {
        const now = new Date().toISOString();
        for (const n of inbox()) if (ids.includes(n.id) && n.readAt === null) n.readAt = now;
      }),
    markAllRead: () =>
      mockWrite(() => {
        const now = new Date().toISOString();
        for (const n of inbox()) if (n.readAt === null) n.readAt = now;
      }),
    markLinkRead: (link) =>
      mockWrite(() => {
        const now = new Date().toISOString();
        for (const n of inbox()) if (n.readAt === null && (n.link === link || n.link?.startsWith(`${link}&`))) n.readAt = now;
      }),
    forProjects: () =>
      mockList(
        () =>
          inbox().flatMap(({ id, kind, title, link, createdAt, readAt }) =>
            readAt === null && link && /^\/(projects\/board\/|chat\/\?c=)/.test(link) ? [{ id, kind, title, link, createdAt }] : [],
          ),
        () => [],
      ),
    page: (query = {}) =>
      mockList(
        () => {
          const limit = query.limit ?? NOTIFICATION_PAGE_SIZE;
          if (!Number.isInteger(limit) || limit < 1 || limit > 100) invalid("Ask for between 1 and 100 notifications.");
          const offset = query.cursor ? Number(query.cursor) : 0;
          if (!Number.isInteger(offset) || offset < 0) invalid("That page is no longer available. Load the list again.");
          const matching = inbox().filter((n) => matchesNotificationFilter(n, query.filter));
          const items = matching.slice(offset, offset + limit);
          const next = offset + items.length;
          return { items, nextCursor: next < matching.length ? String(next) : null, total: matching.length };
        },
        (): Page<Notification> => ({ items: [], nextCursor: null, total: 0 }),
      ),
    markUnread: (ids) =>
      mockWrite(() => {
        for (const n of inbox()) if (ids.includes(n.id)) n.readAt = null;
      }),
  };
}

/** The mock viewer's unread count, for other mocks that report it (Home). */
export function mockUnreadNotificationCount(): number {
  return inbox().filter((n) => n.readAt === null).length;
}

/** Clears read state, for tests. */
export function resetMockNotifications(): void {
  store.clear();
}

// ---------- HTTP ----------

export function httpNotificationsApi(http: Http): NotificationsApi {
  return {
    list: (query = {}) =>
      http
        .get<Page<Notification>>(`/v1/me/notifications${qs({ filter: query.unreadOnly ? "unread" : undefined, limit: 50 })}`)
        .then((page) => page.items),
    unreadCount: () => http.get<{ count: number }>("/v1/me/notifications/unread-count").then((r) => r.count),
    markRead: (ids) => http.post("/v1/me/notifications/read", { ids }),
    markAllRead: () => http.post("/v1/me/notifications/read", { all: true }),
    markLinkRead: (link) => http.post("/v1/me/notifications/read", { link }),
    forProjects: () => http.get<{ items: ProjectNotice[] }>("/v1/me/notifications/projects").then((r) => r.items),
    page: (query = {}) =>
      http.get(
        `/v1/me/notifications${qs({ filter: query.filter === "all" ? undefined : query.filter, cursor: query.cursor, limit: query.limit })}`,
      ),
    markUnread: (ids) => http.post("/v1/me/notifications/unread", { ids }),
  };
}

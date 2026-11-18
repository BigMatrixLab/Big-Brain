import type { Notification, NotificationListQuery, Person } from "@big-brain/types";
import type { Http } from "../http";
import { qs } from "../http";
import { logWeekNumber } from "@big-brain/shared";
import { hoursFromNow, personRef } from "../mock/fixtures";
import { hasLevel, mockList, mockWrite, viewer } from "../mock/transport";
import { mockMissingWeeksFor } from "./logbook";

export interface NotificationsApi {
  /** The signed-in person's notifications, newest first. */
  list(query?: NotificationListQuery): Promise<Notification[]>;
  /** How many are unread, for the bell badge. */
  unreadCount(): Promise<number>;
  /** Marks these notifications read. Unknown ids are ignored. */
  markRead(ids: string[]): Promise<void>;
  markAllRead(): Promise<void>;
}

// ---------- Mock ----------

type Draft = Omit<Notification, "id" | "readAt"> & { read?: boolean; minLevel?: Person["level"] };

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

/** About 15 notifications over the last week, relative to FIXTURE_NOW. Links use the app's routes. */
function draftsFor(who: Person): Draft[] {
  const drafts: Draft[] = [
    { kind: "mention", title: "Nadia Karim mentioned you in #lab-general", body: "Can you check the sensor data before the 3 pm call?", link: "/chat/?c=lab-general", actor: personRef("usr_nadia"), createdAt: hoursFromNow(-0.05) },
    { kind: "card_assigned", title: "Farhan Mahmud assigned you SCR-42 Export to PDF", link: "/projects/board/?id=prj_scriptor&card=SCR-42", actor: personRef("usr_farhan"), createdAt: hoursFromNow(-0.6) },
    { kind: "expense_submitted", title: "Ayesha Rahman sent an expense request for ৳12,500.00", body: "Lab reagents, Lab general fund", link: "/finance/requests/?id=exp_204", actor: personRef("usr_ayesha"), createdAt: hoursFromNow(-1.2), minLevel: "superadmin" },
    { kind: "meeting_soon", title: "Scriptor weekly sync starts at 11:00", link: "/meetings/view/?id=mtg_sync", createdAt: hoursFromNow(-1.5) },
    { kind: "comment", title: "Imran Hossain commented on SCR-38 Login rate limit", body: "Pushed a fix, ready for review.", link: "/projects/board/?id=prj_scriptor&card=SCR-38", actor: personRef("usr_imran"), createdAt: hoursFromNow(-3) },
    { kind: "direct_message", title: "Tanvir Hasan sent you a message", body: "Thanks for the update this morning.", link: "/chat/?c=dm_tanvir", actor: personRef("usr_tanvir"), createdAt: hoursFromNow(-5), read: true },
    ...missingLogDrafts(who),
    { kind: "expense_approved", title: "Tanvir Hasan approved your expense request for ৳3,200.00", link: "/finance/requests/?id=exp_198", actor: personRef("usr_tanvir"), createdAt: hoursFromNow(-22) },
    { kind: "meeting_invite", title: "Rafiul Islam invited you to Lab quarterly review", body: "Thu 26 Nov, 15:00", link: "/meetings/view/?id=mtg_review", actor: personRef("usr_rafi"), createdAt: hoursFromNow(-26), read: true },
    { kind: "thread_reply", title: "Ayesha Rahman replied to your thread in #scriptor", link: "/chat/?c=scriptor", actor: personRef("usr_ayesha"), createdAt: hoursFromNow(-30), read: true },
    { kind: "document_issued", title: "Experience letter issued to you", body: "Reference SOL-2026-118", link: "/documents/", actor: personRef("usr_sadia"), createdAt: hoursFromNow(-49), read: true },
    { kind: "password_reset_requested", title: "Imran Hossain asked for a password reset", link: "/people/view/?id=usr_imran", actor: personRef("usr_imran"), createdAt: hoursFromNow(-54), read: true, minLevel: "superadmin" },
    { kind: "expense_rejected", title: "Tanvir Hasan rejected your expense request for ৳45,000.00", body: "Please split it by budget head.", link: "/finance/requests/?id=exp_181", actor: personRef("usr_tanvir"), createdAt: hoursFromNow(-74), read: true },
    { kind: "card_due", title: "SCR-35 Onboarding emails is due tomorrow", link: "/projects/board/?id=prj_scriptor&card=SCR-35", createdAt: hoursFromNow(-98), read: true },
    { kind: "expense_paid", title: "Your expense request for ৳1,850.00 was paid", link: "/finance/requests/?id=exp_176", actor: personRef("usr_tanvir"), createdAt: hoursFromNow(-122), read: true },
    { kind: "role_changed", title: "Tanvir Hasan changed your role to Software Developer", link: "/settings/", actor: personRef("usr_tanvir"), createdAt: hoursFromNow(-150), read: true },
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
  };
}

/** Clears read state, for tests. */
export function resetMockNotifications(): void {
  store.clear();
}

// ---------- HTTP ----------

export function httpNotificationsApi(http: Http): NotificationsApi {
  return {
    list: (query = {}) => http.get(`/v1/me/notifications${qs({ unread: query.unreadOnly ? "true" : undefined })}`),
    unreadCount: () => http.get<{ count: number }>("/v1/me/notifications/unread-count").then((r) => r.count),
    markRead: (ids) => http.post("/v1/me/notifications/read", { ids }),
    markAllRead: () => http.post("/v1/me/notifications/read", { all: true }),
  };
}

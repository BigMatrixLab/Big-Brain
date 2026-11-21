import type { LucideIcon } from "lucide-react";
import {
  Bell,
  BookOpen,
  Calendar,
  FolderKanban,
  History,
  House,
  LayoutDashboard,
  MessageSquare,
  Settings,
  Users,
  Wallet,
} from "lucide-react";
import type { Level, Person } from "@big-brain/types";
import { hasLevel } from "@/shared/session/viewer";

/** Every page's route, in one place. Record pages take their id from the query string (decision 0004). */
export const routes = {
  home: "/",
  dashboard: "/dashboard/",
  projects: "/projects/",
  project: (id: string) => `/projects/view/?id=${encodeURIComponent(id)}`,
  board: (id: string, card?: string) => `/projects/board/?id=${encodeURIComponent(id)}${card ? `&card=${encodeURIComponent(card)}` : ""}`,
  chat: (channel?: string) => (channel ? `/chat/?c=${encodeURIComponent(channel)}` : "/chat/"),
  /** A voice room: a channel's or DM's conversation id, or a lounge id ("lng_..."). */
  voice: (roomId: string) => `/voice/?room=${encodeURIComponent(roomId)}`,
  meetings: "/meetings/",
  meeting: (id: string) => `/meetings/view/?id=${encodeURIComponent(id)}`,
  logBook: "/logbook/",
  logBookTeam: "/logbook/team/",
  logBookPerson: (personId: string) => `/logbook/?person=${encodeURIComponent(personId)}`,
  finance: "/finance/",
  fund: (id: string) => `/finance/fund/?id=${encodeURIComponent(id)}`,
  expenseRequests: "/finance/requests/",
  expenseRequest: (id: string) => `/finance/requests/?id=${encodeURIComponent(id)}`,
  salary: "/finance/salary/",
  payroll: (month?: string) => (month ? `/finance/payroll/?month=${encodeURIComponent(month)}` : "/finance/payroll/"),
  financeDocuments: "/finance/documents/",
  /** Print view of a fund sheet or the overview, outside the app shell. `print` opens the print dialog. */
  financePrint: (target: { fundId: string } | { entity: string; tag: string; status: string }, print = false) => {
    const query = new URLSearchParams("fundId" in target ? { kind: "fund", id: target.fundId } : { kind: "overview", entity: target.entity, tag: target.tag, status: target.status });
    if (print) query.set("print", "1");
    return `/finance-print/?${query.toString()}`;
  },
  /** My own documents live on my profile: Settings, Documents. */
  myDocuments: "/settings/?tab=documents",
  /** A person's Documents tab. `doc` opens one document in the sheet. */
  personDocuments: (id: string, doc?: string) =>
    `/people/view/?id=${encodeURIComponent(id)}&tab=documents${doc ? `&doc=${encodeURIComponent(doc)}` : ""}`,
  /** The issue flow: for a person (their Documents tab), from an invite, or continuing a draft. */
  issueDocument: (opts: { person?: string; draft?: string; invite?: boolean } = {}) => {
    const query = new URLSearchParams();
    if (opts.person) query.set("person", opts.person);
    if (opts.draft) query.set("draft", opts.draft);
    if (opts.invite) query.set("invite", "1");
    const text = query.toString();
    return `/people/issue/${text ? `?${text}` : ""}`;
  },
  verify: (ref: string) => `/verify/?ref=${encodeURIComponent(ref)}`,
  notifications: "/notifications/",
  settings: (tab?: string) => (tab ? `/settings/?tab=${encodeURIComponent(tab)}` : "/settings/"),
  setup2fa: "/settings/security/2fa/",
  people: "/people/",
  person: (id: string) => `/people/view/?id=${encodeURIComponent(id)}`,
  roles: "/people/roles/",
  audit: "/audit/",
  signIn: "/sign-in/",
  verify2fa: "/sign-in/verify/",
  forgotPassword: "/forgot-password/",
  resetPassword: "/reset-password/",
  invite: "/invite/",
  noAccess: "/no-access/",
  offline: "/offline/",
  installGuide: "/install/",
  devComponents: "/dev/components/",
} as const;

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Lowest level that sees the item. */
  minLevel?: Level;
  /** Hide for people exempt from the Log Book (the CEO). */
  hideIfLogBookExempt?: boolean;
  /** Extra path prefixes that mark this item as current. */
  match?: string[];
}

/** Main navigation, in sidebar order. Hide what a person may not open; the API still enforces it. */
export const mainNav: NavItem[] = [
  { label: "Home", href: routes.home, icon: House },
  { label: "Dashboard", href: routes.dashboard, icon: LayoutDashboard, minLevel: "admin" },
  { label: "Projects", href: routes.projects, icon: FolderKanban },
  { label: "Chat", href: routes.chat(), icon: MessageSquare },
  { label: "Meetings", href: routes.meetings, icon: Calendar },
  { label: "Log Book", href: routes.logBook, icon: BookOpen, match: ["/logbook/"] },
  { label: "Finance", href: routes.finance, icon: Wallet, match: ["/finance/"] },
  { label: "People", href: routes.people, icon: Users, minLevel: "admin", match: ["/people/"] },
  { label: "Audit log", href: routes.audit, icon: History, minLevel: "superadmin" },
];

export const secondaryNav: NavItem[] = [
  { label: "Notifications", href: routes.notifications, icon: Bell },
  { label: "Settings", href: routes.settings(), icon: Settings, match: ["/settings/"] },
];

/** Where Finance and Log Book should land for this person. */
export function navFor(person: Person): NavItem[] {
  return mainNav
    .filter((item) => !item.minLevel || hasLevel(person, item.minLevel))
    .map((item) => {
      if (item.label === "Finance" && !hasLevel(person, "superadmin")) return { ...item, href: routes.expenseRequests };
      if (item.label === "Log Book" && person.logBookExempt) return { ...item, href: routes.logBookTeam };
      return item;
    })
    .filter((item) => !(item.label === "Log Book" && person.logBookExempt && !hasLevel(person, "admin")));
}

/** True when `pathname` belongs to the nav item. */
export function isCurrent(item: NavItem, pathname: string): boolean {
  const path = pathname.endsWith("/") ? pathname : `${pathname}/`;
  const base = item.href.split("?")[0] ?? item.href;
  if (base === "/") return path === "/";
  return path.startsWith(base) || (item.match ?? []).some((prefix) => path.startsWith(prefix));
}

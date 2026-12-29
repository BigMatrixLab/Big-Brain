import type { LucideIcon } from "lucide-react";
import {
  Bell,
  BookOpen,
  Calendar,
  CalendarCheck,
  FileText,
  FolderGit2,
  FolderKanban,
  History,
  House,
  LayoutDashboard,
  ListChecks,
  MessageSquare,
  PiggyBank,
  Settings,
  Users,
  Wallet,
} from "lucide-react";
import { canUseGitOrganizer, homeRoutes } from "@big-brain/shared";
import type { Level, Person } from "@big-brain/types";
import { hasLevel } from "@/shared/session/viewer";

/** Every page's route, in one place. Record pages take their id from the query string (decision 0004). */
export const routes = {
  home: "/",
  dashboard: "/dashboard/",
  projects: "/projects/",
  project: homeRoutes.project,
  board: homeRoutes.board,
  chat: homeRoutes.chat,
  /** A voice room: a channel's or DM's conversation id, or a lounge id ("lng_..."). */
  // Voice channels and calls open inside Chat; /voice/?room= still redirects there for older links.
  voice: (roomId: string) => `/chat/?v=${encodeURIComponent(roomId)}`,
  meetings: "/meetings/",
  meeting: homeRoutes.meeting,
  logBook: "/logbook/",
  logBookTeam: "/logbook/team/",
  leave: "/leave/",
  leaveRequest: (id: string, tab?: string) => `/leave/?${tab ? `tab=${encodeURIComponent(tab)}&` : ""}request=${encodeURIComponent(id)}`,
  logBookPerson: (personId: string) => `/logbook/?person=${encodeURIComponent(personId)}`,
  finance: "/finance/",
  fund: homeRoutes.fund,
  /** Superadmins: everything waiting for a decision or a payment (expense requests, leave and document requests). */
  approvals: "/approvals/",
  approvalsTab: (tab: "approve" | "pay" | "leave" | "documents" | "history") => (tab === "approve" ? "/approvals/" : `/approvals/?tab=${tab}`),
  /** An expense request, open on the Approvals page. */
  approvalExpense: (id: string) => `/approvals/?id=${encodeURIComponent(id)}`,
  /** A leave request, open on the Approvals page's Leave tab. */
  approvalLeave: (id: string) => `/approvals/?tab=leave&request=${encodeURIComponent(id)}`,
  expenseRequests: "/finance/requests/",
  expenseRequest: (id: string) => `/finance/requests/?id=${encodeURIComponent(id)}`,
  salary: "/finance/salary/",
  fundTracker: "/fund-tracker/",
  gitOrganizer: "/git-organizer/",
  gitProject: (id: string) => `/git-organizer/?project=${encodeURIComponent(id)}`,
  /** A funding call's card, open in the Fund tracker. */
  fundCall: homeRoutes.fundCall,
  documents: "/documents/",
  /** Admins and Superadmins: /documents/ is the Hub. Members get My documents there. */
  documentHub: "/documents/",
  issueDocument: "/documents/issue/",
  verify: (ref: string) => `/verify/?ref=${encodeURIComponent(ref)}`,
  notifications: "/notifications/",
  settings: (tab?: string) => (tab ? `/settings/?tab=${encodeURIComponent(tab)}` : "/settings/"),
  setup2fa: "/settings/security/2fa/",
  people: "/people/",
  person: homeRoutes.person,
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
  /** The last step of opening a new account: turn notifications on. */
  welcome: "/welcome/",
  devComponents: "/dev/components/",
} as const;

/** Sidebar group names. Standard shows them as section labels; FUI keeps one flat list. */
export type NavSection = "Workspace" | "Operations" | "Admin" | "Account";

export interface NavItem {
  label: string;
  /** A shorter name where space is tight (the phone tab bar). Defaults to `label`. */
  shortLabel?: string;
  href: string;
  icon: LucideIcon;
  /** The sidebar group the item sits in. */
  section?: NavSection;
  /** Lowest level that sees the item. */
  minLevel?: Level;
  /** Hide for people exempt from the Log Book (the CEO). */
  hideIfLogBookExempt?: boolean;
  /** Extra path prefixes that mark this item as current. */
  match?: string[];
}

/** Main navigation, in sidebar order. Hide what a person may not open; the API still enforces it. */
export const mainNav: NavItem[] = [
  { label: "Home", href: routes.home, icon: House, section: "Workspace" },
  { label: "Dashboard", href: routes.dashboard, icon: LayoutDashboard, minLevel: "admin", section: "Workspace" },
  { label: "Approvals", href: routes.approvals, icon: ListChecks, minLevel: "superadmin", match: ["/approvals/"], section: "Workspace" },
  { label: "Projects", href: routes.projects, icon: FolderKanban, section: "Workspace" },
  { label: "Communications", shortLabel: "Chat", href: routes.chat(), icon: MessageSquare, section: "Workspace" },
  { label: "Meetings", href: routes.meetings, icon: Calendar, section: "Workspace" },
  { label: "Log Book", href: routes.logBook, icon: BookOpen, match: ["/logbook/"], section: "Operations" },
  { label: "Leave Request", href: routes.leave, icon: CalendarCheck, match: ["/leave/"], section: "Operations" },
  { label: "Finance", href: routes.finance, icon: Wallet, match: ["/finance/"], section: "Operations" },
  // Superadmins, and the people a Superadmin gives it to (see navFor).
  { label: "Fund tracker", href: routes.fundTracker, icon: PiggyBank, match: ["/fund-tracker/"], section: "Operations" },
  { label: "Documents", href: routes.documents, icon: FileText, match: ["/documents/"], section: "Operations" },
  // Admins, Superadmins and the people a Superadmin gives it to; a Superadmin can take it from anyone (see navFor).
  { label: "Git Organizer", href: routes.gitOrganizer, icon: FolderGit2, section: "Operations" },
  { label: "People", href: routes.people, icon: Users, minLevel: "admin", match: ["/people/"], section: "Admin" },
  { label: "Audit log", href: routes.audit, icon: History, minLevel: "superadmin", section: "Admin" },
];

export const secondaryNav: NavItem[] = [
  { label: "Notifications", href: routes.notifications, icon: Bell, section: "Account" },
  { label: "Settings", href: routes.settings(), icon: Settings, match: ["/settings/"], section: "Account" },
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
    .filter((item) => !(item.label === "Log Book" && person.logBookExempt && !hasLevel(person, "admin")))
    .filter((item) => item.label !== "Fund tracker" || canUseFundTracker(person))
    .filter((item) => item.label !== "Git Organizer" || canUseGitOrganizerPage(person));
}

/** Superadmins, and anyone a Superadmin gave the Fund tracker to. The API checks it again on every call. */
export function canUseFundTracker(person: Person): boolean {
  return hasLevel(person, "superadmin") || person.fundTrackerAccess === true;
}

/** Whether this person has the Git Organizer. The API checks it again on every call. */
export function canUseGitOrganizerPage(person: Person): boolean {
  return canUseGitOrganizer(person.level, person.gitOrganizerAccess);
}

/** True when `pathname` belongs to the nav item. */
export function isCurrent(item: NavItem, pathname: string): boolean {
  const path = pathname.endsWith("/") ? pathname : `${pathname}/`;
  const base = item.href.split("?")[0] ?? item.href;
  if (base === "/") return path === "/";
  return path.startsWith(base) || (item.match ?? []).some((prefix) => path.startsWith(prefix));
}

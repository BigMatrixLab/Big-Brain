"use client";

import {
  Archive,
  Banknote,
  Bell,
  BookOpen,
  Calendar,
  CalendarCheck,
  CalendarDays,
  Cog,
  ClipboardCheck,
  FileText,
  FolderOpen,
  History,
  LayoutDashboard,
  LayoutGrid,
  Library,
  Mic,
  Monitor,
  PiggyBank,
  ReceiptText,
  Shield,
  Stamp,
  SunMoon,
  User,
  Users,
  Wallet,
} from "lucide-react";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { SETTINGS_SECTIONS, sectionVisible } from "@/modules/settings/lib/sections";
import { useEntityFilter } from "./entity-filter";
import { PanelGroup, useCurrentHref, type PanelLinkItem } from "./panel-links";

/** A plain list of links where the most specific match is current. */
function LinkList({ items, label }: { items: PanelLinkItem[]; label?: string }) {
  const current = useCurrentHref(items);
  return <PanelGroup items={items} label={label} current={current} />;
}

export function HomeSection() {
  const { viewer, can } = useViewer();
  const items: PanelLinkItem[] = [
    ...(viewer.logBookExempt ? [] : [{ label: "This week's log", href: routes.logBook, icon: BookOpen }]),
    { label: "Upcoming meetings", href: routes.meetings, icon: Calendar },
    { label: "Expense requests", href: routes.expenseRequests, icon: ReceiptText },
    ...(can("superadmin") ? [{ label: "Approvals", href: `${routes.expenseRequests}?tab=approvals`, icon: ReceiptText }] : []),
    { label: "Notifications", href: routes.notifications, icon: Bell },
  ];
  return <LinkList label="Shortcuts" items={items} />;
}

export function DashboardSection() {
  const { can } = useViewer();
  const items: PanelLinkItem[] = [
    { label: "Overview", href: routes.dashboard, icon: LayoutDashboard },
    { label: "Team Log Book", href: routes.logBookTeam, icon: LayoutGrid },
    ...(can("superadmin") ? [{ label: "Finance", href: routes.finance, icon: Wallet }] : []),
    { label: "People", href: routes.people, icon: Users },
  ];
  return <LinkList items={items} />;
}

export function MeetingsSection() {
  const items: PanelLinkItem[] = [
    { label: "Upcoming", href: routes.meetings, icon: Calendar },
    { label: "Past", href: `${routes.meetings}?view=past`, icon: History },
  ];
  return <LinkList items={items} />;
}

/** Leave: your own leave and the calendar; Superadmins also get requests and settings. */
export function LeaveSection() {
  const { can } = useViewer();
  const items: PanelLinkItem[] = [
    { label: "My leave", href: routes.leave, icon: CalendarCheck },
    { label: "Calendar", href: `${routes.leave}?tab=calendar`, icon: CalendarDays },
    ...(can("superadmin")
      ? [
          { label: "Requests", href: `${routes.leave}?tab=requests`, icon: ClipboardCheck },
          { label: "Settings", href: `${routes.leave}?tab=settings`, icon: Cog },
        ]
      : []),
  ];
  return <LinkList items={items} />;
}

export function LogBookSection() {
  const { viewer, can } = useViewer();
  const items: PanelLinkItem[] = [
    ...(viewer.logBookExempt ? [] : [{ label: "This week", href: routes.logBook, icon: BookOpen }]),
    ...(can("admin") ? [{ label: "Team grid", href: routes.logBookTeam, icon: LayoutGrid }] : []),
  ];
  return <LinkList items={items} />;
}

export function FinanceSection() {
  const { can } = useViewer();
  const superadmin = can("superadmin");
  const items: PanelLinkItem[] = [
    ...(superadmin ? [{ label: "Overview", href: routes.finance, icon: Wallet }] : []),
    { label: "Expense requests", href: routes.expenseRequests, icon: ReceiptText },
    ...(superadmin ? [{ label: "Approvals", href: `${routes.expenseRequests}?tab=approvals`, icon: Stamp }] : []),
    { label: "My salary", href: routes.salary, icon: Banknote },
  ];
  return (
    <>
      <LinkList items={items} />
      {superadmin ? <FundList /> : null}
    </>
  );
}

/** Superadmin: each fund with its balance. Loaded once while Finance is open (an audited view). */
function FundList() {
  const { entity } = useEntityFilter();
  const funds = useResource(() => api.finance.funds({ entity }), [entity]);
  const items: PanelLinkItem[] =
    funds.status === "ready"
      ? funds.data.map((fund) => ({ label: fund.name, href: routes.fund(fund.id), icon: PiggyBank }))
      : [];
  const current = useCurrentHref(items);
  if (funds.status !== "ready") return null;
  return <PanelGroup label="Funds" items={items} current={current} />;
}

export function DocumentsSection() {
  const { can } = useViewer();
  const items: PanelLinkItem[] = [
    { label: "My documents", href: routes.documents, icon: FileText },
    ...(can("admin")
      ? [
          { label: "Document Hub", href: routes.documentHub, icon: FolderOpen },
          { label: "Issue a document", href: routes.issueDocument, icon: Stamp },
        ]
      : []),
  ];
  return <LinkList items={items} />;
}

export function PeopleSection() {
  const { can } = useViewer();
  const items: PanelLinkItem[] = [
    { label: "Everyone", href: routes.people, icon: Users },
    ...(can("superadmin") ? [{ label: "Roles", href: routes.roles, icon: Shield }] : []),
  ];
  return <LinkList items={items} />;
}

const SETTINGS_ICONS = { profile: User, appearance: SunMoon, notifications: Bell, voice: Mic, sessions: Monitor, security: Shield, library: Library, storage: Archive } as const;

export function SettingsSection() {
  const { can } = useViewer();
  const items: PanelLinkItem[] = SETTINGS_SECTIONS.filter((section) => sectionVisible(section, can)).map((section, i) => ({
    label: section.label,
    // The first section is the page's default, so it is the plain address.
    href: i === 0 ? routes.settings() : routes.settings(section.id),
    icon: SETTINGS_ICONS[section.id],
  }));
  return <LinkList items={items} />;
}

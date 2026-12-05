"use client";

import { BookOpen, Calendar, CalendarCheck, FileText, FolderKanban, History, ShieldCheck, User, Wallet } from "lucide-react";
import { ApiError } from "@big-brain/api-client";
import type { ProfileTab } from "@big-brain/types";
import { Tabs, type TabItem } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useQueryParams } from "@/shared/nav/use-query-params";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { PageHeader } from "@/shell/page-header";
import { AccountTab } from "../components/profile/account-tab";
import { DocumentsTab } from "../components/profile/documents-tab";
import { LeaveTab } from "../components/profile/leave-tab";
import { LogBookTab } from "../components/profile/logbook-tab";
import { MeetingsTab } from "../components/profile/meetings-tab";
import { MoneyTab } from "../components/profile/money-tab";
import { OverviewTab } from "../components/profile/overview-tab";
import { PersonError, PersonSkeleton } from "../components/profile/profile-parts";
import { StatusBanner } from "../components/profile/status-banner";
import { TimelineTab } from "../components/profile/timeline-tab";
import { WorkTab } from "../components/profile/work-tab";
import { shortName } from "../lib/labels";

const TAB_ITEMS: Record<"overview" | ProfileTab, TabItem> = {
  overview: { id: "overview", label: "Overview", icon: User },
  work: { id: "work", label: "Work", icon: FolderKanban },
  meetings: { id: "meetings", label: "Meetings", icon: Calendar },
  logbook: { id: "logbook", label: "Log Book", icon: BookOpen },
  leave: { id: "leave", label: "Leave", icon: CalendarCheck },
  money: { id: "money", label: "Money", icon: Wallet },
  documents: { id: "documents", label: "Documents", icon: FileText },
  account: { id: "account", label: "Account", icon: ShieldCheck },
  activity: { id: "activity", label: "Activity", icon: History },
};

/** A person's page. Anyone the API lets open it gets the Overview plus the tabs the API lists for them. */
export default function PersonPage() {
  const [params, setParams] = useQueryParams();
  const id = params.get("id") ?? "";
  const { can, viewer } = useViewer();
  const canSeePeople = can("admin");
  const profile = useResource(
    () => (id ? api.people.profile(id) : Promise.reject(new ApiError("not_found", "No person was chosen. Open someone from the People list.", 404))),
    [id],
  );

  if (profile.status === "loading") return <PersonSkeleton canSeePeople={canSeePeople} />;
  if (profile.status === "error") return <PersonError error={profile.error} onRetry={profile.reload} canSeePeople={canSeePeople} />;

  const data = profile.data;
  const person = data.person;
  const first = shortName(person.name);
  const requested = params.get("tab");
  const tab: "overview" | ProfileTab = data.tabs.find((t) => t === requested) ?? "overview";
  const open = (next: string) => setParams({ tab: next === "overview" ? null : next });

  return (
    <div className="bb-cq">
      <PageHeader title={person.name} breadcrumbs={canSeePeople ? [{ label: "People", href: routes.people }] : undefined} description={person.title ?? person.role.name} />
      <StatusBanner person={person} scheduled={data.scheduledDeactivation} canAct={can("superadmin") && person.id !== viewer.id} onChanged={profile.reload} />
      <Tabs label="Person sections" value={tab} onValueChange={open} items={[TAB_ITEMS.overview, ...data.tabs.map((t) => TAB_ITEMS[t])]} className="mb-4" panelClassName="flex flex-col gap-5">
        {tab === "overview" ? <OverviewTab profile={data} onChanged={profile.reload} onOpenTab={open} /> : null}
        {tab === "work" ? <WorkTab personId={person.id} first={first} /> : null}
        {tab === "meetings" ? <MeetingsTab personId={person.id} first={first} /> : null}
        {tab === "logbook" ? <LogBookTab personId={person.id} first={first} /> : null}
        {tab === "leave" ? <LeaveTab personId={person.id} first={first} /> : null}
        {tab === "money" ? <MoneyTab personId={person.id} first={first} /> : null}
        {tab === "documents" ? <DocumentsTab personId={person.id} first={first} /> : null}
        {tab === "account" ? <AccountTab personId={person.id} onProfileChanged={profile.reload} /> : null}
        {tab === "activity" ? <TimelineTab personId={person.id} first={first} /> : null}
      </Tabs>
    </div>
  );
}

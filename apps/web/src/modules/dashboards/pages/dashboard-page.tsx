"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlarmClock,
  BookOpen,
  Calendar,
  CircleAlert,
  CircleCheck,
  FolderKanban,
  ReceiptText,
  Users,
  Wallet,
} from "lucide-react";
import type {
  DashboardCard,
  DashboardDocument,
  DashboardExpenseRequest,
  DashboardFund,
  DashboardProject,
  DashboardTeamMember,
  EntityDashboard,
} from "@big-brain/types";
import { formatDate, logWeekNumber } from "@big-brain/shared";
import {
  Avatar,
  AvatarStack,
  DocumentList,
  DonutChart,
  EmptyState,
  ExpenseRequest,
  FundSummary,
  LoadingRegion,
  Matrix,
  Panel,
  RoleBadge,
  RoleName,
  Skeleton,
  SkeletonItem,
  StackedBar,
  StatCard,
  StatusTag,
  Table,
  type DocumentItem,
  type ExpenseRequestData,
  type TableColumn,
} from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { useEntityFilter, type EntityFilter } from "@/shell/entity-filter";
import { PageHeader } from "@/shell/page-header";
import { PageError, RequireLevel } from "@/shell/states";
import { useClientLinkClick } from "../components/client-links";
import { DueTag, EntityTags, MeetingSchedule, ProjectStatusTag, ROW_LINK, ViewAllLink } from "../components/pieces";
import { ENTITY_NAME, lateMissingText, matrixWeeks, percent, plural } from "../lib/dashboard-format";

/** Entity dashboard (HANDOFF.md page 7). Admins and Superadmins; finance parts for Superadmins only. */
export default function DashboardPage() {
  return (
    <RequireLevel level="admin">
      <EntityDashboardView />
    </RequireLevel>
  );
}

function scopeName(entity: EntityFilter): string {
  return entity === "all" ? "Solutions and Lab" : ENTITY_NAME[entity];
}

function EntityDashboardView() {
  const { entity } = useEntityFilter();
  const [now] = useState(() => Date.now());
  const dashboard = useResource(() => api.dashboard.entity({ entity }), [entity]);
  const onClick = useClientLinkClick();
  const week = dashboard.status === "ready" ? logWeekNumber(dashboard.data.stats.logBook.weekId) : null;

  return (
    <div onClick={onClick}>
      <PageHeader
        title="Dashboard"
        description={`${scopeName(entity)} · ${week ? `Week ${week}, ` : ""}${formatDate(now)}`}
      />
      {dashboard.status === "loading" ? (
        <DashboardSkeleton />
      ) : dashboard.status === "error" ? (
        <PageError error={dashboard.error} onRetry={dashboard.reload} title="Could not load the dashboard" />
      ) : (
        <DashboardBody data={dashboard.data} now={now} />
      )}
    </div>
  );
}

function Section({ id, title, actions, children }: { id: string; title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex min-w-0 scroll-mt-20 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${id}-title`} className="bb-section m-0">
          {title}
        </h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

function DashboardBody({ data, now }: { data: EntityDashboard; now: number }) {
  const scope = scopeName(data.entity);
  return (
    <div className="flex flex-col gap-8">
      <Stats data={data} />
      <Glance data={data} />
      <Section id="projects" title="Active projects" actions={<ViewAllLink href={routes.projects} label="View all projects" />}>
        <ProjectsTable projects={data.projects} scope={scope} />
      </Section>
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2">
          <Section id="overdue-cards" title="Overdue cards">
            <OverdueTable cards={data.overdueCards} scope={scope} now={now} />
          </Section>
        </div>
        <TeamPanel team={data.team} scope={scope} />
      </div>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <LogBookPanel data={data} />
        <Panel
          id="meetings"
          className="scroll-mt-20"
          title="Meetings"
          headingLevel={2}
          icon={Calendar}
          meta="Next 7 days"
          actions={<ViewAllLink href={routes.meetings} label="View all meetings" />}
        >
          {data.meetings.length === 0 ? (
            <EmptyState icon={Calendar} title="No meetings this week">
              Meetings in {scope} for the next 7 days show up here.
            </EmptyState>
          ) : (
            <MeetingSchedule meetings={data.meetings} showEntity={data.entity === "all"} now={now} />
          )}
        </Panel>
      </div>
      {data.finance ? <FinanceSection data={data} /> : null}
    </div>
  );
}

const LOG_SERIES = [
  { id: "submitted", label: "Submitted", tone: "success" },
  { id: "late", label: "Late", tone: "attention" },
  { id: "missing", label: "Missing", tone: "danger" },
  { id: "open", label: "Open", tone: "muted" },
] as const;

/** Two charts under the numbers: projects by health, and the Log Book this week against last week. */
function Glance({ data }: { data: EntityDashboard }) {
  const { stats } = data;
  const count = (status: DashboardProject["status"]) => data.projects.filter((p) => p.status === status).length;
  const logRow = (id: string, label: string, c: EntityDashboard["stats"]["logBook"]) => ({
    id,
    label,
    values: [c.submitted, c.late, c.missing, c.open],
    total: c.expected,
  });
  return (
    <section aria-label="At a glance" className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
      <DonutChart
        title="Projects by status"
        data={[
          { id: "on_track", label: "On track", value: count("on_track"), tone: "success" },
          { id: "at_risk", label: "At risk", value: count("at_risk"), tone: "attention" },
          { id: "behind", label: "Behind", value: count("behind"), tone: "danger" },
        ]}
        centerLabel="projects"
        size={150}
        empty={<span className="bb-muted">No active projects yet.</span>}
      />
      <StackedBar
        title="Log Book, people"
        series={LOG_SERIES}
        rows={[logRow("this", "This week", stats.logBook), logRow("last", "Last week", stats.logBookLastWeek)]}
        empty={<span className="bb-muted">Nobody has to log yet.</span>}
      />
    </section>
  );
}

function Stats({ data }: { data: EntityDashboard }) {
  const { stats } = data;
  const behind = data.projects.filter((p) => p.status !== "on_track").length;
  const invited = data.team.filter((t) => t.status === "invited").length;
  const lastWeek = lateMissingText(stats.logBookLastWeek);
  const projectsWithOverdue = new Set(data.overdueCards.map((c) => c.project.id)).size;
  return (
    <section aria-label="Summary" className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
      <StatCard
        label="Active projects"
        value={stats.activeProjects}
        icon={FolderKanban}
        href="#projects"
        footer={
          stats.activeProjects === 0 ? (
            <span className="bb-muted">None yet</span>
          ) : behind > 0 ? (
            <StatusTag tone="amber" icon={CircleAlert}>
              {behind} need attention
            </StatusTag>
          ) : (
            <StatusTag tone="done" icon={CircleCheck}>
              All on track
            </StatusTag>
          )
        }
      />
      <StatCard
        label="Overdue cards"
        value={stats.overdueCards}
        icon={AlarmClock}
        tone={stats.overdueCards > 0 ? "danger" : "success"}
        href="#overdue-cards"
        footer={
          <span className="bb-muted">
            {stats.overdueCards > 0 ? `In ${plural(projectsWithOverdue, "project")}` : "Everything on time"}
          </span>
        }
      />
      <StatCard
        label="Log Book this week"
        value={stats.logBook.submitted}
        of={`/ ${stats.logBook.expected}`}
        icon={BookOpen}
        tone="accent"
        href={routes.logBookTeam}
        progress={percent(stats.logBook.submitted, stats.logBook.expected)}
        footer={
          lastWeek ? (
            <>
              <span className="bb-sr">Last week: {lastWeek}</span>
              <span aria-hidden className="contents">
                {stats.logBookLastWeek.missing > 0 ? (
                  <StatusTag status="missing">{stats.logBookLastWeek.missing} missing</StatusTag>
                ) : null}
                {stats.logBookLastWeek.late > 0 ? <StatusTag status="late">{stats.logBookLastWeek.late} late</StatusTag> : null}
                <span className="bb-muted">last week</span>
              </span>
            </>
          ) : (
            <span className="bb-muted">Submitted, due Thu 11:59 PM</span>
          )
        }
      />
      <StatCard
        label="Meetings"
        value={stats.meetingsThisWeek}
        icon={Calendar}
        tone="attention"
        href="#meetings"
        footer={<span className="bb-muted">Next 7 days</span>}
      />
      <StatCard
        label="Team"
        value={stats.teamCount}
        icon={Users}
        tone="muted"
        href={routes.people}
        footer={<span className="bb-muted">{invited > 0 ? `Active, ${invited} invited` : "Active people"}</span>}
      />
    </section>
  );
}

function PersonCell({ person }: { person: DashboardProject["lead"] }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <Avatar name={person.name} color={person.role.color} src={person.avatarUrl} size="sm" />
      <RoleName name={person.name} color={person.role.color} className="truncate" />
    </span>
  );
}

const STATUS_ORDER: Record<DashboardProject["status"], number> = { behind: 0, at_risk: 1, on_track: 2 };

function ProjectsTable({ projects, scope }: { projects: DashboardProject[]; scope: string }) {
  const router = useRouter();
  const columns: TableColumn<DashboardProject>[] = [
    {
      id: "name",
      header: "Project",
      sortValue: (p) => p.name,
      cell: (p) => (
        <span className="flex flex-wrap items-center gap-2">
          <Link href={routes.project(p.id)} className="bb-link font-semibold">
            {p.name}
          </Link>
          <EntityTags ids={[p.entityId]} />
        </span>
      ),
    },
    { id: "status", header: "Status", sortValue: (p) => STATUS_ORDER[p.status], firstSortDirection: "ascending", cell: (p) => <ProjectStatusTag status={p.status} /> },
    { id: "lead", header: "Lead", sortValue: (p) => p.lead.name, cell: (p) => <PersonCell person={p.lead} /> },
    {
      id: "overseer",
      header: "Overseer",
      sortValue: (p) => p.overseer?.name ?? "",
      cell: (p) => (p.overseer ? <PersonCell person={p.overseer} /> : <span className="bb-muted">None</span>),
    },
    { id: "open", header: "Open cards", numeric: true, sortValue: (p) => p.openCards, cell: (p) => p.openCards },
    {
      id: "overdue",
      header: "Overdue",
      numeric: true,
      sortValue: (p) => p.overdueCards,
      cell: (p) => <span className={p.overdueCards > 0 ? "font-semibold text-danger" : undefined}>{p.overdueCards}</span>,
    },
  ];
  return (
    <Table
      caption={`Active projects in ${scope}`}
      columns={columns}
      rows={projects}
      meta={`${projects.length} ${projects.length === 1 ? "project" : "projects"} · ${scope}`}
      getRowId={(p) => p.id}
      onRowClick={(p) => router.push(routes.project(p.id))}
      empty={
        <EmptyState
          icon={FolderKanban}
          title="No active projects"
          action={
            <Link href={routes.projects} className="bb-btn bb-btn--secondary">
              Go to Projects
            </Link>
          }
        >
          Projects in {scope} show up here once they are created.
        </EmptyState>
      }
    />
  );
}

function OverdueTable({ cards, scope, now }: { cards: DashboardCard[]; scope: string; now: number }) {
  const router = useRouter();
  const columns: TableColumn<DashboardCard>[] = [
    {
      id: "card",
      header: "Card",
      sortValue: (c) => c.title,
      cell: (c) => (
        <span className="flex min-w-0 flex-col">
          <Link href={routes.board(c.project.id, c.ref)} className="bb-link font-semibold">
            {c.title}
          </Link>
          <span className="bb-muted bb-mono type-meta">{c.ref}</span>
        </span>
      ),
    },
    { id: "project", header: "Project", sortValue: (c) => c.project.name, cell: (c) => c.project.name },
    {
      id: "assignees",
      header: "Assigned to",
      cell: (c) =>
        c.assignees.length === 0 ? (
          <span className="bb-muted">Nobody</span>
        ) : (
          <AvatarStack people={c.assignees.map((a) => ({ id: a.id, name: a.name, color: a.role.color, src: a.avatarUrl }))} size="sm" max={3} noun="people" />
        ),
    },
    { id: "lane", header: "Lane", sortValue: (c) => c.laneName, cell: (c) => c.laneName },
    {
      id: "due",
      header: "Due",
      sortValue: (c) => (c.dueAt ? Date.parse(c.dueAt) : 0),
      firstSortDirection: "ascending",
      cell: (c) => (c.dueAt ? <DueTag dueAt={c.dueAt} now={now} /> : null),
    },
  ];
  return (
    <Table
      caption={`Overdue cards in ${scope}, most overdue first`}
      columns={columns}
      rows={cards}
      meta={`${cards.length} ${cards.length === 1 ? "card" : "cards"} overdue · ${scope}`}
      getRowId={(c) => c.id}
      defaultSort={{ columnId: "due", direction: "ascending" }}
      onRowClick={(c) => router.push(routes.board(c.project.id, c.ref))}
      empty={
        <EmptyState icon={CircleCheck} tone="success" title="No overdue cards">
          Every open card in {scope} is on time.
        </EmptyState>
      }
    />
  );
}

function LogBookPanel({ data }: { data: EntityDashboard }) {
  const router = useRouter();
  const weeks = matrixWeeks(data.logBook.weeks);
  const rows = data.logBook.people.map((row) => ({ id: row.person.id, name: row.person.name, roleColor: row.person.role.color, weeks: row.weeks }));
  return (
    <Panel
      id="log-book"
      className="min-w-0"
      title="Log Book"
      headingLevel={2}
      icon={BookOpen}
      meta="Last 6 weeks"
      actions={<ViewAllLink href={routes.logBookTeam} label="View all of the Log Book grid" />}
    >
      <Matrix
        weeks={weeks}
        people={rows}
        label={`Log Book, ${scopeName(data.entity)}, last 6 weeks`}
        nameWidth="var(--matrix-name)"
        className="[--matrix-name:96px] sm:[--matrix-name:190px]"
        onCellActivate={(person, week) => router.push(`${routes.logBookPerson(person.id)}&week=${encodeURIComponent(week.id)}`)}
        empty={
          <EmptyState icon={BookOpen} title="Nobody logs here yet">
            People in {scopeName(data.entity)} who write a weekly log show up here.
          </EmptyState>
        }
      />
    </Panel>
  );
}

function TeamPanel({ team, scope }: { team: DashboardTeamMember[]; scope: string }) {
  return (
    <Panel
      id="team"
      title="Team"
      headingLevel={2}
      icon={Users}
      meta={team.length > 0 ? plural(team.length, "person", "people") : undefined}
      actions={<ViewAllLink href={routes.people} label="View all people" />}
      bodyClassName="standard:px-1.5 standard:py-1.5"
    >
      {team.length === 0 ? (
        <EmptyState icon={Users} title="Nobody here yet">
          People who work in {scope} show up here.
        </EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0" aria-label={`Team in ${scope}`}>
          {team.map((member) => (
            <li key={member.person.id}>
              <Link href={routes.person(member.person.id)} className={ROW_LINK}>
                <Avatar name={member.person.name} color={member.person.role.color} src={member.person.avatarUrl} size="sm" />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="type-ui truncate"><RoleName name={member.person.name} color={member.person.role.color} className="font-semibold" /></span>
                  {member.title ? <span className="bb-muted type-meta truncate">{member.title}</span> : null}
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <RoleBadge role={member.person.role} level={member.level} />
                  {member.status === "invited" ? <StatusTag status="pending">Invited</StatusTag> : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function toExpenseData(request: DashboardExpenseRequest): ExpenseRequestData {
  return {
    id: request.id,
    reference: request.reference,
    purpose: request.purpose,
    amountPoisha: request.amountPoisha,
    requester: { id: request.requester.id, name: request.requester.name, role: request.requester.role },
    submittedAt: request.submittedAt,
    project: request.project,
    status: "pending",
  };
}

function toDocumentItem(doc: DashboardDocument): DocumentItem {
  return {
    id: doc.id,
    title: `${doc.title}, ${doc.issuedTo.name}`,
    kind: doc.kind,
    referenceNumber: doc.referenceNumber,
    entity: doc.entityId,
    issuedAt: doc.issuedAt,
    status: "issued",
    href: `${routes.documentHub}?id=${encodeURIComponent(doc.id)}`,
  };
}

function FundCard({ fund }: { fund: DashboardFund }) {
  const router = useRouter();
  return (
    <FundSummary
      name={fund.name}
      entity={fund.entityId}
      kind={fund.kind}
      totalPoisha={fund.totalPoisha}
      spentPoisha={fund.spentPoisha}
      heads={fund.heads.map((h) => ({ ...h }))}
      closedThrough={fund.closedThrough ?? undefined}
      onViewAll={() => router.push(routes.fund(fund.id))}
    />
  );
}

/** Superadmins only: funds, approvals waiting and recent documents. Never rendered for Admins. */
function FinanceSection({ data }: { data: EntityDashboard }) {
  const funds = data.finance?.funds ?? [];
  const approvals = data.approvals ?? [];
  const documents = data.recentDocuments ?? [];
  const scope = scopeName(data.entity);
  return (
    <Section id="finance" title="Finance and documents" actions={<ViewAllLink href={routes.finance} label="View all of Finance" />}>
      {funds.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="No funds yet"
          panel
          action={
            <Link href={routes.finance} className="bb-btn bb-btn--secondary">
              Go to Finance
            </Link>
          }
        >
          Funds for {scope} show up here with their budget, spending and what is left.
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          {funds.map((fund) => (
            <FundCard key={fund.id} fund={fund} />
          ))}
        </div>
      )}
      <div className="mt-3 grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Panel
          title="Approvals waiting"
          headingLevel={3}
          icon={ReceiptText}
          iconTone="attention"
          meta={approvals.length > 0 ? plural(approvals.length, "request") : undefined}
          actions={<ViewAllLink href={routes.expenseRequests} label="View all expense requests" />}
        >
          {approvals.length === 0 ? (
            <EmptyState icon={CircleCheck} tone="success" title="No requests waiting">
              New expense requests in {scope} show up here for approval.
            </EmptyState>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {approvals.map((request) => (
                <li key={request.id}>
                  <ExpenseRequest request={toExpenseData(request)} variant="card" href={routes.expenseRequest(request.id)} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <DocumentList
          title="Recent documents"
          documents={documents.map(toDocumentItem)}
          headAction={<ViewAllLink href={routes.documentHub} label="View all documents" />}
          emptyTitle="No documents issued lately"
          emptyText={`Documents issued in ${scope} in the last 14 days show up here.`}
        />
      </div>
    </Section>
  );
}

function DashboardSkeleton() {
  return (
    <LoadingRegion label="Loading the dashboard" className="flex flex-col gap-8">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
        {["Active projects", "Overdue cards", "Log Book this week", "Meetings", "Team"].map((label) => (
          <StatCard key={label} label={label} value="" icon={FolderKanban} loading />
        ))}
      </div>
      <div className="flex flex-col gap-5 rounded-card border border-separator bg-surface p-4">
        {[0, 1, 2, 3].map((i) => (
          <SkeletonItem key={i} leading="avatar" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Skeleton shape="block" height={260} className="xl:col-span-2" />
        <Skeleton shape="block" height={260} />
      </div>
    </LoadingRegion>
  );
}


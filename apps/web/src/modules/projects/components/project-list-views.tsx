"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CSSProperties } from "react";
import { AlarmClock, CircleCheck, GripVertical, ListChecks, MessageSquare } from "lucide-react";
import type { Project, ProjectNotice } from "@big-brain/types";
import { formatShortDate } from "@big-brain/shared";
import { Avatar, cx, LoadingRegion, MiniSplit, RoleName, Skeleton, StatusTag, Table, type SortState, type TableColumn } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { useDragOrder } from "@/shared/order/use-drag-order";
import { joinNames, leadsOf, plural } from "../lib/project";
import { ArchivedTag, MemberStack } from "./bits";
import { canArchiveFromList } from "./can-archive";
import { ProjectActionsMenu, type ProjectOrder } from "./project-actions-menu";
import { ProjectNotices } from "./project-notices";

function LeadLine({ project }: { project: Project }) {
  const leads = leadsOf(project).map((m) => m.person.name);
  return <>{leads.length > 0 ? `Led by ${joinNames(leads)}` : "No lead yet"}</>;
}

/** Standard's lead cell, as on the Dashboard: the first lead's avatar and role-coloured name, "+1" for more. */
function LeadCell({ project }: { project: Project }) {
  const leads = leadsOf(project);
  const first = leads[0]?.person;
  if (!first) return <span className="bb-muted">No lead yet</span>;
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <Avatar name={first.name} color={first.role.color} src={first.avatarUrl} size="sm" />
      <RoleName name={first.name} color={first.role.color} className="truncate" />
      {leads.length > 1 ? (
        <span className="bb-muted shrink-0" title={joinNames(leads.map((m) => m.person.name))}>
          +{leads.length - 1}
        </span>
      ) : null}
    </span>
  );
}

function Overdue({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-danger">
      <AlarmClock className="bb-ico" aria-hidden />
      {count} overdue
    </span>
  );
}


interface ProjectExtras {
  onChanged?: () => void;
  /** The viewer's unread notifications about this project. */
  notices?: ProjectNotice[];
  onSeen?: (ids: string[]) => void;
  order?: ProjectOrder;
}

/**
 * One project as a card: the name on the header band with its overdue state,
 * an info bar with entity and your role, the description, three readouts
 * (open, overdue, messages this week), an on-time bar, and who leads it.
 * The whole card opens the project; the name is the link.
 */
export function ProjectCard({ project, onChanged, notices = [], onSeen, order }: { project: Project } & ProjectExtras) {
  const href = routes.project(project.id);
  const lead = leadsOf(project)[0]?.person;
  const overdue = project.overdueCardCount;
  const open = project.openCardCount;
  const info = [
    project.entityIds.includes("solutions") ? "Company" : null,
    project.entityIds.includes("lab") ? "Lab" : null,
    project.status === "archived" ? "Archived" : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <article
      // Standard's hover lifts the card (v4/cards.css) instead of greying it, so the header, body and tiles keep their colours.
      className="bb-panel bb-cut bb-projcard relative flex h-full flex-col focus-within:shadow-focus"
      // The project's card prefix is its HUD code in FUI ("SCR01").
      style={{ "--bb-code": JSON.stringify(project.key) } as CSSProperties}
    >
      <div className="bb-panel__head">
        <span className="flex min-w-0 items-center gap-2.5">
          <h2 className="bb-label truncate">
            <Link href={href} draggable={false} className="relative z-[2] bb-projcard__name text-inherit no-underline outline-none">
              {project.name}
            </Link>
          </h2>
          {onSeen ? <ProjectNotices project={project} notices={notices} onSeen={onSeen} className="z-[3]" /> : null}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {/* FUI shows overdue in its readout tile, so the name keeps the whole band. */}
          {overdue > 0 ? (
            <StatusTag tone="red" icon={AlarmClock} onPanel className="fui:hidden">
              {overdue} overdue
            </StatusTag>
          ) : (
            <StatusTag tone="done" icon={CircleCheck} onPanel className="fui:hidden">
              On time
            </StatusTag>
          )}
          {info ? <span className="bb-panel__meta">{info}</span> : null}
          {/* Above the card's own link (z-2), so the menu opens instead of the project. */}
          {onChanged && (order || canArchiveFromList(project)) ? (
            <span className="relative z-[3]">
              <ProjectActionsMenu project={project} onChanged={onChanged} order={order} />
            </span>
          ) : null}
        </span>
      </div>
      <div className="bb-panel__body flex flex-1 flex-col gap-3">
        <p className={cx("bb-projcard__desc bb-muted m-0 line-clamp-2 text-[14px] max-sm:line-clamp-1", !project.description && "max-sm:hidden")}>{project.description || "No description yet."}</p>
        <dl className="bb-projcard__figs m-0">
          <div className="bb-projfig">
            <dt>
              <ListChecks className="bb-ico" aria-hidden />
              Open cards
            </dt>
            <dd>{open}</dd>
          </div>
          <div className={cx("bb-projfig", overdue > 0 && "is-alert")}>
            <dt>
              <AlarmClock className="bb-ico" aria-hidden />
              Overdue
            </dt>
            <dd>{overdue}</dd>
          </div>
          <div className="bb-projfig">
            <dt>
              <MessageSquare className="bb-ico" aria-hidden />
              <span>
                Messages<span className="bb-sr"> this week</span>
              </span>
            </dt>
            <dd>{project.chat.recentMessageCount}</dd>
          </div>
        </dl>
        {open > 0 ? (
          <MiniSplit
            className="bb-projcard__split mt-auto max-sm:hidden"
            cells={20}
            label={`${open - overdue} of ${plural(open, "open card")} on time, ${overdue} overdue`}
            parts={[
              { id: "on-time", label: "On time", value: open - overdue, tone: "success" },
              { id: "overdue", label: "Overdue", value: overdue, tone: "danger" },
            ]}
          />
        ) : null}
      </div>
      <div className="bb-projcard__foot">
        {lead ? <Avatar name={lead.name} color={lead.role.color} src={lead.avatarUrl} size="sm" /> : null}
        <span className="bb-projcard__lead min-w-0">
          <span className="bb-projcard__leadlabel">Led by</span>
          <span className="bb-projcard__leadname truncate">
            {leadsOf(project).length > 0 ? joinNames(leadsOf(project).map((m) => m.person.name)) : "No lead yet"}
          </span>
        </span>
        <span className="ml-auto shrink-0">
          <MemberStack members={project.members} size="sm" />
        </span>
      </div>
      {/* The whole card opens the project. The name above is the link people tab to. */}
      <Link href={href} draggable={false} tabIndex={-1} aria-hidden className="absolute inset-0 z-[1]" />
    </article>
  );
}

interface ProjectListProps {
  projects: Project[];
  onChanged?: () => void;
  notices: ReadonlyMap<string, ProjectNotice[]>;
  onSeen: (ids: string[]) => void;
  /** Saves the viewer's own order. Left out for archived projects. */
  onReorder?: (ids: string[]) => void;
}

export function ProjectGrid({ projects, onChanged, notices, onSeen, onReorder }: ProjectListProps) {
  const ids = projects.map((p) => p.id);
  const drag = useDragOrder({ list: "projects", ids, onReorder: onReorder ?? (() => undefined), axis: "x", enabled: onReorder !== undefined });
  const order = onReorder ? { ids, onReorder } : undefined;
  return (
    <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 xl:grid-cols-3">
      {projects.map((p) => (
        <li key={p.id} className="relative data-dragged:opacity-50" {...drag.itemProps(p.id, p.name)}>
          <ProjectCard project={p} onChanged={onChanged} notices={notices.get(p.id)} onSeen={onSeen} order={order} />
        </li>
      ))}
    </ul>
  );
}

export function ProjectGridSkeleton() {
  return (
    <LoadingRegion label="Loading projects" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="bb-panel bb-cut flex flex-col gap-3 p-4" aria-hidden>
          <Skeleton width="50%" height={18} />
          <Skeleton width="90%" />
          <Skeleton width="70%" />
          <span className="flex gap-2">
            <Skeleton width={84} height={22} />
            <Skeleton width={60} height={22} />
          </span>
          <span className="flex items-center justify-between border-t border-separator pt-3">
            <Skeleton width={120} />
            <Skeleton shape="avatar" width={24} />
          </span>
        </div>
      ))}
    </LoadingRegion>
  );
}

interface ProjectTableProps extends ProjectListProps {
  status: "ready" | "loading";
  /** A column's sorting, or null for the viewer's own order. */
  sort: SortState | null;
  onSort: (sort: SortState) => void;
}

export function ProjectTable({ projects, status, onChanged, notices, onSeen, onReorder, sort, onSort }: ProjectTableProps) {
  const router = useRouter();
  const columns: TableColumn<Project>[] = [
    {
      id: "name",
      header: "Project",
      sortValue: (p) => p.name.toLowerCase(),
      cell: (p) => (
        <span className="flex min-w-0 items-center gap-3">
          {arranging ? <GripVertical className="bb-ico bb-muted -ml-1 hidden shrink-0 cursor-grab pointer-fine:block" aria-hidden /> : null}
          <span className="flex min-w-0 flex-col">
            <span className="flex min-w-0 items-center gap-2">
              <Link href={routes.project(p.id)} draggable={false} className="bb-link font-semibold">
                {p.name}
              </Link>
              <ProjectNotices project={p} notices={notices.get(p.id) ?? []} onSeen={onSeen} />
            </span>
            <span className="type-meta flex items-center gap-2 text-text-muted">
              <span className="bb-mono">{p.key}</span>
              {p.status === "archived" ? <ArchivedTag /> : null}
            </span>
          </span>
        </span>
      ),
    },
    {
      id: "lead",
      header: "Lead",
      sortValue: (p) => leadsOf(p)[0]?.person.name ?? "",
      // Standard: avatar and name, as on the Dashboard. FUI keeps its "Led by" line.
      cell: (p) => (
        <>
          <span className="fui:hidden">
            <LeadCell project={p} />
          </span>
  const ids = projects.map((p) => p.id);
  const arranging = onReorder !== undefined && sort === null;
  const drag = useDragOrder({ list: "projects", ids, onReorder: onReorder ?? (() => undefined), enabled: arranging });
  const order = arranging ? { ids, onReorder } : undefined;
          <span className="standard:hidden">
            <LeadLine project={p} />
          </span>
        </>
      ),
    },
    { id: "members", header: "Members", cell: (p) => <MemberStack members={p.members} size="sm" /> },
    { id: "open", header: "Open cards", numeric: true, cell: (p) => p.openCardCount, sortValue: (p) => p.openCardCount },
    {
      id: "overdue",
      header: "Overdue",
      numeric: true,
      sortValue: (p) => p.overdueCardCount,
      // One line: "5 overdue", never the number above the word.
      cellClassName: "whitespace-nowrap",
      // Standard: the count in red, as on the Dashboard (the header says what it is). FUI keeps "12 overdue".
      cell: (p) =>
        p.overdueCardCount > 0 ? (
          <>
            <span className="font-semibold text-danger fui:hidden">{p.overdueCardCount}</span>
            <span className="standard:hidden">
              <Overdue count={p.overdueCardCount} />
            </span>
          </>
        ) : (
          <span className="text-text-muted">0</span>
        ),
    },
    {
      id: "updated",
      header: "Updated",
      sortValue: (p) => Date.parse(p.updatedAt),
      cell: (p) => <span className="whitespace-nowrap">{formatShortDate(p.updatedAt)}</span>,
    },
    ...(onChanged && (order || projects.some(canArchiveFromList))
      ? [
          {
            id: "actions",
            header: "Actions",
            hideHeader: true,
            width: "48px",
            // A click here must not open the project (the row does that).
            cell: (p: Project) => (
              <span className="bb-rowactions flex justify-end opacity-100!" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                <ProjectActionsMenu project={p} onChanged={onChanged} order={order} />
              </span>
            ),
          } satisfies TableColumn<Project>,
        ]
      : []),
  ];
  // The minimum width is on the table inside the card (bb-projtable), so only the rows scroll
  // sideways, inside the card; the card itself stays the width of the page.
  return (
    <Table
      caption="Projects"
      columns={columns}
      rows={projects}
      getRowId={(p) => p.id}
      status={status}
      onRowClick={(p) => router.push(routes.project(p.id))}
      sort={sort}
      onSortChange={onSort}
      rowProps={(p) => drag.itemProps(p.id, p.name)}
      // Standard's card head, like every other table card (FUI names the card from the caption).
      title="Projects"
      titleMeta={status === "ready" ? plural(projects.length, "project") : undefined}
      className="bb-projtable"
    />
  );
}

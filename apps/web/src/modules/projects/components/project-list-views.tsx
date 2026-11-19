"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CSSProperties } from "react";
import { AlarmClock, ListChecks, MessageSquare } from "lucide-react";
import type { Project } from "@big-brain/types";
import { formatShortDate } from "@big-brain/shared";
import { LoadingRegion, Skeleton, Table, type TableColumn } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { joinNames, leadsOf, plural } from "../lib/project";
import { ArchivedTag, EntityTags, MemberStack, ProjectRoleTag } from "./bits";

function LeadLine({ project }: { project: Project }) {
  const leads = leadsOf(project).map((m) => m.person.name);
  return <>{leads.length > 0 ? `Led by ${joinNames(leads)}` : "No lead yet"}</>;
}

function Overdue({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="inline-flex items-center gap-1 text-danger">
      <AlarmClock className="bb-ico" aria-hidden />
      {count} overdue
    </span>
  );
}

/** One project as a card. The whole card opens the project; the name is the link. */
export function ProjectCard({ project }: { project: Project }) {
  return (
    <article
      className="bb-panel bb-cut relative flex h-full flex-col gap-3 p-4 transition-colors focus-within:shadow-focus hover:bg-surface-raised"
      // The project's card prefix is its HUD code in FUI ("SCR01").
      style={{ "--bb-code": JSON.stringify(project.key) } as CSSProperties}
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="bb-section m-0 min-w-0">
          <Link
            href={routes.project(project.id)}
            className="text-text no-underline outline-none after:absolute after:inset-0 after:content-['']"
          >
            {project.name}
          </Link>
        </h2>
        <span className="bb-mono bb-muted shrink-0 text-[12px]" aria-label={`Card prefix ${project.key}`}>
          {project.key}
        </span>
      </div>
      <p className="bb-muted m-0 line-clamp-2 text-[14px]">{project.description || "No description yet."}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <EntityTags ids={project.entityIds} />
        {project.myRole ? <ProjectRoleTag role={project.myRole} /> : null}
        {project.status === "archived" ? <ArchivedTag /> : null}
      </div>
      <div className="type-meta flex flex-wrap items-center gap-x-4 gap-y-1 text-text-muted">
        <span className="inline-flex items-center gap-1">
          <ListChecks className="bb-ico" aria-hidden />
          {plural(project.openCardCount, "open card")}
        </span>
        <Overdue count={project.overdueCardCount} />
        {project.chat.recentMessageCount > 0 ? (
          <span className="inline-flex items-center gap-1">
            <MessageSquare className="bb-ico" aria-hidden />
            {plural(project.chat.recentMessageCount, "message")} this week
          </span>
        ) : null}
      </div>
      <div className="mt-auto flex items-center justify-between gap-3 border-t border-separator pt-3">
        <span className="type-meta min-w-0 truncate text-text-muted">
          <LeadLine project={project} />
        </span>
        <MemberStack members={project.members} size="sm" />
      </div>
    </article>
  );
}

export function ProjectGrid({ projects }: { projects: Project[] }) {
  return (
    <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 xl:grid-cols-3">
      {projects.map((p) => (
        <li key={p.id}>
          <ProjectCard project={p} />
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

export function ProjectTable({ projects, status }: { projects: Project[]; status: "ready" | "loading" }) {
  const router = useRouter();
  const columns: TableColumn<Project>[] = [
    {
      id: "name",
      header: "Project",
      sortValue: (p) => p.name.toLowerCase(),
      cell: (p) => (
        <span className="flex min-w-0 flex-col">
          <Link href={routes.project(p.id)} className="bb-link font-semibold">
            {p.name}
          </Link>
          <span className="type-meta flex items-center gap-2 text-text-muted">
            <span className="bb-mono">{p.key}</span>
            {p.status === "archived" ? <ArchivedTag /> : null}
          </span>
        </span>
      ),
    },
    { id: "entity", header: "Entity", cell: (p) => <EntityTags ids={p.entityIds} /> },
    { id: "lead", header: "Lead", cell: (p) => <LeadLine project={p} />, sortValue: (p) => leadsOf(p)[0]?.person.name ?? "" },
    { id: "members", header: "Members", cell: (p) => <MemberStack members={p.members} size="sm" /> },
    { id: "open", header: "Open cards", numeric: true, cell: (p) => p.openCardCount, sortValue: (p) => p.openCardCount },
    {
      id: "overdue",
      header: "Overdue",
      numeric: true,
      sortValue: (p) => p.overdueCardCount,
      cell: (p) => (p.overdueCardCount > 0 ? <Overdue count={p.overdueCardCount} /> : <span className="text-text-muted">0</span>),
    },
    {
      id: "updated",
      header: "Updated",
      sortValue: (p) => Date.parse(p.updatedAt),
      cell: (p) => <span className="whitespace-nowrap">{formatShortDate(p.updatedAt)}</span>,
    },
  ];
  return (
    <div className="overflow-x-auto">
      <Table
        caption="Projects"
        columns={columns}
        rows={projects}
        getRowId={(p) => p.id}
        status={status}
        onRowClick={(p) => router.push(routes.project(p.id))}
        defaultSort={{ columnId: "updated", direction: "descending" }}
        className="min-w-[760px]"
      />
    </div>
  );
}

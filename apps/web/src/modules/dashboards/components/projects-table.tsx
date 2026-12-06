"use client";

import { useRouter } from "next/navigation";
import { FolderKanban } from "lucide-react";
import type { DashboardProject } from "@big-brain/types";
import { EmptyState, Table, type TableColumn } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { EntityTags, ProjectStatusTag, ViewAllFoot } from "../components/pieces";
import { drilldown } from "../lib/drilldown";
import Link from "next/link";
import { PersonCell } from "./person-cell";

const STATUS_ORDER: Record<DashboardProject["status"], number> = { behind: 0, at_risk: 1, on_track: 2 };

export function ProjectsTable({ projects, scope }: { projects: DashboardProject[]; scope: string }) {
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
    {
      id: "open",
      header: "Open cards",
      numeric: true,
      sortValue: (p) => p.openCards,
      cell: (p) =>
        p.openCards > 0 ? (
          <Link href={drilldown.openCards(p.id)} className="bb-link" aria-label={`${p.openCards} open cards in ${p.name}, open the board`}>
            {p.openCards}
          </Link>
        ) : (
          p.openCards
        ),
    },
    {
      id: "overdue",
      header: "Overdue",
      numeric: true,
      sortValue: (p) => p.overdueCards,
      cell: (p) =>
        p.overdueCards > 0 ? (
          <Link
            href={drilldown.overdueCards(p.id)}
            className="bb-link font-semibold text-danger"
            aria-label={`${p.overdueCards} overdue cards in ${p.name}, open the board`}
          >
            {p.overdueCards}
          </Link>
        ) : (
          <span>{p.overdueCards}</span>
        ),
    },
  ];
  return (
    <Table
      caption={`Active projects in ${scope}`}
      columns={columns}
      rows={projects}
      meta={`${projects.length} ${projects.length === 1 ? "project" : "projects"} · ${scope}`}
      title="Active projects"
      titleMeta={`${projects.length} ${projects.length === 1 ? "project" : "projects"}`}
      getRowId={(p) => p.id}
      onRowClick={(p) => router.push(routes.project(p.id))}
      footer={<ViewAllFoot href={routes.projects}>View all projects</ViewAllFoot>}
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

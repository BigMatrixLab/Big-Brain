"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, FolderKanban, GripVertical, LayoutGrid, List, MessageSquare, Plus, SearchX, X } from "lucide-react";
import { inPersonalOrder } from "@big-brain/shared";
import type { Project, ProjectStatus } from "@big-brain/types";
import { Button, EmptyState, IconButton, SearchField, SegmentedControl, useToast, type SortState } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { parseEnumParam } from "@/shared/nav/query-filters";
import { useQueryParams } from "@/shared/nav/use-query-params";
import { useViewer } from "@/shared/session/viewer";
import { useEntityFilter } from "@/shell/entity-filter";
import { useShell } from "@/shell/shell-context";
import { PageHeader } from "@/shell/page-header";
import { PageError } from "@/shell/states";
import { NewProjectModal } from "../components/new-project-modal";
import { ProjectGrid, ProjectGridSkeleton, ProjectTable } from "../components/project-list-views";
import { noticesByProject } from "../lib/notices";

type View = "grid" | "table";
const VIEW_KEY = "bb.projects.view";

function readView(): View {
  try {
    return globalThis.localStorage?.getItem(VIEW_KEY) === "table" ? "table" : "grid";
  } catch {
    return "grid";
  }
}

/** HANDOFF page 8. Members see their projects; Admins and Superadmins see all and create projects. */
export default function ProjectsListPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { can } = useViewer();
  const { entity } = useEntityFilter();
  const canCreate = can("admin");
  // `?status=active|archived` (the Dashboard's Active projects number links here) lives in the address.
  const [params, updateParams] = useQueryParams();
  const status = parseEnumParam<ProjectStatus>(params.get("status"), ["active", "archived"], "active");
  const setStatus = (next: ProjectStatus) => updateParams({ status: next === "active" ? null : next });
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<View>("grid");
  const [creating, setCreating] = useState(false);

  useEffect(() => setView(readView()), []);
  const changeView = (next: View) => {
    setView(next);
    try {
      globalThis.localStorage?.setItem(VIEW_KEY, next);
    } catch {
      // Remembering the view is a convenience; private windows may block it.
    }
  };

  const projects = useResource(() => api.projects.list({ entity, status, search: query }), [entity, status, query]);
  const filtered = query.trim() !== "";
  // A column header sorts the table for now; without one, projects stand in the person's own order.
  const [sort, setSort] = useState<SortState | null>(null);

  // The numbers on the projects follow the bell: loaded again whenever its count changes.
  const { unread, refreshUnread } = useShell();
  const waiting = useResource(() => api.notifications.forProjects(), [], { keepOnReload: true });
  const reloadWaiting = waiting.reload;
  useEffect(() => reloadWaiting(), [unread.notifications, reloadWaiting]);
  const notices = useMemo(
    () => noticesByProject(waiting.status === "ready" ? waiting.data : [], projects.status === "ready" ? projects.data : []),
    [waiting.status, waiting.data, projects.status, projects.data],
  );
  const markSeen = (ids: string[]) => {
    waiting.setData((all) => all.filter((n) => !ids.includes(n.id)));
    api.notifications.markRead(ids).then(refreshUnread, () => {
      waiting.reload();
      toast({ tone: "danger", title: "Not marked read", description: "Check your connection and try again." });
    });
  };

  const reorder = async (ids: string[]) => {
    if (projects.status !== "ready") return;
    const before = projects.data.map((p) => p.id);
    projects.setData((all) => inPersonalOrder(all, ids));
    try {
      await api.projects.setOrder(ids);
    } catch (error) {
      projects.setData((all) => inPersonalOrder(all, before));
      toast({ tone: "danger", title: "Order not saved", description: error instanceof Error ? error.message : undefined });
    }
  };
  const lists = { onChanged: projects.reload, notices, onSeen: markSeen, onReorder: status === "active" ? (ids: string[]) => void reorder(ids) : undefined };

  const clearFilters = () => {
    setSearch("");
    setQuery("");
  };

  const onCreated = (project: Project) => {
    setCreating(false);
    toast({ title: "Project created", description: `${project.name} has a board and a chat channel.` });
    router.push(routes.project(project.id));
  };

  return (
    <>
      <PageHeader
        title="Projects"
        actions={
          canCreate ? (
            <Button variant="solid" icon={Plus} className="max-sm:hidden" onClick={() => setCreating(true)}>
              New project
            </Button>
          ) : undefined
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2 sm:mb-5 sm:gap-3">
        {/* Phones: search and a plus-only New project button share a row. */}
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <SearchField
            label="Search projects"
            placeholder="Search projects"
            value={search}
            onValueChange={setSearch}
            onSearch={setQuery}
            className="min-w-0 flex-1 sm:w-72 sm:flex-none"
          />
          {canCreate ? (
            <span className="sm:hidden">
              <IconButton label="New project" icon={Plus} variant="solid" onClick={() => setCreating(true)} />
            </span>
          ) : null}
        </div>
        <SegmentedControl<ProjectStatus>
          label="Project status"
          size="sm"
          value={status}
          onValueChange={setStatus}
          options={[
            { value: "active", label: "Active", icon: FolderKanban },
            { value: "archived", label: "Archived", icon: Archive },
          ]}
        />
        {view === "table" && sort && status === "active" ? (
          <Button size="sm" variant="ghost" icon={GripVertical} onClick={() => setSort(null)}>
            Show my order
          </Button>
        ) : null}
        <SegmentedControl<View>
          className="ml-auto"
          size="sm"
          label="View"
          value={view}
          onValueChange={changeView}
          options={[
            { value: "grid", label: "Grid", icon: LayoutGrid },
            { value: "table", label: "Table", icon: List },
          ]}
        />
      </div>

      {projects.status === "error" ? (
        <PageError error={projects.error} onRetry={projects.reload} title="Could not load projects" />
      ) : projects.status === "ready" && projects.data.length === 0 ? (
        <ProjectsEmpty
          filtered={filtered}
          query={query}
          status={status}
          canCreate={canCreate}
          onClear={clearFilters}
          onCreate={() => setCreating(true)}
          onShowActive={() => setStatus("active")}
        />
      ) : view === "table" ? (
        <ProjectTable projects={projects.status === "ready" ? projects.data : []} status={projects.status === "ready" ? "ready" : "loading"} sort={sort} onSort={setSort} {...lists} />
      ) : projects.status === "loading" ? (
        <ProjectGridSkeleton />
      ) : (
        <ProjectGrid projects={projects.data} {...lists} />
      )}

      <NewProjectModal open={creating} onClose={() => setCreating(false)} onCreated={onCreated} />
    </>
  );
}

function ProjectsEmpty({
  filtered,
  query,
  status,
  canCreate,
  onClear,
  onCreate,
  onShowActive,
}: {
  filtered: boolean;
  query: string;
  status: ProjectStatus;
  canCreate: boolean;
  onClear: () => void;
  onCreate: () => void;
  onShowActive: () => void;
}) {
  if (filtered) {
    return (
      <EmptyState
        icon={SearchX}
        title={`No projects match "${query.trim()}"`}
        panel
        headingLevel={2}
        action={
          <Button icon={X} onClick={onClear}>
            Clear search
          </Button>
        }
      >
        Check the spelling, or search by the card prefix such as SCR.
      </EmptyState>
    );
  }
  if (status === "archived") {
    return (
      <EmptyState
        icon={Archive}
        title="No archived projects"
        panel
        headingLevel={2}
        action={<Button onClick={onShowActive}>Show active projects</Button>}
      >
        Archived projects appear here. Nothing is ever deleted.
      </EmptyState>
    );
  }
  if (canCreate) {
    return (
      <EmptyState
        icon={FolderKanban}
        title="No projects yet"
        panel
        headingLevel={2}
        action={
          <Button icon={Plus} onClick={onCreate}>
            New project
          </Button>
        }
      >
        Create a project to plan its work on a board and talk in its own channel.
      </EmptyState>
    );
  }
  return (
    <EmptyState
      icon={FolderKanban}
      title="You are not in any projects yet"
      panel
      headingLevel={2}
      action={
        <Link href={routes.chat()} className="bb-btn">
          <MessageSquare className="bb-ico" aria-hidden />
          Open Chat
        </Link>
      }
    >
      When a project Lead adds you, the project appears here. Ask in Chat if you expected one.
    </EmptyState>
  );
}

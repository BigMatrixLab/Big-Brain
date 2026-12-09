"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Archive, FolderKanban } from "lucide-react";
import type { Project } from "@big-brain/types";
import { Alert, EmptyState, LoadingRegion, Skeleton } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { PageError } from "@/shell/states";
import { ProjectHeader } from "../components/project-hero";
import { MoneyTab } from "../components/hub/money-tab";
import { ProjectLogbookTab } from "../components/hub/logbook-tab";
import { NotesTab } from "../components/notes/notes-tab";
import { ProjectSettings } from "../components/project-settings";
import { ActivityTab, ChatTab, FilesTab, MeetingsTab, OverviewTab } from "../components/project-tabs";

const CRUMBS = [{ label: "Projects", href: routes.projects }];
// Board is its own page (routes.board); the project page holds the other sections.
const TAB_IDS = ["overview", "chat", "files", "notes", "meetings", "logbook", "money", "activity", "settings"] as const;
type TabId = (typeof TAB_IDS)[number];

function parseTab(raw: string | null): TabId {
  return (TAB_IDS as readonly string[]).includes(raw ?? "") ? (raw as TabId) : "overview";
}

/** HANDOFF page 9: `/projects/view/?id=`. Project members, Admins and Superadmins. */
export default function ProjectPage() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const project = useResource(() => api.projects.get(id), [id]);

  if (!id) return <MissingProject />;
  if (project.status === "loading") return <ProjectSkeleton />;
  if (project.status === "error") {
    return (
      <>
        <PageHeader title="Project" breadcrumbs={CRUMBS} />
        <PageError error={project.error} onRetry={project.reload} title="Could not load this project" />
      </>
    );
  }
  return <ProjectView project={project.data} onChange={(p) => project.setData(p)} tab={parseTab(params.get("tab"))} />;
}

function MissingProject() {
  usePageTitle("Project", { breadcrumbs: CRUMBS });
  return (
    <div className="flex justify-center py-10">
      <h1 className="bb-sr">Project</h1>
      <EmptyState
        icon={FolderKanban}
        title="Choose a project"
        panel
        headingLevel={2}
        className="w-full max-w-lg"
        action={
          <Link href={routes.projects} className="bb-btn">
            <FolderKanban className="bb-ico" aria-hidden />
            Go to Projects
          </Link>
        }
      >
        This link does not say which project to open.
      </EmptyState>
    </div>
  );
}

function ProjectSkeleton() {
  usePageTitle("Project", { breadcrumbs: CRUMBS });
  return (
    <LoadingRegion label="Loading project" className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Skeleton width={240} height={30} />
        <Skeleton width="50%" />
      </div>
      <div className="flex gap-4 border-b border-separator pb-2">
        {[64, 48, 52, 76, 64].map((w, i) => (
          <Skeleton key={i} width={w} height={14} />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} shape="block" height={76} />
        ))}
      </div>
      <Skeleton shape="block" height={200} />
    </LoadingRegion>
  );
}

function ProjectView({ project, onChange, tab }: { project: Project; onChange: (p: Project) => void; tab: TabId }) {
  const manage = project.permissions.canManage;
  const { can } = useViewer();
  const current: TabId = (tab === "settings" && !manage) || (tab === "money" && !can("superadmin")) ? "overview" : tab;

  // On phones the tab row scrolls; keep the current tab in view when the page opens on it.
  useEffect(() => {
    document.querySelector('nav[aria-label="Project sections"] [aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);

  return (
    <>
      <ProjectHeader project={project} current={current} />

      {project.status === "archived" && current !== "settings" ? (
        <Alert tone="attention" icon={Archive} title="This project is archived" className="mb-5">
          {manage ? "Its board is read-only. Restore it in Settings to work on it again." : "Its board is read-only. Nothing in it was deleted."}
        </Alert>
      ) : null}

      <div className="min-h-[240px]">
        {current === "overview" ? (
          <OverviewTab project={project} />
        ) : current === "chat" ? (
          <ChatTab project={project} />
        ) : current === "files" ? (
          <FilesTab project={project} />
        ) : current === "notes" ? (
          <NotesTab project={project} />
        ) : current === "meetings" ? (
          <MeetingsTab project={project} />
        ) : current === "logbook" ? (
          <ProjectLogbookTab project={project} />
        ) : current === "money" ? (
          <MoneyTab project={project} />
        ) : current === "activity" ? (
          <ActivityTab project={project} />
        ) : (
          <ProjectSettings project={project} onChange={onChange} />
        )}
      </div>
    </>
  );
}

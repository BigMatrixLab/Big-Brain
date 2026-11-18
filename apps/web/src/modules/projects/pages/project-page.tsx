"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Archive, Calendar, Columns3, FileText, FolderKanban, History, MessageSquare, Settings } from "lucide-react";
import type { Project } from "@big-brain/types";
import { Alert, EmptyState, LoadingRegion, Skeleton, Tabs, type TabItem } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { PageError } from "@/shell/states";
import { entityLabel, joinNames, leadsOf, plural } from "../lib/project";
import { ArchivedTag, EntityTags, MemberStack, ProjectRoleTag } from "../components/bits";
import { ProjectSettings } from "../components/project-settings";
import { ActivityTab, BoardSummaryTab, ChatTab, FilesTab, MeetingsTab } from "../components/project-tabs";

const CRUMBS = [{ label: "Projects", href: routes.projects }];
const TAB_IDS = ["board", "chat", "files", "meetings", "activity", "settings"] as const;
type TabId = (typeof TAB_IDS)[number];

function parseTab(raw: string | null): TabId {
  return (TAB_IDS as readonly string[]).includes(raw ?? "") ? (raw as TabId) : "board";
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
  const router = useRouter();
  const manage = project.permissions.canManage;
  const current: TabId = tab === "settings" && !manage ? "board" : tab;
  const leads = leadsOf(project).map((m) => m.person.name);
  const boardCards = project.boards.reduce((n, b) => n + b.cardCount, 0);

  const items: TabItem[] = [
    { id: "board", label: "Board", icon: Columns3, count: boardCards, countLabel: plural(boardCards, "open card") },
    {
      id: "chat",
      label: "Chat",
      icon: MessageSquare,
      count: project.chat.recentMessageCount || undefined,
      countLabel: `${plural(project.chat.recentMessageCount, "message")} this week`,
    },
    { id: "files", label: "Files", icon: FileText },
    { id: "meetings", label: "Meetings", icon: Calendar },
    { id: "activity", label: "Activity", icon: History },
    ...(manage ? [{ id: "settings", label: "Settings", icon: Settings }] : []),
  ];

  // On phones the tab row scrolls; keep the selected tab in view when the page opens on it.
  useEffect(() => {
    document.querySelector('[role="tablist"][aria-label="Project sections"] [aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);

  const selectTab = (next: string) => {
    const url = `${routes.project(project.id)}${next === "board" ? "" : `&tab=${next}`}`;
    router.replace(url, { scroll: false });
  };

  return (
    <>
      <PageHeader
        title={project.name}
        breadcrumbs={CRUMBS}
        description={`${entityLabel(project.entityIds)} · ${plural(project.members.length, "member")}${leads.length ? ` · Led by ${joinNames(leads)}` : ""}`}
        actions={
          project.boards[0] ? (
            <Link href={routes.board(project.id)} className="bb-btn bb-btn--solid">
              <Columns3 className="bb-ico" aria-hidden />
              Open board
            </Link>
          ) : undefined
        }
      />
      <div className="-mt-3 mb-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <EntityTags ids={project.entityIds} />
        {project.myRole ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="type-meta text-text-muted">Your role</span>
            {project.myRole === "member" ? <span className="type-meta">Member</span> : <ProjectRoleTag role={project.myRole} />}
          </span>
        ) : null}
        {project.status === "archived" ? <ArchivedTag /> : null}
        <span className="ml-auto">
          <MemberStack members={project.members} max={5} />
        </span>
      </div>

      {project.status === "archived" && current !== "settings" ? (
        <Alert tone="attention" icon={Archive} title="This project is archived" className="mb-5">
          {manage ? "Its board is read-only. Restore it in Settings to work on it again." : "Its board is read-only. Nothing in it was deleted."}
        </Alert>
      ) : null}
      {project.description ? <p className="m-0 mb-5 max-w-prose">{project.description}</p> : null}

      <Tabs items={items} value={current} onValueChange={selectTab} label="Project sections" className="mb-5" panelClassName="min-h-[240px]">
        {current === "board" ? (
          <BoardSummaryTab project={project} />
        ) : current === "chat" ? (
          <ChatTab project={project} />
        ) : current === "files" ? (
          <FilesTab project={project} />
        ) : current === "meetings" ? (
          <MeetingsTab project={project} />
        ) : current === "activity" ? (
          <ActivityTab project={project} />
        ) : (
          <ProjectSettings project={project} onChange={onChange} />
        )}
      </Tabs>
    </>
  );
}

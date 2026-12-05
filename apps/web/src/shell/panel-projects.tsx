"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { LayoutGrid } from "lucide-react";
import type { Project } from "@big-brain/types";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { myProjects, useNavData } from "./nav-data";
import { PanelGroup, useCurrentHref, type PanelLinkItem } from "./panel-links";

/** The project open in a project page or its board, if any. */
export function useOpenProjectId(): string | null {
  const pathname = usePathname() ?? "/";
  const params = useSearchParams();
  if (!pathname.startsWith("/projects/view") && !pathname.startsWith("/projects/board")) return null;
  return params.get("id");
}

/** A project's sections, as the project page's tabs and the board. */
function sections(id: string, superadmin: boolean): PanelLinkItem[] {
  const tab = (name: string) => `${routes.project(id)}&tab=${name}`;
  return [
    { label: "Overview", href: routes.project(id) },
    { label: "Board", href: routes.board(id) },
    { label: "Chat", href: tab("chat") },
    { label: "Files", href: tab("files") },
    { label: "Meetings", href: tab("meetings") },
    { label: "Log Book", href: tab("logbook") },
    ...(superadmin ? [{ label: "Money", href: tab("money") }] : []),
    { label: "Activity", href: tab("activity") },
  ];
}

function projectLink(project: Project, openId: string | null, superadmin: boolean): PanelLinkItem {
  const late = project.overdueCardCount;
  return {
    label: project.name,
    href: routes.project(project.id),
    leading: (
      <span className="bb-nav__mono" aria-hidden>
        {project.name.charAt(0).toUpperCase()}
      </span>
    ),
    alert: late > 0 ? `${late} late` : undefined,
    children: project.id === openId ? sections(project.id, superadmin) : undefined,
  };
}

/** Projects: every project, then yours with their late cards and the open project's sections. */
export function ProjectsSection() {
  const { projects } = useNavData();
  const { can } = useViewer();
  const openId = useOpenProjectId();
  const mine = myProjects(projects);
  // An Admin looking at someone else's project still gets its sections.
  const open = projects?.find((p) => p.id === openId);
  const listed = open && !mine.some((p) => p.id === open.id) ? [...mine, open] : mine;

  const top: PanelLinkItem[] = [{ label: "All projects", href: routes.projects, icon: LayoutGrid, count: projects?.length ?? null }];
  const yours = listed.map((project) => projectLink(project, openId, can("superadmin")));
  const current = useCurrentHref([...top, ...yours]);

  return (
    <>
      <PanelGroup items={top} current={current} />
      <PanelGroup label="Your projects" items={yours} current={current} />
    </>
  );
}

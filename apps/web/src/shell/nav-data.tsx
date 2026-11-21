"use client";

import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { HomeLogBook, HomeSummary, Project } from "@big-brain/types";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useViewer } from "@/shared/session/viewer";
import { useEntityFilter } from "./entity-filter";

interface NavDataValue {
  /** Active projects the person can see, for the entity filter. Null while loading or after an error. */
  projects: Project[] | null;
  /** This week's Log Book, as Home loads it. Null for the CEO (exempt), while loading or after an error. */
  log: HomeLogBook | null;
}

const NavDataContext = createContext<NavDataValue>({ projects: null, log: null });

/** Reload at most this often when the person moves between pages. */
const STALE_MS = 30_000;

/**
 * Data the Standard rail, context panel and toolbar share: the person's projects
 * (for "Your projects" and the project switcher) and this week's Log Book (the
 * week card). Loaded once by the shell, again when the entity filter changes,
 * and on navigation when older than 30 seconds.
 */
export function NavDataProvider({ children }: { children: ReactNode }) {
  const { viewer } = useViewer();
  const { entity } = useEntityFilter();
  const pathname = usePathname() ?? "/";
  const exempt = viewer.logBookExempt;
  const projects = useResource(() => api.projects.list({ entity }), [entity]);
  const home = useResource<HomeSummary | null>(() => (exempt ? Promise.resolve(null) : api.dashboard.home()), [exempt]);

  const loadedAt = useRef(Date.now());
  const { reload: reloadProjects } = projects;
  const { reload: reloadHome } = home;
  useEffect(() => {
    if (Date.now() - loadedAt.current < STALE_MS) return;
    loadedAt.current = Date.now();
    reloadProjects();
    reloadHome();
  }, [pathname, reloadProjects, reloadHome]);

  // Keep the last answer while a reload runs, so the panel does not flicker empty.
  const last = useRef<NavDataValue>({ projects: null, log: null });
  if (projects.status === "ready") last.current = { ...last.current, projects: projects.data };
  if (home.status === "ready") last.current = { ...last.current, log: home.data?.logBook ?? null };
  const { projects: shownProjects, log: shownLog } = last.current;
  const value = useMemo<NavDataValue>(() => ({ projects: shownProjects, log: shownLog }), [shownProjects, shownLog]);
  return <NavDataContext.Provider value={value}>{children}</NavDataContext.Provider>;
}

export function useNavData(): NavDataValue {
  return useContext(NavDataContext);
}

/** Projects the person belongs to (they have a role in them), in list order. */
export function myProjects(projects: Project[] | null): Project[] {
  return (projects ?? []).filter((project) => project.myRole !== null);
}

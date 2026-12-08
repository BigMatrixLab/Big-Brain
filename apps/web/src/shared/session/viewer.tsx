"use client";

import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import type { Level, Person } from "@big-brain/types";
import { api } from "@/shared/api/client";
import { useResource, type ResourceResult } from "@/shared/data/use-resource";

const RANK: Record<Level, number> = { member: 0, admin: 1, superadmin: 2 };

export interface ViewerContextValue {
  viewer: Person;
  /** True when the signed-in person has at least this level. */
  can: (level: Level) => boolean;
  reload: () => void;
}

const ViewerContext = createContext<ViewerContextValue | null>(null);

/** Loads the signed-in person once for the app shell. */
export function useViewerResource(): ResourceResult<Person> {
  return useResource(() => api.people.me(), []);
}

export function ViewerProvider({ viewer, reload, children }: { viewer: Person; reload: () => void; children: ReactNode }) {
  const can = useCallback((level: Level) => RANK[viewer.level] >= RANK[level], [viewer.level]);
  const value = useMemo(() => ({ viewer, can, reload }), [viewer, can, reload]);
  return <ViewerContext.Provider value={value}>{children}</ViewerContext.Provider>;
}

/** The signed-in person and a level check. Only inside the app shell. */
export function useViewer(): ViewerContextValue {
  const value = useContext(ViewerContext);
  if (!value) throw new Error("useViewer must be used inside the app shell");
  return value;
}

/** The signed-in person inside the app shell, or null outside it. */
export function useOptionalViewer(): ViewerContextValue | null {
  return useContext(ViewerContext);
}

export function hasLevel(person: Pick<Person, "level">, level: Level): boolean {
  return RANK[person.level] >= RANK[level];
}

"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useOffToday } from "@/modules/leave/components/off-today";

interface PeopleLinks {
  /** True when the API lets the viewer open this person's profile. */
  canOpen: (personId: string) => boolean;
  /** Dhaka day the person's approved leave ends, when today is a leave day the viewer may see. */
  onLeaveUntil: (personId: string) => string | null;
}

const NONE: PeopleLinks = { canOpen: () => false, onLeaveUntil: () => null };
const PeopleLinksContext = createContext<PeopleLinks>(NONE);

/**
 * Loads once, for the whole app shell, which profiles the viewer may open (GET /v1/people/openable) and who is
 * on leave today. Until the list arrives, and when it fails, every name stays plain text.
 */
export function PeopleLinksProvider({ children }: { children: ReactNode }) {
  const openable = useResource(() => api.people.openableProfiles(), []);
  const off = useOffToday();
  const value = useMemo<PeopleLinks>(() => {
    const ids = new Set(openable.status === "ready" ? openable.data.ids : []);
    const until = new Map<string, string>();
    if (off.status === "ready") for (const e of off.data) if (e.status === "approved") until.set(e.person.id, e.endOn);
    return { canOpen: (id) => ids.has(id), onLeaveUntil: (id) => until.get(id) ?? null };
  }, [openable, off]);
  return <PeopleLinksContext.Provider value={value}>{children}</PeopleLinksContext.Provider>;
}

export function usePeopleLinks(): PeopleLinks {
  return useContext(PeopleLinksContext);
}

"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { EntityId } from "@big-brain/types";
import { Building2 } from "lucide-react";
import { Button, IconButton, Menu, SegmentedControl } from "@big-brain/ui";
import { useViewer } from "@/shared/session/viewer";
import { SHELL_KEYS, useStoredValue } from "./storage";

/** "all" or one entity. Dashboards and lists below the toolbar filter by it. */
export type EntityFilter = "all" | EntityId;

export const ENTITY_FILTER_OPTIONS: { value: EntityFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "solutions", label: "Company" },
  { value: "lab", label: "Lab" },
];

export function parseEntityFilter(raw: string | null): EntityFilter {
  return raw === "solutions" || raw === "lab" ? raw : "all";
}

interface EntityFilterValue {
  /** Always "all" for Members, who do not see the filter. */
  entity: EntityFilter;
  setEntity: (entity: EntityFilter) => void;
  /** True when the toolbar shows the filter (Admin and Superadmin). */
  available: boolean;
}

const EntityFilterContext = createContext<EntityFilterValue | null>(null);

export function EntityFilterProvider({ children }: { children: ReactNode }) {
  const { can } = useViewer();
  const [stored, setEntity] = useStoredValue<EntityFilter>(SHELL_KEYS.entity, parseEntityFilter, "all");
  const available = can("admin");
  const value = useMemo(
    () => ({ entity: available ? stored : ("all" as const), setEntity, available }),
    [available, stored, setEntity],
  );
  return <EntityFilterContext.Provider value={value}>{children}</EntityFilterContext.Provider>;
}

/**
 * The toolbar's entity filter (All, Company, Lab), remembered in this browser.
 *
 *   const { entity } = useEntityFilter();
 *   useResource(() => api.dashboard.get({ entity }), [entity]);
 */
export function useEntityFilter(): EntityFilterValue {
  const value = useContext(EntityFilterContext);
  if (!value) throw new Error("useEntityFilter must be used inside the app shell");
  return value;
}

/** Tabs on wide screens, a menu button on narrow ones. Admin and Superadmin only. */
export function EntityFilterControl() {
  const { entity, setEntity, available } = useEntityFilter();
  if (!available) return null;
  const currentLabel = ENTITY_FILTER_OPTIONS.find((o) => o.value === entity)?.label ?? "All";
  return (
    <>
      <SegmentedControl<EntityFilter>
        look="tabs"
        className="hidden standard:border-0 xl:inline-flex"
        // The whole tab track is 32px tall in FUI (2px padding), matching search.
        optionClassName="h-8 fui:h-7"
        label="Entity"
        value={entity}
        onValueChange={setEntity}
        options={ENTITY_FILTER_OPTIONS}
      />
      <span className="xl:hidden">
        <Menu
          label="Entity"
          align="end"
          items={ENTITY_FILTER_OPTIONS.map((option) => ({
            id: option.value,
            kind: "radio" as const,
            label: option.value === "all" ? "All entities" : option.label,
            checked: option.value === entity,
            onSelect: () => setEntity(option.value),
          }))}
          trigger={
            <Button variant="ghost" size="sm" menu aria-label={`Entity: ${currentLabel}`} className="max-sm:hidden">
              {currentLabel}
            </Button>
          }
        />
      </span>
      {/* Phones: an icon button, so the title keeps the room. A dot shows when Company or Lab is picked. */}
      <span className="relative inline-flex sm:hidden">
        <Menu
          label="Entity"
          align="end"
          items={ENTITY_FILTER_OPTIONS.map((option) => ({
            id: option.value,
            kind: "radio" as const,
            label: option.value === "all" ? "All entities" : option.label,
            checked: option.value === entity,
            onSelect: () => setEntity(option.value),
          }))}
          trigger={<IconButton label={`Entity: ${currentLabel}`} icon={Building2} />}
        />
        {entity !== "all" ? (
          <span aria-hidden className="pointer-events-none absolute right-1.5 top-1.5 size-2 rounded-pill bg-accent" />
        ) : null}
      </span>
    </>
  );
}

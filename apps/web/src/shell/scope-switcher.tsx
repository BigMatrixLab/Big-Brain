"use client";

import { Building2, ChevronsUpDown, FlaskConical } from "lucide-react";
import { Menu } from "@big-brain/ui";
import { useEntityFilter, type EntityFilter } from "./entity-filter";

const SCOPES: { value: EntityFilter; name: string; meta: string; description: string }[] = [
  { value: "all", name: "Solutions and Lab", meta: "Showing both entities", description: "Everything you can see" },
  { value: "solutions", name: "Solutions", meta: "Big-Matrix Solutions only", description: "Big-Matrix Solutions only" },
  { value: "lab", name: "Lab", meta: "Big-Matrix R&D Lab only", description: "Big-Matrix R&D Lab only" },
];

function ScopeMark({ value }: { value: EntityFilter }) {
  if (value === "solutions") return <Building2 className="bb-ico" aria-hidden />;
  if (value === "lab") return <FlaskConical className="bb-ico" aria-hidden />;
  return <span className="bb-logo" aria-hidden />;
}

/**
 * The entity filter as the context panel's first control (Standard, 768px and
 * up). Same state as the toolbar's All / Solutions / Lab control; Members, who
 * do not get the filter, get no switcher.
 */
export function ScopeSwitcher() {
  const { entity, setEntity, available } = useEntityFilter();
  if (!available) return null;
  const current = SCOPES.find((scope) => scope.value === entity) ?? SCOPES[0]!;
  return (
    <Menu
      label="Entity"
      align="start"
      className="bb-scope__menu"
      items={SCOPES.map((scope) => ({
        id: scope.value,
        kind: "radio" as const,
        label: scope.name,
        description: scope.description,
        leading: (
          <span className="bb-scope__menumark">
            <ScopeMark value={scope.value} />
          </span>
        ),
        checked: scope.value === entity,
        onSelect: () => setEntity(scope.value),
      }))}
      trigger={
        <button type="button" className="bb-scope" aria-label={`Entity: ${current.name}`}>
          <span className="bb-scope__mark">
            <ScopeMark value={current.value} />
          </span>
          <span className="bb-scope__text" aria-hidden>
            <span className="bb-scope__name">{current.name}</span>
            <span className="bb-scope__meta">{current.meta}</span>
          </span>
          <ChevronsUpDown className="bb-ico" aria-hidden />
        </button>
      }
    />
  );
}

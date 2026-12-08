"use client";

import { useId, useState } from "react";
import { SearchX } from "lucide-react";
import type { ChatPerson } from "@big-brain/types";
import { Avatar, Checkbox, RoleBadge, SearchField } from "@big-brain/ui";

export interface PeoplePickerProps {
  people: ChatPerson[];
  selected: string[];
  onChange: (ids: string[]) => void;
  /** Visible label above the list. */
  legend: string;
  max?: number;
  error?: string | null;
  /** A shorter list, for dialogs that show two pickers. */
  compact?: boolean;
}

/** Search plus a checkbox list of people, for new messages and private channels. */
export function PeoplePicker({ people, selected, onChange, legend, max, error, compact = false }: PeoplePickerProps) {
  const [query, setQuery] = useState("");
  const legendId = useId();
  const q = query.trim().toLowerCase();
  const shown = q ? people.filter((p) => p.name.toLowerCase().includes(q) || p.role.name.toLowerCase().includes(q)) : people;
  const full = max !== undefined && selected.length >= max;

  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0" aria-describedby={error ? `${legendId}-error` : undefined}>
      <legend id={legendId} className="bb-label mb-1 p-0">
        {legend}
        {selected.length > 0 ? <span className="bb-muted font-normal">{` · ${selected.length} picked`}</span> : null}
      </legend>
      <SearchField label="Find people" placeholder="Find people by name or role" value={query} onValueChange={setQuery} className="w-full" />
      <ul className={`m-0 flex ${compact ? "max-h-44" : "max-h-64"} list-none flex-col gap-0.5 overflow-y-auto rounded-control border border-separator p-1`} aria-labelledby={legendId}>
        {shown.map((p) => {
          const checked = selected.includes(p.id);
          return (
            <li key={p.id} className="rounded-md hover:bg-surface-raised">
              <Checkbox
                checked={checked}
                disabled={!checked && full}
                onCheckedChange={(on) => onChange(on ? [...selected, p.id] : selected.filter((id) => id !== p.id))}
                className="flex w-full min-w-0 items-center gap-2.5 px-2 py-1.5"
                label={
                  <>
                    <Avatar name={p.name} src={p.avatarUrl} color={p.role.color} size="sm" presence={p.presence} />
                    <span className="min-w-0 flex-1 truncate type-ui">{p.name}</span>
                    <RoleBadge role={p.role} className="hidden sm:inline-flex" />
                  </>
                }
              />
            </li>
          );
        })}
        {shown.length === 0 && (
          <li className="bb-muted flex items-center gap-2 px-2 py-3 text-[13px]">
            <SearchX className="bb-ico" aria-hidden />
            Nobody matches &ldquo;{query}&rdquo;
          </li>
        )}
      </ul>
      {error && (
        <p id={`${legendId}-error`} className="bb-field__error m-0" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

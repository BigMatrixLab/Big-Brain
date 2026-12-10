"use client";

import { useId, useState } from "react";
import { Ban, SearchX } from "lucide-react";
import type { ChatPerson } from "@big-brain/types";
import { Avatar, Checkbox, RoleBadge, SearchField, cx } from "@big-brain/ui";

export interface PeoplePickerProps {
  people: ChatPerson[];
  selected: string[];
  onChange: (ids: string[]) => void;
  /** Visible label above the list. */
  legend: string;
  /** One line under the label, saying what picking someone does. */
  description?: string;
  max?: number;
  error?: string | null;
  /** A shorter list, for dialogs that show two pickers. */
  compact?: boolean;
  /**
   * "danger": picking someone takes something away (a block list). The picker sits in a red-tinted panel with a Ban
   * icon, picked rows turn red and the count says how many are blocked, so it never reads as a list of who may join.
   */
  tone?: "default" | "danger";
}

/** Search plus a checkbox list of people, for new messages, private channels and meeting room access. */
export function PeoplePicker({ people, selected, onChange, legend, description, max, error, compact = false, tone = "default" }: PeoplePickerProps) {
  const [query, setQuery] = useState("");
  const legendId = useId();
  const danger = tone === "danger";
  const q = query.trim().toLowerCase();
  const shown = q ? people.filter((p) => p.name.toLowerCase().includes(q) || p.role.name.toLowerCase().includes(q)) : people;
  const full = max !== undefined && selected.length >= max;
  const describedBy = [description ? `${legendId}-desc` : null, error ? `${legendId}-error` : null].filter(Boolean).join(" ") || undefined;

  const picker = (
    <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0" aria-describedby={describedBy}>
      <legend id={legendId} className={cx("bb-label mb-1 p-0", danger && "bb-pickzone__legend")}>
        {danger ? <Ban className="bb-ico" aria-hidden /> : null}
        {legend}
        {selected.length > 0 ? <span className={cx("font-normal", danger ? "bb-pickzone__count" : "bb-muted")}>{` · ${selected.length} ${danger ? "blocked" : "picked"}`}</span> : null}
      </legend>
      {description ? (
        <p id={`${legendId}-desc`} className={cx("m-0 -mt-1 text-[13px]", danger ? "bb-pickzone__desc" : "bb-muted")}>
          {description}
        </p>
      ) : null}
      <SearchField label="Find people" placeholder="Find people by name or role" value={query} onValueChange={setQuery} className="w-full" />
      <ul className={`m-0 flex ${compact ? "max-h-44" : "max-h-64"} list-none flex-col gap-0.5 overflow-y-auto rounded-control border border-separator p-1`} aria-labelledby={legendId}>
        {shown.map((p) => {
          const checked = selected.includes(p.id);
          return (
            <li key={p.id} className={cx("rounded-md hover:bg-surface-raised", danger && checked && "bb-pickzone__picked")}>
              <Checkbox
                checked={checked}
                disabled={!checked && full}
                onCheckedChange={(on) => onChange(on ? [...selected, p.id] : selected.filter((id) => id !== p.id))}
                className="flex w-full min-w-0 items-center gap-2.5 px-2 py-1.5"
                label={
                  <>
                    <Avatar name={p.name} src={p.avatarUrl} color={p.role.color} size="sm" presence={p.presence} />
                    <span className="min-w-0 flex-1 truncate type-ui">{p.name}</span>
                    {danger && checked ? (
                      <span className="bb-pickzone__tag">
                        <Ban className="bb-ico" aria-hidden />
                        Blocked
                      </span>
                    ) : null}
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

  return danger ? <div className="bb-pickzone bb-pickzone--danger">{picker}</div> : picker;
}

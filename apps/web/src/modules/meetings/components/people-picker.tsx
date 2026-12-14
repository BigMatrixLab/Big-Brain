"use client";

import { useId, useMemo } from "react";
import { CircleAlert, UserPlus, Users } from "lucide-react";
import type { PersonRef } from "@big-brain/types";
import { Avatar, AvatarStack, Button, Chip, Menu, type MenuEntry, Note } from "@big-brain/ui";

export interface PeoplePickerProps {
  /** Everyone who may be invited, in display order. */
  candidates: PersonRef[];
  value: string[];
  onChange: (ids: string[]) => void;
  /** "Invite everyone in Scriptor": adds these ids at once. */
  everyone?: { label: string; ids: string[] };
  error?: string;
  /** Runs when the person leaves the picker, for blur validation. */
  onBlur?: () => void;
  id?: string;
  /** The field's label; "Invitees" by default. */
  label?: string;
  /** Shown while nobody is picked. */
  emptyHint?: string;
  /** The word after the count of chosen people: "3 invited" by default. */
  countWord?: string;
}

/**
 * Invitee picker: a searchable menu of people with checkboxes, the chosen
 * people as removable chips, and an avatar stack summary. The Menu keeps
 * keyboard support (arrows, type to search, Space to toggle, Escape).
 */
export function PeoplePicker({
  candidates,
  value,
  onChange,
  everyone,
  error,
  onBlur,
  id,
  label = "Invitees",
  emptyHint = "Nobody yet. Invitees get an email and a message from you.",
  countWord = "invited",
}: PeoplePickerProps) {
  const autoId = useId();
  const baseId = id ?? autoId;
  const chosen = useMemo(() => value.map((v) => candidates.find((c) => c.id === v)).filter((p): p is PersonRef => Boolean(p)), [value, candidates]);
  const missingEveryone = everyone ? everyone.ids.filter((v) => !value.includes(v)) : [];

  const toggle = (personId: string) => onChange(value.includes(personId) ? value.filter((v) => v !== personId) : [...value, personId]);

  const items: MenuEntry[] = candidates.map((person) => ({
    id: person.id,
    kind: "checkbox",
    label: person.name,
    description: person.role.name,
    checked: value.includes(person.id),
    leading: <Avatar name={person.name} color={person.role.color} src={person.avatarUrl} size="sm" />,
    onSelect: () => toggle(person.id),
  }));

  return (
    <fieldset
      className="m-0 flex min-w-0 flex-col gap-2.5 border-0 p-0"
      aria-describedby={error ? `${baseId}-error` : undefined}
      aria-invalid={error ? true : undefined}
      onBlur={(event) => {
        if (onBlur && !event.currentTarget.contains(event.relatedTarget as Node | null)) onBlur();
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <legend className="bb-label float-left p-0">{label}</legend>
        {chosen.length > 0 && (
          <span className="flex items-center gap-2">
            <AvatarStack
              people={chosen.map((p) => ({ id: p.id, name: p.name, color: p.role.color, src: p.avatarUrl }))}
              size="sm"
              noun="invitees"
            />
            <span className="bb-muted type-meta" aria-hidden>
              {chosen.length} {countWord}
            </span>
          </span>
        )}
      </div>

      {chosen.length > 0 ? (
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label={`${chosen.length} ${countWord}`}>
          {chosen.map((person) => (
            <li key={person.id}>
              <Chip label={person.name} swatch={person.role.color} onRemove={() => toggle(person.id)} removeLabel={`Remove ${person.name}`} />
            </li>
          ))}
        </ul>
      ) : (
        <Note>{emptyHint}</Note>
      )}

      <div className="flex flex-wrap gap-2">
        <Menu
          label={`Choose ${label.toLowerCase()}`}
          searchPlaceholder="Search people"
          emptyText="Nobody matches that name"
          items={items}
          trigger={
            <Button size="sm" variant="secondary" icon={UserPlus} menu>
              Add people
            </Button>
          }
        />
        {everyone && missingEveryone.length > 0 && (
          <Button size="sm" variant="ghost" icon={Users} onClick={() => onChange([...value, ...missingEveryone])}>
            {everyone.label}
          </Button>
        )}
      </div>

      {error && (
        <p id={`${baseId}-error`} className="bb-field__error m-0">
          <CircleAlert className="bb-ico" aria-hidden />
          {error}
        </p>
      )}
    </fieldset>
  );
}

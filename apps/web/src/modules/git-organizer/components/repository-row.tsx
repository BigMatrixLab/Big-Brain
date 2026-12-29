"use client";

import type { DragEvent } from "react";
import { Archive, ChevronDown, Ellipsis, ExternalLink, FolderInput, GripVertical, Lock, Pencil, SearchX } from "lucide-react";
import { formatDate, formatRelative } from "@big-brain/shared";
import type { GitEnvironment, GitProject, GitRepository, GitRepositoryInput } from "@big-brain/types";
import { Chip, cx, IconButton, Menu } from "@big-brain/ui";
import { ENVIRONMENT_LABEL } from "../lib/organizer";
import { MoveMenu, type MoveMenuProps } from "./move-menu";

const MONTH_MS = 30 * 86_400_000;
/** With the year once it is a month old: that is how an abandoned repository shows. */
const pushedWords = (at: string) => (Date.now() - Date.parse(at) < MONTH_MS ? formatRelative(at) : formatDate(at));

const TAG = "bb-tag bb-tag--neutral";

/** Language, Fork and Public, as badges. */
function FactTags({ repository: r }: { repository: GitRepository }) {
  return (
    <>
      {r.language ? (
        <span className={cx(TAG, "min-w-0")} title={r.language}>
          <span className="truncate">{r.language}</span>
        </span>
      ) : null}
      {r.fork ? <span className={cx(TAG, "shrink-0")}>Fork</span> : null}
      {r.private ? null : <span className={cx(TAG, "shrink-0")}>Public</span>}
    </>
  );
}

/** When it was last pushed to, as a badge. `words` puts "Pushed" in front, where no column says so. */
function PushedTag({ at, words }: { at: string | null; words?: boolean }) {
  return (
    <span className={cx(TAG, "shrink-0")} title={at ? `Last push ${formatDate(at)}` : undefined}>
      {at ? (
        <span>
          <span className={cx(!words && "bb-sr")}>Pushed </span>
          {pushedWords(at)}
        </span>
      ) : (
        "Never pushed"
      )}
    </span>
  );
}

/** The name, linked to GitHub, with what GitHub says about it. For a project's Overview. */
export function RepositoryName({ repository: r }: { repository: GitRepository }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <a href={r.url} target="_blank" rel="noopener noreferrer" draggable={false} className="type-ui min-w-0 text-text no-underline [overflow-wrap:anywhere] hover:underline focus-visible:shadow-focus">
          <span className="font-semibold">{r.name}</span>
          <span className="bb-sr"> on GitHub (opens in a new tab)</span>
        </a>
        {r.private ? <Lock className="bb-ico bb-muted" role="img" aria-label="Private" /> : null}
        {r.archived && !r.missingSince ? <Chip icon={Archive} label="Archived on GitHub" /> : null}
        {r.missingSince ? <Chip icon={SearchX} label="Not found on GitHub" className="text-danger" /> : null}
      </span>
      {r.description ? <span className="bb-muted type-meta [overflow-wrap:anywhere]">{r.description}</span> : null}
      {r.note ? (
        <span className="type-meta [overflow-wrap:anywhere]">
          <span className="font-semibold">Note:</span> {r.note}
        </span>
      ) : null}
      <span className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5">
        <FactTags repository={r} />
        <PushedTag at={r.pushedAt} words />
      </span>
    </div>
  );
}

/** A label that is also its own editor: press it to choose another, or None. On touch screens it stays slim, with a 44px touch area. */
function LabelMenu<V extends string>({ field, value, labels, onChange }: { field: string; value: V | null; labels: Record<V, string>; onChange: (next: V | null) => void }) {
  const choices = Object.keys(labels) as V[];
  return (
    <Menu
      align="end"
      label={field}
      trigger={
        <button
          type="button"
          className={cx(
            "bb-chip relative cursor-pointer focus-visible:shadow-focus pointer-coarse:after:absolute pointer-coarse:after:-inset-x-0.5 pointer-coarse:after:-inset-y-2 pointer-coarse:after:content-['']",
            "whitespace-nowrap @xl:w-27 @xl:justify-between",
            !value && "text-text-muted",
          )}
          aria-label={`${field}: ${value ? labels[value] : "none"}`}
        >
          {value ? labels[value] : field}
          <ChevronDown className="bb-ico" aria-hidden />
        </button>
      }
      items={[
        ...choices.map((id) => ({ kind: "radio" as const, id, label: labels[id], checked: value === id, onSelect: () => onChange(id) })),
        { kind: "radio" as const, id: "none", label: "None", checked: value === null, onSelect: () => onChange(null) },
      ]}
    />
  );
}

export interface RepositoryRowProps {
  repository: GitRepository;
  /** Its git project's name, where repositories of several are listed together. */
  place?: string;
  projects: GitProject[];
  selected: boolean;
  /** Being dragged now. */
  dragged: boolean;
  onSelect: (shift: boolean) => void;
  onDragStart: (event: DragEvent) => void;
  onDragEnd: () => void;
  onMove: MoveMenuProps["onMove"];
  onNew: MoveMenuProps["onNew"];
  onNote: () => void;
  onLabel: (input: GitRepositoryInput) => void;
}

/** One repository. A single line where there is room, two in a narrow column, stacked on phones (container queries on the list). */
export function RepositoryRow({ repository: r, place, projects, selected, dragged, onSelect, onDragStart, onDragEnd, onMove, onNew, onNote, onLabel }: RepositoryRowProps) {
  const state = r.missingSince ? "Not found on GitHub" : r.archived ? "Archived on GitHub" : null;
  const StateIcon = r.missingSince ? SearchX : Archive;
  const stateTag = state ? (
    <span className={cx("mr-2", r.missingSince ? "text-danger" : "text-text")}>
      <StateIcon className="bb-ico mr-1 inline align-[-3px]" aria-hidden />
      {r.missingSince ? "Not found" : "Archived"}
      <span className="@xl:sr-only"> on GitHub</span>
    </span>
  ) : null;
  const about = (
    <>
      {place ? <span className="text-text">{place}</span> : null}
      {place && (r.note || r.description) ? " · " : null}
      {r.note ? <span className="text-text">Note: {r.note}</span> : null}
      {r.note && r.description ? " · " : null}
      {r.description}
    </>
  );
  const hasAbout = Boolean(place || r.note || r.description);
  const aboutTitle = [state, place, r.note, r.description].filter(Boolean).join(" · ");
  return (
    <li
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className={cx(
        "relative flex flex-wrap items-center gap-x-3 gap-y-2.5 border-0 border-t border-solid border-separator px-3 py-3 first:border-t-0 @xl:min-h-12 @xl:flex-nowrap @xl:py-1.5",
        selected ? "bg-accent-soft" : "pointer-fine:hover:bg-surface-raised",
        dragged && "opacity-50",
      )}
    >
      <GripVertical className="bb-ico bb-muted hidden shrink-0 cursor-grab pointer-fine:block" aria-hidden />
      <label className="bb-check shrink-0 self-start @xl:self-center">
        <input type="checkbox" checked={selected} onChange={(e) => onSelect((e.nativeEvent as MouseEvent).shiftKey)} aria-label={`Select ${r.name}`} />
      </label>
      <div className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">
        {/* On phones the menu is in the corner beside the name. */}
        <div className="flex min-w-0 items-center gap-2 @max-xl:pr-8">
          <a href={r.url} target="_blank" rel="noopener noreferrer" draggable={false} title={r.name} className="type-ui min-w-0 truncate text-text no-underline hover:underline focus-visible:shadow-focus">
            <span className="font-semibold">{r.name}</span>
            <span className="bb-sr"> on GitHub (opens in a new tab)</span>
          </a>
          {r.private ? <Lock className="bb-ico bb-muted shrink-0" role="img" aria-label="Private" /> : null}
          {hasAbout || state ? (
            <span className="bb-muted type-meta hidden min-w-0 flex-1 truncate @4xl:block" title={aboutTitle}>
              {stateTag}
              {about}
            </span>
          ) : null}
        </div>
        {hasAbout ? (
          <span className="bb-muted type-meta line-clamp-2 pr-8 [overflow-wrap:anywhere] @xl:hidden" title={aboutTitle}>
            {about}
          </span>
        ) : null}
        {/* In a narrow column everything else shares one line. */}
        <span className="flex min-w-0 flex-wrap items-center gap-1.5 @xl:flex-nowrap @4xl:hidden">
          {state ? <span className="type-meta shrink-0">{stateTag}</span> : null}
          <FactTags repository={r} />
          <PushedTag at={r.pushedAt} words />
          {hasAbout ? (
            <span className="bb-muted type-meta hidden min-w-0 flex-1 truncate @xl:block" title={aboutTitle}>
              {about}
            </span>
          ) : null}
        </span>
      </div>
      <span className="hidden w-44 shrink-0 items-center gap-1.5 overflow-hidden @4xl:flex">
        <FactTags repository={r} />
      </span>
      <span className="hidden w-34 shrink-0 items-center @4xl:flex">
        <PushedTag at={r.pushedAt} />
      </span>
      {/* Phones: under the name, in line with it; the menu stays in the top corner. */}
      <div className="flex shrink-0 items-center gap-1.5 @4xl:w-57.5 @4xl:justify-end @max-xl:basis-full @max-xl:pl-7">
        <LabelMenu<GitEnvironment> field="Environment" value={r.environment} labels={ENVIRONMENT_LABEL} onChange={(environment) => onLabel({ environment })} />
        <MoveMenu
          repositories={[r]}
          projects={projects}
          onMove={onMove}
          onNew={onNew}
          trigger={
            <button type="button" aria-label={`Move ${r.name}`} className="bb-chip relative cursor-pointer text-text focus-visible:shadow-focus pointer-coarse:after:absolute pointer-coarse:after:-inset-x-0.5 pointer-coarse:after:-inset-y-2 pointer-coarse:after:content-['']">
              <FolderInput className="bb-ico" aria-hidden />
              Move
            </button>
          }
        />
        <span className="@max-xl:absolute @max-xl:top-1.5 @max-xl:right-1.5">
          <Menu
            align="end"
            trigger={<IconButton icon={Ellipsis} size="sm" label={`Actions for ${r.name}`} />}
            items={[
              { id: "note", label: r.note ? "Edit note" : "Add note", icon: Pencil, onSelect: onNote },
              { id: "open", label: "Open on GitHub", icon: ExternalLink, onSelect: () => window.open(r.url, "_blank", "noopener,noreferrer") },
            ]}
          />
        </span>
      </div>
    </li>
  );
}

"use client";

import { Archive, ChevronDown, Ellipsis, ExternalLink, FolderInput, GripVertical, Lock, Pencil, SearchX } from "lucide-react";
import { formatDate, formatRelative } from "@big-brain/shared";
import type { GitEnvironment, GitRepository, GitRepositoryInput, GitVersion } from "@big-brain/types";
import { Chip, cx, IconButton, Menu } from "@big-brain/ui";
import { startRepositoryDrag } from "../lib/drag";
import { ENVIRONMENT_LABEL, VERSION_LABEL } from "../lib/organizer";

const MONTH_MS = 30 * 86_400_000;
/** With the year once it is a month old: that is how an abandoned repository shows. */
const pushedWords = (at: string) => (Date.now() - Date.parse(at) < MONTH_MS ? formatRelative(at) : formatDate(at));

/** The name, linked to GitHub, with what GitHub says about it. Also used on a project's Overview. */
export function RepositoryName({ repository: r }: { repository: GitRepository }) {
  const facts = [r.language, r.fork ? "Fork" : null, r.private ? null : "Public"].filter(Boolean);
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
      <span className="bb-muted type-meta">
        {facts.map((f) => `${f} · `).join("")}
        {r.pushedAt ? <span title={formatDate(r.pushedAt)}>Pushed {pushedWords(r.pushedAt)}</span> : "Never pushed"}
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
        <button type="button" className={cx("bb-chip relative cursor-pointer focus-visible:shadow-focus pointer-coarse:after:absolute pointer-coarse:after:-inset-x-0.5 pointer-coarse:after:-inset-y-2 pointer-coarse:after:content-['']", !value && "text-text-muted")} aria-label={`${field}: ${value ? labels[value] : "none"}`}>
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
  selected: boolean;
  onSelect: () => void;
  /** The repositories a drag from this row moves. */
  dragIds: () => string[];
  onMove: () => void;
  onNote: () => void;
  onLabel: (input: GitRepositoryInput) => void;
}

export function RepositoryRow({ repository: r, selected, onSelect, dragIds, onMove, onNote, onLabel }: RepositoryRowProps) {
  return (
    <li
      draggable
      onDragStart={(e) => startRepositoryDrag(e, dragIds())}
      className={cx("relative flex flex-wrap items-start gap-x-3 gap-y-2.5 border-0 border-t border-solid border-separator px-3 py-3 first:border-t-0 sm:flex-nowrap", selected && "bg-accent-soft")}
    >
      <GripVertical className="bb-ico bb-muted mt-1 hidden shrink-0 cursor-grab pointer-fine:block" aria-hidden />
      <label className="bb-check mt-0.5 shrink-0">
        <input type="checkbox" checked={selected} onChange={onSelect} aria-label={`Select ${r.name}`} />
      </label>
      <div className="min-w-0 flex-1 basis-40 max-sm:pr-10">
        <RepositoryName repository={r} />
      </div>
      {/* Phones: the labels sit under the name, in line with it; the menu stays in the top corner. */}
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 max-sm:basis-full max-sm:pl-7 sm:ml-auto sm:justify-end">
        <LabelMenu<GitEnvironment> field="Environment" value={r.environment} labels={ENVIRONMENT_LABEL} onChange={(environment) => onLabel({ environment })} />
        <LabelMenu<GitVersion> field="Version" value={r.version} labels={VERSION_LABEL} onChange={(version) => onLabel({ version })} />
        <span className="max-sm:absolute max-sm:top-1.5 max-sm:right-1.5">
        <Menu
          align="end"
          trigger={<IconButton icon={Ellipsis} size="sm" label={`Actions for ${r.name}`} />}
          items={[
            { id: "move", label: "Move to...", icon: FolderInput, onSelect: onMove },
            { id: "note", label: r.note ? "Edit note" : "Add note", icon: Pencil, onSelect: onNote },
            { id: "open", label: "Open on GitHub", icon: ExternalLink, onSelect: () => window.open(r.url, "_blank", "noopener,noreferrer") },
          ]}
        />
        </span>
      </div>
    </li>
  );
}

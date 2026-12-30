"use client";

import type { LucideIcon } from "lucide-react";
import { CircleDashed, FolderGit2, List, Plus } from "lucide-react";
import type { GitOrganizerView } from "@big-brain/types";
import { Button, cx, SelectControl } from "@big-brain/ui";
import { useDragOrder } from "@/shared/order/use-drag-order";
import { useRepositoryDrop } from "../lib/drag";
import { countWords, type Shelf } from "../lib/organizer";

interface RailProps {
  view: GitOrganizerView;
  shelf: Shelf;
  onShelf: (next: Shelf) => void;
  /** How many repositories are being dragged now; 0 when none. */
  dragging: number;
  /** Another button is the main one now, so the phone's New git project is not solid. */
  quietNew: boolean;
  /** Repositories dropped on a git project, or on Unsorted (null). */
  onDrop: (ids: string[], gitProjectId: string | null) => void;
  /** The git projects' ids in their new order. */
  onReorder: (ids: string[]) => void;
  /** New git project: from the repositories dropped on it, or an empty one. */
  onNew: (ids: string[]) => void;
}

/** The shelves: everything, Unsorted, and each git project. A list beside the repositories that take dropped ones and change colour under the pointer; a dropdown on phones. */
export function ShelfRail({ view, shelf, onShelf, dragging, quietNew, onDrop, onReorder, onNew }: RailProps) {
  const order = useDragOrder({ list: "git-projects", ids: view.projects.map((p) => p.id), onReorder });
  const count = (id: string | null) => view.repositories.filter((r) => r.gitProjectId === id).length;
  const unsorted = count(null);

  return (
    <>
      {/* Phones have New git project beside the list picker; from sm up it is in the page header. */}
      <div className="flex min-w-0 items-center gap-2 lg:hidden">
        <SelectControl
          className="min-w-0 flex-1"
          aria-label="Show"
          value={shelf}
          onChange={(e) => onShelf(e.target.value)}
          searchable
          options={[
            { value: "all", label: `All (${view.repositories.length})` },
            { value: "unsorted", label: `Unsorted (${unsorted})` },
            ...view.projects.map((p) => ({ value: p.id, label: `${p.name} (${count(p.id)})` })),
          ]}
        />
        <Button className="shrink-0 sm:hidden" variant={quietNew ? "secondary" : "solid"} icon={Plus} onClick={() => onNew([])}>
          New git project
        </Button>
      </div>
      <nav aria-label="Git projects" className="hidden max-h-full flex-col gap-1 overflow-y-auto lg:flex">
        <RailItem icon={List} label="All repositories" count={view.repositories.length} current={shelf === "all"} onClick={() => onShelf("all")} faded={dragging > 0} />
        <RailItem icon={CircleDashed} label="Unsorted" count={unsorted} current={shelf === "unsorted"} dragging={dragging} onClick={() => onShelf("unsorted")} onDrop={(ids) => onDrop(ids, null)} />
        <p className={cx("bb-label m-0 px-3 pb-1 pt-4", dragging > 0 && "text-accent-text")}>{dragging > 0 ? `Drop ${countWords(dragging)} on a git project` : "Git projects"}</p>
        {view.projects.map((p) => (
          <div key={p.id} className="relative shrink-0 data-dragged:opacity-50" {...order.itemProps(p.id, p.name)}>
            <RailItem icon={FolderGit2} label={p.name} count={count(p.id)} current={shelf === p.id} dragging={dragging} onClick={() => onShelf(p.id)} onDrop={(ids) => onDrop(ids, p.id)} />
          </div>
        ))}
        <RailItem icon={Plus} label={dragging > 0 ? `New git project from ${dragging === 1 ? "this" : "these"}` : "New git project"} dragging={dragging} onClick={() => onNew([])} onDrop={onNew} dashed />
      </nav>
    </>
  );
}

interface RailItemProps {
  icon: LucideIcon;
  label: string;
  count?: number;
  current?: boolean;
  dragging?: number;
  onClick: () => void;
  onDrop?: (ids: string[]) => void;
  /** The place to make a new one. */
  dashed?: boolean;
  faded?: boolean;
}

function RailItem({ icon: Icon, label, count, current, dragging = 0, onClick, onDrop, dashed, faded }: RailItemProps) {
  const drop = useRepositoryDrop(onDrop ?? (() => undefined));
  const over = drop.over && dragging > 0;
  return (
    <button
      type="button"
      aria-current={current ? "true" : undefined}
      onClick={onClick}
      {...(onDrop ? drop.props : {})}
      className={cx(
        "type-ui flex min-h-10 w-full shrink-0 cursor-pointer items-center gap-2.5 rounded-control border px-3 py-1.5 text-left hover:text-text focus-visible:shadow-focus",
        dashed ? "border-dashed" : "border-solid",
        // One of each kind, so the classes never compete.
        over ? "border-accent" : dashed ? "border-separator" : "border-transparent",
        over ? "bg-accent-soft" : current ? "bg-surface-raised" : "bg-transparent hover:bg-surface-raised",
        current || over ? "text-text" : "text-text-muted",
        faded && "opacity-50",
      )}
    >
      <Icon className="bb-ico pointer-events-none shrink-0" aria-hidden />
      <span className={cx("pointer-events-none min-w-0 flex-1 truncate", current && "font-semibold")}>{label}</span>
      {over ? (
        <span className="bb-mono type-meta pointer-events-none shrink-0 text-accent-text">+{dragging}</span>
      ) : count !== undefined ? (
        <span className="bb-mono type-meta pointer-events-none shrink-0">
          {count}
          <span className="bb-sr"> {count === 1 ? "repository" : "repositories"}</span>
        </span>
      ) : null}
    </button>
  );
}

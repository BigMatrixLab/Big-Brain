"use client";

import { useLayoutEffect, useRef } from "react";
import type { LucideIcon } from "lucide-react";
import { CircleDashed, FolderGit2, List, Plus } from "lucide-react";
import type { GitOrganizerView } from "@big-brain/types";
import { cx, SelectControl } from "@big-brain/ui";
import { useRepositoryDrop } from "../lib/drag";
import { countWords, type Shelf } from "../lib/organizer";

interface RailProps {
  view: GitOrganizerView;
  shelf: Shelf;
  onShelf: (next: Shelf) => void;
  /** How many repositories are being dragged now; 0 when none. */
  dragging: number;
  /** Repositories dropped on a git project, or on Unsorted (null). */
  onDrop: (ids: string[], gitProjectId: string | null) => void;
  /** New git project: from the repositories dropped on it, or an empty one. */
  onNew: (ids: string[]) => void;
}

/** The shelves: everything, Unsorted, and each git project. A list beside the repositories whose drop targets grow during a drag; a dropdown on phones. */
export function ShelfRail({ view, shelf, onShelf, dragging, onDrop, onNew }: RailProps) {
  const count = (id: string | null) => view.repositories.filter((r) => r.gitProjectId === id).length;
  const unsorted = count(null);
  const rail = useRef<HTMLElement>(null);

  // During a drag the rail fills the window down from where it stands, so its targets have room to grow.
  useLayoutEffect(() => {
    const el = rail.current;
    if (!el || !dragging) return;
    el.style.height = `${Math.max(240, window.innerHeight - Math.max(0, el.getBoundingClientRect().top) - 24)}px`;
    return () => {
      el.style.height = "";
    };
  }, [dragging]);

  return (
    <>
      <SelectControl
        className="lg:hidden"
        aria-label="Show"
        value={shelf}
        onChange={(e) => onShelf(e.target.value)}
        searchable
        options={[
          { value: "all", label: `All repositories (${view.repositories.length})` },
          { value: "unsorted", label: `Unsorted (${unsorted})` },
          ...view.projects.map((p) => ({ value: p.id, label: `${p.name} (${count(p.id)})` })),
        ]}
      />
      <nav ref={rail} aria-label="Git projects" className="sticky top-4 hidden max-h-[calc(100dvh-120px)] flex-col gap-1 overflow-y-auto lg:flex">
        <RailItem icon={List} label="All repositories" count={view.repositories.length} current={shelf === "all"} onClick={() => onShelf("all")} faded={dragging > 0} />
        <RailItem icon={CircleDashed} label="Unsorted" count={unsorted} current={shelf === "unsorted"} dragging={dragging} onClick={() => onShelf("unsorted")} onDrop={(ids) => onDrop(ids, null)} />
        <p className={cx("bb-label m-0 px-3 pb-1 pt-4", dragging > 0 && "text-accent-text")}>{dragging > 0 ? `Drop ${countWords(dragging)} on a git project` : "Git projects"}</p>
        {view.projects.map((p) => (
          <RailItem key={p.id} icon={FolderGit2} label={p.name} count={count(p.id)} current={shelf === p.id} dragging={dragging} grows onClick={() => onShelf(p.id)} onDrop={(ids) => onDrop(ids, p.id)} />
        ))}
        <RailItem icon={Plus} label={dragging > 0 ? `New git project from ${dragging === 1 ? "this" : "these"}` : "New git project"} dragging={dragging} grows onClick={() => onNew([])} onDrop={onNew} dashed />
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
  /** Takes a share of the free height during a drag. */
  grows?: boolean;
  onClick: () => void;
  onDrop?: (ids: string[]) => void;
  /** The place to make a new one. */
  dashed?: boolean;
  faded?: boolean;
}

function RailItem({ icon: Icon, label, count, current, dragging = 0, grows, onClick, onDrop, dashed, faded }: RailItemProps) {
  const drop = useRepositoryDrop(onDrop ?? (() => undefined));
  const target = Boolean(onDrop) && dragging > 0;
  const over = drop.over && target;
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
        over ? "border-accent" : target ? "border-control-border" : dashed ? "border-separator" : "border-transparent",
        over ? "bg-accent-soft" : current ? "bg-surface-raised" : "bg-transparent hover:bg-surface-raised",
        current || target ? "text-text" : "text-text-muted",
        target && grows && "max-h-32 flex-1 basis-11",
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

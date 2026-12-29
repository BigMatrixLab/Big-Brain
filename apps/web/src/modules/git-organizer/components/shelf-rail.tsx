"use client";

import type { LucideIcon } from "lucide-react";
import { CircleDashed, FolderGit2, List } from "lucide-react";
import type { GitOrganizerView } from "@big-brain/types";
import { cx, SelectControl } from "@big-brain/ui";
import { useRepositoryDrop } from "../lib/drag";
import type { Shelf } from "../lib/organizer";

interface RailProps {
  view: GitOrganizerView;
  shelf: Shelf;
  onShelf: (next: Shelf) => void;
  /** Repositories dropped on a git project, or on Unsorted (null). */
  onDrop: (ids: string[], gitProjectId: string | null) => void;
}

/** The shelves: everything, Unsorted, and each git project. A list of drop targets beside the repositories; a dropdown on phones. */
export function ShelfRail({ view, shelf, onShelf, onDrop }: RailProps) {
  const count = (id: string | null) => view.repositories.filter((r) => r.gitProjectId === id).length;
  const unsorted = count(null);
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
      <nav aria-label="Git projects" className="sticky top-4 hidden max-h-[calc(100dvh-120px)] flex-col gap-0.5 overflow-y-auto lg:flex">
        <RailItem icon={List} label="All repositories" count={view.repositories.length} current={shelf === "all"} onClick={() => onShelf("all")} />
        <RailItem icon={CircleDashed} label="Unsorted" count={unsorted} current={shelf === "unsorted"} onClick={() => onShelf("unsorted")} onDrop={(ids) => onDrop(ids, null)} />
        <p className="bb-label m-0 px-3 pb-1 pt-4">Git projects</p>
        {view.projects.length === 0 ? <p className="bb-muted type-meta m-0 px-3">None yet.</p> : null}
        {view.projects.map((p) => (
          <RailItem key={p.id} icon={FolderGit2} label={p.name} count={count(p.id)} current={shelf === p.id} onClick={() => onShelf(p.id)} onDrop={(ids) => onDrop(ids, p.id)} />
        ))}
      </nav>
    </>
  );
}

function RailItem({ icon: Icon, label, count, current, onClick, onDrop }: { icon: LucideIcon; label: string; count: number; current: boolean; onClick: () => void; onDrop?: (ids: string[]) => void }) {
  const drop = useRepositoryDrop(onDrop ?? (() => undefined));
  return (
    <button
      type="button"
      aria-current={current ? "true" : undefined}
      onClick={onClick}
      {...(onDrop ? drop.props : {})}
      className={cx(
        "type-ui flex min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-control border border-solid border-transparent bg-transparent px-3 py-1.5 text-left text-text-muted hover:bg-surface-raised hover:text-text focus-visible:shadow-focus",
        current && "bg-surface-raised font-semibold text-text",
        onDrop && drop.over && "border-accent bg-accent-soft text-text",
      )}
    >
      <Icon className="bb-ico pointer-events-none shrink-0" aria-hidden />
      <span className="pointer-events-none min-w-0 flex-1 truncate">{label}</span>
      <span className="bb-mono type-meta pointer-events-none shrink-0">
        {count}
        <span className="bb-sr"> {count === 1 ? "repository" : "repositories"}</span>
      </span>
    </button>
  );
}

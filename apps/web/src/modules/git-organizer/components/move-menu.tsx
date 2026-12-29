"use client";

import type { HTMLAttributes, ReactElement, Ref } from "react";
import { CircleDashed, FolderGit2, Plus } from "lucide-react";
import type { GitProject, GitRepository } from "@big-brain/types";
import { Menu } from "@big-brain/ui";

export interface MoveMenuProps {
  trigger: ReactElement<HTMLAttributes<HTMLElement> & { ref?: Ref<HTMLElement> }>;
  repositories: GitRepository[];
  projects: GitProject[];
  onMove: (ids: string[], gitProjectId: string | null) => void;
  /** Make a git project and move them into it. */
  onNew: (repositories: GitRepository[]) => void;
}

/** Moves repositories without dragging: on phones, from the keyboard, or many at once. */
export function MoveMenu({ trigger, repositories, projects, onMove, onNew }: MoveMenuProps) {
  const ids = repositories.map((r) => r.id);
  const allIn = (place: string | null) => repositories.every((r) => r.gitProjectId === place);
  return (
    <Menu
      align="end"
      trigger={trigger}
      searchPlaceholder={projects.length > 7 ? "Find a git project" : undefined}
      items={[
        ...projects.map((p) => ({ id: p.id, label: p.name, icon: FolderGit2, disabled: allIn(p.id), onSelect: () => onMove(ids, p.id) })),
        ...(allIn(null) ? [] : [{ id: "unsorted", label: "Unsorted", icon: CircleDashed, onSelect: () => onMove(ids, null) }]),
        ...(projects.length > 0 || !allIn(null) ? [{ kind: "separator" as const, id: "sep" }] : []),
        { id: "new", label: "New git project...", icon: Plus, onSelect: () => onNew(repositories) },
      ]}
    />
  );
}

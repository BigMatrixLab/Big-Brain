"use client";

import { Archive, Ellipsis } from "lucide-react";
import { moveBy } from "@big-brain/shared";
import type { Project } from "@big-brain/types";
import { IconButton, Menu, useToast, type MenuEntry } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { orderMenu } from "@/shared/order/order-menu";
import { canArchiveFromList } from "./can-archive";

/** The projects on screen in the viewer's own order, and how to change it. Left out where the order is not theirs. */
export interface ProjectOrder {
  ids: string[];
  onReorder: (ids: string[]) => void;
}

/**
 * The project's actions on the Projects list: its place in the viewer's own order, and Archive project, for Leads, the Overseer, Admins and Superadmins
 * (the same people as Settings, and the API checks it again). No confirmation: the toast has Undo, and nothing is
 * deleted. `onChanged` runs after the archive and after an undo, so the list reloads.
 */
export function ProjectActionsMenu({ project, onChanged, order }: { project: Project; onChanged: () => void; order?: ProjectOrder }) {
  const { toast } = useToast();

  const archive = async () => {
    try {
      await api.projects.archive(project.id);
    } catch (err) {
      toast({ tone: "danger", title: "Project not archived", description: err instanceof Error ? err.message : undefined });
      return;
    }
    onChanged();
    toast({
      title: "Project archived",
      description: `${project.name}: its board is read-only now. Nothing was deleted.`,
      onUndo: () =>
        void api.projects
          .restore(project.id)
          .then(onChanged)
          .catch((err: unknown) => toast({ tone: "danger", title: "Project not restored", description: err instanceof Error ? err.message : undefined })),
    });
  };

  const items: MenuEntry[] = [
    ...(order ? orderMenu(order.ids, project.id, (move) => order.onReorder(moveBy(order.ids, project.id, move))) : []),
    ...(canArchiveFromList(project) ? [{ id: "archive", label: "Archive project", icon: Archive, onSelect: () => void archive() }] : []),
  ];
  if (items.length === 0) return null;
  return (
    <Menu
      label={`Actions for ${project.name}`}
      align="end"
      items={items}
      trigger={<IconButton label={`Actions for ${project.name}`} tooltip="More" icon={Ellipsis} size="sm" />}
    />
  );
}

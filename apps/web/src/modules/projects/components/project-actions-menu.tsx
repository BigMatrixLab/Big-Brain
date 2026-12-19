"use client";

import { Archive, Ellipsis } from "lucide-react";
import type { Project } from "@big-brain/types";
import { IconButton, Menu, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { canArchiveFromList } from "./can-archive";

/**
 * The project's actions on the Projects list: Archive project, for Leads, the Overseer, Admins and Superadmins
 * (the same people as Settings, and the API checks it again). No confirmation: the toast has Undo, and nothing is
 * deleted. `onChanged` runs after the archive and after an undo, so the list reloads.
 */
export function ProjectActionsMenu({ project, onChanged }: { project: Project; onChanged: () => void }) {
  const { toast } = useToast();
  if (!canArchiveFromList(project)) return null;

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

  return (
    <Menu
      label={`Actions for ${project.name}`}
      align="end"
      items={[{ id: "archive", label: "Archive project", icon: Archive, onSelect: () => void archive() }]}
      trigger={<IconButton label={`Actions for ${project.name}`} tooltip="More" icon={Ellipsis} size="sm" />}
    />
  );
}

import type { Project } from "@big-brain/types";

/** Whether the Projects list offers actions for this project: only active ones the viewer may manage. */
export function canArchiveFromList(project: Pick<Project, "status" | "permissions">): boolean {
  return project.status === "active" && project.permissions.canManage;
}

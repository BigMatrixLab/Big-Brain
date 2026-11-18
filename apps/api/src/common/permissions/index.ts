import type { Level } from "@big-brain/types";
import { forbidden } from "../errors";
import type { Viewer } from "../session";

const RANK: Record<Level, number> = { member: 0, admin: 1, superadmin: 2 };

export function hasLevel(viewer: Pick<Viewer, "level">, min: Level): boolean {
  return RANK[viewer.level] >= RANK[min];
}

export function isAdmin(viewer: Pick<Viewer, "level">): boolean {
  return hasLevel(viewer, "admin");
}

export function isSuperadmin(viewer: Pick<Viewer, "level">): boolean {
  return viewer.level === "superadmin";
}

/** Throws forbidden unless the viewer has at least `min`. */
export function assertLevel(viewer: Pick<Viewer, "level">, min: Level, message?: string): void {
  if (!hasLevel(viewer, min)) forbidden(message);
}

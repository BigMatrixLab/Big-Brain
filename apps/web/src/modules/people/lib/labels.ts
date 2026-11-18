import type { EntityId, Level, PersonStatus } from "@big-brain/types";

export const LEVELS: readonly Level[] = ["member", "admin", "superadmin"];

export const LEVEL_LABEL: Record<Level, string> = { member: "Member", admin: "Admin", superadmin: "Superadmin" };

export const LEVEL_DESCRIPTION: Record<Level, string> = {
  member: "Their own projects, Log Book, requests and documents.",
  admin: "Every project, all Log Books and the entity dashboards.",
  superadmin: "Full control, including Finance, accounts and roles.",
};

export const STATUS_LABEL: Record<PersonStatus, string> = { active: "Active", invited: "Invited", deactivated: "Deactivated" };

export const ENTITY_LABEL: Record<EntityId, string> = { solutions: "Solutions", lab: "Lab" };

/** "Solutions", "Lab" or "Solutions and Lab". */
export function entityWords(ids: readonly EntityId[]): string {
  const names = (["solutions", "lab"] as const).filter((id) => ids.includes(id)).map((id) => ENTITY_LABEL[id]);
  return names.length === 2 ? `${names[0]} and ${names[1]}` : (names[0] ?? "No entity");
}

/** Admins and Superadmins must use 2FA (docs/09-security). */
export function needsTwoFactor(level: Level): boolean {
  return level !== "member";
}

/** "Farhan" from "Farhan Mahmud", skipping a leading "Dr". */
export function shortName(name: string): string {
  const parts = name.trim().split(/\s+/);
  const first = parts[0] ?? name;
  return /^(dr|md|mr|mrs|ms|prof)\.?$/i.test(first) && parts[1] ? parts[1] : first;
}

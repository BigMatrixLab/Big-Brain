import type { ActivityEvent, EntityId, Project, ProjectMember, ProjectRole } from "@big-brain/types";
import { displayDayKey } from "@big-brain/shared";

const ENTITY_NAMES: Record<EntityId, string> = { solutions: "Solutions", lab: "Lab" };

/** "Solutions", "Lab" or "Solutions and Lab". */
export function entityLabel(ids: readonly EntityId[]): string {
  const names = (["solutions", "lab"] as const).filter((id) => ids.includes(id)).map((id) => ENTITY_NAMES[id]);
  return names.join(" and ");
}

/** Value for the entity Select: "solutions", "lab" or "both". */
export type EntityChoice = EntityId | "both";

export function entityChoice(ids: readonly EntityId[]): EntityChoice {
  if (ids.includes("solutions") && ids.includes("lab")) return "both";
  return ids.includes("lab") ? "lab" : "solutions";
}

export function entityIdsFor(choice: EntityChoice): EntityId[] {
  return choice === "both" ? ["solutions", "lab"] : [choice];
}

export const ENTITY_OPTIONS: { value: EntityChoice; label: string }[] = [
  { value: "solutions", label: "Solutions" },
  { value: "lab", label: "Lab" },
  { value: "both", label: "Solutions and Lab" },
];

export const PROJECT_ROLE_LABEL: Record<ProjectRole, string> = { lead: "Lead", overseer: "Overseer", member: "Member" };

const ROLE_ORDER: Record<ProjectRole, number> = { lead: 0, overseer: 1, member: 2 };

/** Leads first, then the Overseer, then members by name. */
export function sortMembers(members: readonly ProjectMember[]): ProjectMember[] {
  return [...members].sort(
    (a, b) => ROLE_ORDER[a.projectRole] - ROLE_ORDER[b.projectRole] || a.person.name.localeCompare(b.person.name),
  );
}

export function leadsOf(project: Pick<Project, "members">): ProjectMember[] {
  return project.members.filter((m) => m.projectRole === "lead");
}

/** "Farhan Mahmud" or "Farhan Mahmud and Rafiul Islam". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Splits a newest-first feed into Dhaka days, keeping the order. */
export function groupByDay<T extends Pick<ActivityEvent, "at">>(events: readonly T[]): { day: string; items: T[] }[] {
  const groups: { day: string; items: T[] }[] = [];
  for (const event of events) {
    const day = displayDayKey(event.at);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(event);
    else groups.push({ day, items: [event] });
  }
  return groups;
}

export type FileKind = "image" | "spreadsheet" | "document";

/** Picks the file icon: images, spreadsheets (CSV, Excel) and everything else as a document. */
export function fileKind(mimeType: string, name = ""): FileKind {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType === "text/csv" || mimeType.includes("spreadsheet") || mimeType.includes("excel") || ["csv", "xls", "xlsx"].includes(ext)) {
    return "spreadsheet";
  }
  return "document";
}

/** "PDF", "PNG", "CSV": the extension in capitals, for the type column. */
export function fileTypeLabel(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toUpperCase() : "File";
}

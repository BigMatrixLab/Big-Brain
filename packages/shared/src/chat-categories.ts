// Chat's sidebar categories, Discord style: Information (read-only channels), Text channels, Voice channels, then the
// categories Admins add. Direct messages come last. An Admin can move any channel into another category.
// Used by the API, the mock and the web app, so all three file channels the same way.

/** The automatic categories that are not a project. */
export const CHAT_CATEGORY = {
  information: "cat_info",
  channels: "cat_channels",
  company: "cat_company",
  lab: "cat_lab",
  voice: "cat_voice",
} as const;

const PROJECT_PREFIX = "cat_prj_";

export type AutoCategoryKind = "information" | "project" | "channels" | "company" | "lab" | "voice";

/** "cat_prj_<projectId>": the category of a project's channels. */
export function projectCategoryId(projectId: string): string {
  return `${PROJECT_PREFIX}${projectId}`;
}

/** The project of a project category id, or null. */
export function projectOfCategory(id: string): string | null {
  return id.startsWith(PROJECT_PREFIX) ? id.slice(PROJECT_PREFIX.length) || null : null;
}

/** True for the ids of automatic categories (which always exist and cannot be renamed or deleted). */
export function isAutoCategory(id: string): boolean {
  return Object.values(CHAT_CATEGORY).includes(id as (typeof CHAT_CATEGORY)[keyof typeof CHAT_CATEGORY]) || projectOfCategory(id) !== null;
}

export function autoCategoryKind(id: string): AutoCategoryKind | null {
  if (projectOfCategory(id)) return "project";
  for (const [kind, value] of Object.entries(CHAT_CATEGORY)) if (value === id) return kind as AutoCategoryKind;
  return null;
}

export const AUTO_CATEGORY_NAME: Record<Exclude<AutoCategoryKind, "project">, string> = {
  information: "Information",
  channels: "Text channels",
  company: "Company",
  lab: "Lab",
  voice: "Voice channels",
};

/** Where an automatic category sits until an Admin reorders: Information, the projects (by name), the rest, then Voice channels. */
export const AUTO_CATEGORY_POSITION: Record<AutoCategoryKind, number> = {
  information: 0,
  project: 100,
  channels: 200,
  company: 210,
  lab: 220,
  // Far down, so new custom categories (placed after the last text category) stay above it until an Admin reorders.
  voice: 10_000,
};

type Entity = "solutions" | "lab" | null;

/** The automatic categories the sidebar shows. */
export const LIVE_AUTO_CATEGORIES = ["information", "channels", "voice"] as const;

/** A stored choice of a category that no longer exists: the per-project, Company and Lab ones from before. */
export function isRetiredCategory(id: string | null | undefined): boolean {
  return !!id && (projectOfCategory(id) !== null || id === CHAT_CATEGORY.company || id === CHAT_CATEGORY.lab);
}

/** A text channel's automatic category: a read-only company channel (#announcements) under Information, every other one under Text channels. DMs have none. */
export function textChannelCategory(c: { kind: "project" | "company" | "private" | "dm"; projectId: string | null; entityId: Entity; postLevel?: string }): string | null {
  if (c.kind === "dm") return null;
  if (c.kind === "company" && c.postLevel !== undefined && c.postLevel !== "member") return CHAT_CATEGORY.information;
  return CHAT_CATEGORY.channels;
}

/** A voice channel's automatic category: the dedicated Voice channels group, whoever may use it. */
export function voiceChannelCategory(_c: { projectId: string | null; entityScope: Entity }): string {
  return CHAT_CATEGORY.voice;
}

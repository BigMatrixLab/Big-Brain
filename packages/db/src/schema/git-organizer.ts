import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { id, softDelete, stamps } from "./columns";

// Tables for the Git Organizer (docs/08-database/README.md, migration 0044). Owned by apps/api/src/modules/git-organizer.
// Git projects group GitHub repositories. They are not the Projects module's projects; one may link to one of those.

export const gitProjects = sqliteTable(
  "git_projects",
  {
    id: id(),
    name: text("name").notNull(),
    description: text("description"),
    /** The project of the Projects module it belongs to, if any. */
    opsProjectId: text("ops_project_id"),
    ...stamps,
    ...softDelete,
  },
  (t) => [index("git_projects_ops_idx").on(t.opsProjectId)],
);

/** A copy of the organization's repositories, refreshed from GitHub, with what we add to each. */
export const gitRepositories = sqliteTable(
  "git_repositories",
  {
    /** "ghr_" and GitHub's own permanent id, so a rename or transfer keeps its place here. */
    id: id(),
    name: text("name").notNull(),
    fullName: text("full_name").notNull(),
    url: text("url").notNull(),
    description: text("description"),
    language: text("language"),
    isPrivate: integer("is_private", { mode: "boolean" }).notNull(),
    isArchived: integer("is_archived", { mode: "boolean" }).notNull(),
    isFork: integer("is_fork", { mode: "boolean" }).notNull(),
    defaultBranch: text("default_branch"),
    pushedAt: integer("pushed_at"),
    /** When a refresh first did not list it any more (deleted, moved away, or hidden from the token). */
    missingSince: integer("missing_since"),
    /** Kept when the git project is archived, so restoring it brings its repositories back. */
    gitProjectId: text("git_project_id"),
    /** `staging` is from before it became one choice with development ("Dev"); it is read as development. */
    environment: text("environment", { enum: ["production", "staging", "development"] }),
    version: text("version", { enum: ["current", "old"] }),
    note: text("note"),
    firstSeenAt: integer("first_seen_at").notNull(),
  },
  (t) => [index("git_repositories_project_idx").on(t.gitProjectId)],
);

export const gitOrganizerHistory = sqliteTable(
  "git_organizer_history",
  {
    id: id(),
    targetType: text("target_type", { enum: ["project", "repository"] }).notNull(),
    targetId: text("target_id").notNull(),
    action: text("action", { enum: ["created", "edited", "moved", "archived", "restored"] }).notNull(),
    oldValue: text("old_value", { mode: "json" }),
    newValue: text("new_value", { mode: "json" }),
    changedBy: text("changed_by").notNull(),
    changedAt: integer("changed_at").notNull(),
  },
  (t) => [index("git_organizer_history_idx").on(t.targetId)],
);

/** One row ("github"): when the list was last asked for, last read in full, and what went wrong if anything. */
export const gitSync = sqliteTable("git_sync", {
  id: id(),
  startedAt: integer("started_at").notNull(),
  finishedAt: integer("finished_at"),
  problem: text("problem", { enum: ["rejected", "no_organization", "rate_limited", "unreachable", "too_many"] }),
});

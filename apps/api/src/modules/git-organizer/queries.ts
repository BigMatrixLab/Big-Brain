import { schema, type Db } from "@big-brain/db";
import { inPersonalOrder } from "@big-brain/shared";
import type { GitOrganizerView, GitProject, GitRepository, LinkedGitProject } from "@big-brain/types";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { savedOrder } from "../../common/personal-order";
import type { Env } from "../../env";
import { githubSource, organizationOf } from "./sync";

type RepositoryRow = typeof schema.gitRepositories.$inferSelect;

const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

/** `gitProjectId` may name an archived git project; those repositories read as Unsorted. */
export function toRepository(row: RepositoryRow, liveProjects: ReadonlySet<string>): GitRepository {
  return {
    id: row.id,
    name: row.name,
    fullName: row.fullName,
    url: row.url,
    description: row.description,
    language: row.language,
    private: row.isPrivate,
    archived: row.isArchived,
    fork: row.isFork,
    defaultBranch: row.defaultBranch,
    pushedAt: iso(row.pushedAt),
    gitProjectId: row.gitProjectId && liveProjects.has(row.gitProjectId) ? row.gitProjectId : null,
    environment: row.environment === "staging" ? "development" : row.environment,
    version: row.version,
    note: row.note,
    missingSince: iso(row.missingSince),
  };
}

function selectProjects(db: Db) {
  const p = schema.gitProjects;
  return db
    .select({ id: p.id, name: p.name, description: p.description, opsId: p.opsProjectId, opsName: schema.projects.name })
    .from(p)
    .leftJoin(schema.projects, eq(schema.projects.id, p.opsProjectId))
    .$dynamic();
}

type ProjectRow = Awaited<ReturnType<ReturnType<typeof selectProjects>["all"]>>[number];

function toProject(r: ProjectRow): GitProject {
  return { id: r.id, name: r.name, description: r.description, opsProject: r.opsId && r.opsName !== null ? { id: r.opsId, name: r.opsName } : null };
}

const byName = sql`${schema.gitProjects.name} collate nocase`;

/** The live git projects by name, for the viewer's own order of them. */
export function liveProjectIds(db: Db): Promise<{ id: string }[]> {
  return db.select({ id: schema.gitProjects.id }).from(schema.gitProjects).where(isNull(schema.gitProjects.deletedAt)).orderBy(asc(byName)).all();
}

/** Everything the page shows, with the git projects in the viewer's order (4 queries). */
export async function organizerView(db: Db, env: Env, viewerId: string): Promise<GitOrganizerView> {
  const [projects, repositories, sync, order] = await Promise.all([
    selectProjects(db).where(isNull(schema.gitProjects.deletedAt)).orderBy(asc(byName)).all(),
    db.select().from(schema.gitRepositories).orderBy(asc(sql`${schema.gitRepositories.name} collate nocase`)).all(),
    db.select().from(schema.gitSync).get(),
    savedOrder(db, viewerId, "git_projects"),
  ]);
  const live = new Set(projects.map((p) => p.id));
  return {
    organization: organizationOf(env),
    projects: inPersonalOrder(projects, order).map(toProject),
    repositories: repositories.map((r) => toRepository(r, live)),
    sync: { configured: githubSource(env) !== null, lastSyncedAt: iso(sync?.finishedAt ?? null), problem: sync?.problem ?? null },
  };
}

export async function projectView(db: Db, id: string): Promise<GitProject | null> {
  const row = await selectProjects(db).where(and(eq(schema.gitProjects.id, id), isNull(schema.gitProjects.deletedAt))).get();
  return row ? toProject(row) : null;
}

/** The git projects linked to a project of the Projects module (2 queries). */
export async function linkedTo(db: Db, opsProjectId: string): Promise<LinkedGitProject[]> {
  const mine = and(eq(schema.gitProjects.opsProjectId, opsProjectId), isNull(schema.gitProjects.deletedAt));
  const [projects, repositories] = await Promise.all([
    selectProjects(db).where(mine).orderBy(asc(byName)).all(),
    db
      .select()
      .from(schema.gitRepositories)
      .where(inArray(schema.gitRepositories.gitProjectId, db.select({ id: schema.gitProjects.id }).from(schema.gitProjects).where(mine)))
      .orderBy(asc(sql`${schema.gitRepositories.name} collate nocase`))
      .all(),
  ]);
  const live = new Set(projects.map((p) => p.id));
  const views = repositories.map((r) => toRepository(r, live));
  return projects.map((p) => ({ ...toProject(p), repositories: views.filter((r) => r.gitProjectId === p.id) }));
}

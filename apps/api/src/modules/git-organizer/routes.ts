import { schema, type Db } from "@big-brain/db";
import type { GitProject, GitRepository, LinkedGitProject } from "@big-brain/types";
import { gitLinkedQuery, gitPlaceInput, gitProjectInput, gitRepositoryInput, personalOrderInput } from "@big-brain/validation";
import { and, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { Hono } from "hono";
import { conflict, HttpError, notFound } from "../../common/errors";
import { saveOrder } from "../../common/personal-order";
import type { Viewer } from "../../common/session";
import { parseBody, parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { projectAccess } from "../projects/service";
import { requireOrganizer } from "./access";
import { linkedTo, liveProjectIds, organizerView, projectView, toRepository } from "./queries";
import { githubSource, REFRESH_GAP_MS, syncRepositories } from "./sync";

// Git Organizer (docs/07-api, "Git Organizer"). Everyone with access (access.ts) sees and organizes everything.
// Nothing here changes GitHub. Every change writes a history row in the same batch.
export const routes = new Hono<AppEnv>();

const p = schema.gitProjects;
const r = schema.gitRepositories;

type HistoryRow = typeof schema.gitOrganizerHistory.$inferInsert;

function history(db: Db, viewer: Viewer, now: number, row: Pick<HistoryRow, "targetType" | "targetId" | "action" | "oldValue" | "newValue">) {
  return db.insert(schema.gitOrganizerHistory).values({ id: newId("gih", now), changedBy: viewer.id, changedAt: now, ...row });
}

async function liveProject(db: Db, id: string) {
  return (await db.select().from(p).where(and(eq(p.id, id), isNull(p.deletedAt))).get()) ?? notFound("That git project");
}

/** Two git projects with one name would be hard to tell apart. */
async function checkName(db: Db, name: string, exceptId = ""): Promise<void> {
  const same = await db
    .select({ id: p.id })
    .from(p)
    .where(and(sql`${p.name} = ${name} collate nocase`, isNull(p.deletedAt), ne(p.id, exceptId)))
    .get();
  if (same) conflict(`There is already a git project called ${name}. Choose another name.`);
}

routes.get("/v1/git-organizer", async (c) => {
  const viewer = requireOrganizer(c);
  return c.json(await organizerView(c.var.db, c.env, viewer.id));
});

/** The viewer's own order of the git projects. */
routes.put("/v1/git-organizer/order", async (c) => {
  const viewer = requireOrganizer(c);
  const { ids } = await parseBody(c, personalOrderInput);
  await saveOrder(c.var.db, viewer.id, "git_projects", await liveProjectIds(c.var.db), ids);
  return c.body(null, 204);
});

/** Reads the list from GitHub now. What went wrong, if anything, is in `sync.problem`. */
routes.post("/v1/git-organizer/refresh", async (c) => {
  const viewer = requireOrganizer(c);
  const source = githubSource(c.env);
  if (!source) throw new HttpError("server_error", "The Git Organizer is not connected to GitHub yet.", 503, { notConfigured: true });
  await syncRepositories(c.var.db, source, Date.now(), REFRESH_GAP_MS);
  return c.json(await organizerView(c.var.db, c.env, viewer.id));
});

/** For the project page: the git projects linked to one project. */
routes.get("/v1/git-organizer/linked", async (c) => {
  const viewer = requireOrganizer(c);
  const { projectId } = parseQuery(c, gitLinkedQuery);
  await projectAccess(c.var.db, viewer, projectId);
  return c.json<LinkedGitProject[]>(await linkedTo(c.var.db, projectId));
});

routes.post("/v1/git-organizer/projects", async (c) => {
  const viewer = requireOrganizer(c);
  const db = c.var.db;
  const input = await parseBody(c, gitProjectInput);
  await checkName(db, input.name);
  if (input.opsProjectId) await projectAccess(db, viewer, input.opsProjectId);
  const now = Date.now();
  const id = newId("gpr", now);
  const values = { name: input.name, description: input.description ?? null, opsProjectId: input.opsProjectId ?? null };
  await db.batch([
    db.insert(p).values({ id, ...values, createdAt: now, updatedAt: now, createdBy: viewer.id }),
    history(db, viewer, now, { targetType: "project", targetId: id, action: "created", newValue: values }),
  ]);
  return c.json<GitProject | null>(await projectView(db, id), 201);
});

/** Replaces the name, description and link. */
routes.put("/v1/git-organizer/projects/:id", async (c) => {
  const viewer = requireOrganizer(c);
  const db = c.var.db;
  const row = await liveProject(db, c.req.param("id"));
  const input = await parseBody(c, gitProjectInput);
  await checkName(db, input.name, row.id);
  const values = { name: input.name, description: input.description ?? null, opsProjectId: input.opsProjectId ?? null };
  if (values.opsProjectId && values.opsProjectId !== row.opsProjectId) await projectAccess(db, viewer, values.opsProjectId);
  const now = Date.now();
  await db.batch([
    db.update(p).set({ ...values, updatedAt: now }).where(eq(p.id, row.id)),
    history(db, viewer, now, {
      targetType: "project",
      targetId: row.id,
      action: "edited",
      oldValue: { name: row.name, description: row.description, opsProjectId: row.opsProjectId },
      newValue: values,
    }),
  ]);
  return c.json<GitProject | null>(await projectView(db, row.id));
});

/** Archives the git project. Its repositories read as Unsorted, and come back with it on restore. */
routes.delete("/v1/git-organizer/projects/:id", async (c) => {
  const viewer = requireOrganizer(c);
  const db = c.var.db;
  const row = await liveProject(db, c.req.param("id"));
  const now = Date.now();
  await db.batch([
    db.update(p).set({ deletedAt: now, deletedBy: viewer.id, updatedAt: now }).where(eq(p.id, row.id)),
    history(db, viewer, now, { targetType: "project", targetId: row.id, action: "archived" }),
  ]);
  return c.body(null, 204);
});

routes.post("/v1/git-organizer/projects/:id/restore", async (c) => {
  const viewer = requireOrganizer(c);
  const db = c.var.db;
  const row = await db.select().from(p).where(and(eq(p.id, c.req.param("id")), isNotNull(p.deletedAt))).get();
  if (!row) return notFound("That git project");
  await checkName(db, row.name);
  const now = Date.now();
  await db.batch([
    db.update(p).set({ deletedAt: null, deletedBy: null, updatedAt: now }).where(eq(p.id, row.id)),
    history(db, viewer, now, { targetType: "project", targetId: row.id, action: "restored" }),
  ]);
  return c.json(await organizerView(db, c.env, viewer.id));
});

/** Files repositories into a git project, or back to Unsorted. A repository is in one git project at most. */
routes.post("/v1/git-organizer/place", async (c) => {
  const viewer = requireOrganizer(c);
  const db = c.var.db;
  const input = await parseBody(c, gitPlaceInput);
  const to = input.gitProjectId;
  if (to) await liveProject(db, to);
  const now = Date.now();
  // One bound value however many ids there are (D1 allows 100).
  const moving = sql`${r.id} IN (SELECT value FROM json_each(${JSON.stringify(input.repositoryIds)})) AND ${r.gitProjectId} IS NOT ${to}`;
  await db.batch([
    db.insert(schema.gitOrganizerHistory).select(
      db
        .select({
          id: sql<string>`'gih_' || lower(hex(randomblob(16)))`.as("id"),
          targetType: sql<"repository">`'repository'`.as("target_type"),
          targetId: sql<string>`${r.id}`.as("target_id"),
          action: sql<"moved">`'moved'`.as("action"),
          oldValue: sql`json_object('gitProjectId', ${r.gitProjectId})`.as("old_value"),
          newValue: sql`json_object('gitProjectId', ${to})`.as("new_value"),
          changedBy: sql<string>`${viewer.id}`.as("changed_by"),
          changedAt: sql<number>`${now}`.as("changed_at"),
        })
        .from(r)
        .where(moving),
    ),
    db.update(r).set({ gitProjectId: to }).where(moving),
  ]);
  return c.body(null, 204);
});

/** The environment, version and note we keep on a repository. */
routes.patch("/v1/git-organizer/repositories/:id", async (c) => {
  const viewer = requireOrganizer(c);
  const db = c.var.db;
  const input = await parseBody(c, gitRepositoryInput);
  const row = (await db.select().from(r).where(eq(r.id, c.req.param("id"))).get()) ?? notFound("That repository");
  const labels = { environment: row.environment, version: row.version, note: row.note };
  const next = {
    environment: input.environment === undefined ? labels.environment : input.environment,
    version: input.version === undefined ? labels.version : input.version,
    note: input.note === undefined ? labels.note : input.note,
  };
  const now = Date.now();
  await db.batch([
    db.update(r).set(next).where(eq(r.id, row.id)),
    history(db, viewer, now, { targetType: "repository", targetId: row.id, action: "edited", oldValue: labels, newValue: next }),
  ]);
  const home = row.gitProjectId ? await projectView(db, row.gitProjectId) : null;
  return c.json<GitRepository>(toRepository({ ...row, ...next }, new Set(home ? [home.id] : [])));
});

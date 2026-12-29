import { schema, type Db } from "@big-brain/db";
import type { GitSyncProblem } from "@big-brain/types";
import { eq, sql } from "drizzle-orm";
import type { Env } from "../../env";
import { registerJob } from "../jobs/routes";
import { fetchRepositories, GithubError, type GithubRepository, type GithubSource } from "./github";

/*
 * Keeps git_repositories a copy of the organization's list. One GitHub call and one statement per 100 repositories,
 * so 2,000 stay within the 50 queries and 50 subrequests of one request. Only rows that changed are written.
 * What people add (git project, environment, version, note) is never touched, and nothing is deleted: a repository
 * GitHub no longer lists gets missing_since, cleared if it comes back.
 */

const SYNC_ID = "github";
const MAX_PAGES = 20;
/** The job runs every 5 minutes and does something once an hour. */
const HOURLY_MS = 55 * 60_000;
/** Pressing Refresh again within this time shows the list as it is. */
export const REFRESH_GAP_MS = 30_000;

export const organizationOf = (env: Env) => env.GITHUB_ORG || "BigMatrixLab";

export function githubSource(env: Env): GithubSource | null {
  return env.GITHUB_TOKEN ? { token: env.GITHUB_TOKEN, organization: organizationOf(env) } : null;
}

function savePage(db: Db, rows: GithubRepository[], now: number) {
  const r = schema.gitRepositories;
  return db.run(sql`
    INSERT INTO ${r} (id, name, full_name, url, description, language, is_private, is_archived, is_fork, default_branch, pushed_at, first_seen_at)
    SELECT value->>'id', value->>'name', value->>'fullName', value->>'url', value->>'description', value->>'language',
      value->>'isPrivate', value->>'isArchived', value->>'isFork', value->>'defaultBranch', value->>'pushedAt', ${now}
    FROM json_each(${JSON.stringify(rows)}) WHERE true
    ON CONFLICT(id) DO UPDATE SET name = excluded.name, full_name = excluded.full_name, url = excluded.url,
      description = excluded.description, language = excluded.language, is_private = excluded.is_private,
      is_archived = excluded.is_archived, is_fork = excluded.is_fork, default_branch = excluded.default_branch,
      pushed_at = excluded.pushed_at, missing_since = NULL
    WHERE git_repositories.missing_since IS NOT NULL OR git_repositories.name IS NOT excluded.name
      OR git_repositories.full_name IS NOT excluded.full_name OR git_repositories.url IS NOT excluded.url
      OR git_repositories.description IS NOT excluded.description OR git_repositories.language IS NOT excluded.language
      OR git_repositories.is_private IS NOT excluded.is_private OR git_repositories.is_archived IS NOT excluded.is_archived
      OR git_repositories.is_fork IS NOT excluded.is_fork OR git_repositories.default_branch IS NOT excluded.default_branch
      OR git_repositories.pushed_at IS NOT excluded.pushed_at`);
}

/** Reads the whole list, unless a refresh started less than `gapMs` ago. Returns how many repositories GitHub listed, or null when skipped. */
export async function syncRepositories(db: Db, source: GithubSource, now: number, gapMs: number): Promise<number | null> {
  // One statement claims the run, so two people pressing Refresh do not both read GitHub.
  const claimed = await db
    .insert(schema.gitSync)
    .values({ id: SYNC_ID, startedAt: now })
    .onConflictDoUpdate({ target: schema.gitSync.id, set: { startedAt: now }, setWhere: sql`${schema.gitSync.startedAt} <= ${now - gapMs}` })
    .returning({ id: schema.gitSync.id })
    .all();
  if (claimed.length === 0) return null;

  const ids: string[] = [];
  let problem: GitSyncProblem | null = null;
  try {
    let after: string | null = null;
    for (let page = 1; ; page++) {
      const result = await fetchRepositories(source, after);
      if (result.repositories.length) await savePage(db, result.repositories, now);
      ids.push(...result.repositories.map((r) => r.id));
      after = result.next;
      if (!after) break;
      if (page === MAX_PAGES) throw new GithubError("too_many");
    }
    // An empty answer means the token sees nothing, not that every repository is gone.
    if (ids.length === 0) throw new GithubError("rejected");
    await db.run(sql`UPDATE ${schema.gitRepositories} SET missing_since = ${now} WHERE missing_since IS NULL AND id NOT IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`);
  } catch (error) {
    if (!(error instanceof GithubError)) throw error;
    problem = error.problem;
  }
  await db
    .update(schema.gitSync)
    .set(problem ? { problem } : { problem: null, finishedAt: now })
    .where(eq(schema.gitSync.id, SYNC_ID))
    .run();
  return ids.length;
}

registerJob("git-sync", async (c) => {
  const source = githubSource(c.env);
  if (!source) return { repositories: 0 };
  return { repositories: (await syncRepositories(c.var.db, source, Date.now(), HOURLY_MS)) ?? 0 };
});

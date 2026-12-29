import type { AuditEntry, GitOrganizerAccess, GitOrganizerView, GitProject, GitRepository, LinkedGitProject, Page, Person } from "@big-brain/types";
import { schema } from "@big-brain/db";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { syncRepositories } from "../src/modules/git-organizer/sync";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { call, db, json, seedModule, seedPeople } from "./helpers";

// Git Organizer: a copy of the organization's GitHub repositories, filed into git projects. Admins and Superadmins
// have it by default; a Superadmin gives it to Members and takes it from anyone but themselves.

const TANVIR = "usr_tanvir"; // Superadmin
const MONIR = "usr_monir"; // Superadmin
const FARHAN = "usr_farhan"; // Admin
const MISBAH = "usr_misbah"; // Member of Scriptor
const BASE = "/api/v1/git-organizer";

interface Fake {
  id: number;
  name: string;
  pushedAt?: string;
}
const node = (f: Fake) => ({
  databaseId: f.id,
  name: f.name,
  nameWithOwner: `BigMatrixLab/${f.name}`,
  url: `https://github.com/BigMatrixLab/${f.name}`,
  description: "",
  isPrivate: true,
  isArchived: false,
  isFork: false,
  pushedAt: f.pushedAt ?? "2026-12-01T00:00:00Z",
  primaryLanguage: { name: "TypeScript" },
  defaultBranchRef: { name: "main" },
});

/** GitHub answering with these pages, in order. */
function github(pages: Fake[][]) {
  const seen: (string | null)[] = [];
  const fake = (async (_url: unknown, init?: RequestInit) => {
    const { variables } = JSON.parse(String(init?.body)) as { variables: { after: string | null } };
    seen.push(variables.after);
    const at = variables.after ? Number(variables.after) : 0;
    return Response.json({
      data: { organization: { repositories: { pageInfo: { hasNextPage: at < pages.length - 1, endCursor: String(at + 1) }, nodes: (pages[at] ?? []).map(node) } } },
    });
  }) as typeof fetch;
  return { source: { token: "t", organization: "BigMatrixLab", fetch: fake }, seen };
}
const answering = (res: () => Response) => ({ token: "t", organization: "BigMatrixLab", fetch: (async () => res()) as typeof fetch });

let clock = 1_000_000;
const sync = (source: Parameters<typeof syncRepositories>[1]) => syncRepositories(db(), source, (clock += 1_000_000), 0);
const view = (as = TANVIR) => json<GitOrganizerView>("GET", BASE, { as });
const repo = async (name: string) => (await view()).repositories.find((r) => r.name === name)!;
const setAccess = (as: string, userIds: string[]) => call("PUT", `${BASE}/access`, { as, body: { userIds } });

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
  await sync(github([[{ id: 1, name: "scriptor-web" }, { id: 2, name: "scriptor-api" }], [{ id: 3, name: "scriptor-old" }]]).source);
});

describe("reading the list from GitHub", () => {
  it("reads every page and shows new repositories as Unsorted", async () => {
    const gh = github([[{ id: 1, name: "scriptor-web" }, { id: 2, name: "scriptor-api" }], [{ id: 3, name: "scriptor-old" }]]);
    expect(await sync(gh.source)).toBe(3);
    expect(gh.seen).toEqual([null, "1"]);
    const v = await view();
    expect(v.organization).toBe("BigMatrixLab");
    expect(v.sync).toMatchObject({ configured: false, problem: null, lastSyncedAt: new Date(clock).toISOString() });
    expect(v.repositories.map((r) => r.name)).toEqual(["scriptor-api", "scriptor-old", "scriptor-web"]);
    expect(v.repositories[0]).toMatchObject({ id: "ghr_2", private: true, archived: false, description: null, language: "TypeScript", defaultBranch: "main", gitProjectId: null, missingSince: null });
  });

  it("keeps a repository's place and labels through a rename, and marks one GitHub stops listing", async () => {
    const made = await json<GitProject>("POST", `${BASE}/projects`, { as: TANVIR, body: { name: "Rename test" }, status: 201 });
    expect((await call("POST", `${BASE}/place`, { as: TANVIR, body: { repositoryIds: ["ghr_1"], gitProjectId: made.id } })).status).toBe(204);
    await json("PATCH", `${BASE}/repositories/ghr_1`, { as: TANVIR, body: { environment: "production" } });
    await sync(github([[{ id: 1, name: "scriptor-frontend" }, { id: 2, name: "scriptor-api" }]]).source);
    expect(await repo("scriptor-frontend")).toMatchObject({ id: "ghr_1", gitProjectId: made.id, environment: "production", missingSince: null });
    expect((await repo("scriptor-old")).missingSince).not.toBeNull();
    // It comes back.
    await sync(github([[{ id: 1, name: "scriptor-web" }, { id: 2, name: "scriptor-api" }, { id: 3, name: "scriptor-old" }]]).source);
    expect((await repo("scriptor-old")).missingSince).toBeNull();
  });

  it("says what went wrong and leaves the list alone", async () => {
    const before = (await view()).repositories;
    const last = (await view()).sync.lastSyncedAt;
    const cases: [() => Response, string][] = [
      [() => new Response("", { status: 401 }), "rejected"],
      [() => new Response("", { status: 403, headers: { "x-ratelimit-remaining": "0" } }), "rate_limited"],
      [() => new Response("", { status: 502 }), "unreachable"],
      [() => Response.json({ data: { organization: null }, errors: [{ type: "NOT_FOUND" }] }), "no_organization"],
      // A token that sees nothing must not mark everything as gone.
      [() => Response.json({ data: { organization: { repositories: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] } } } }), "rejected"],
    ];
    for (const [res, problem] of cases) {
      await sync(answering(res));
      const v = await view();
      expect(v.sync).toMatchObject({ problem, lastSyncedAt: last });
      expect(v.repositories).toEqual(before);
    }
  });

  it("does not read GitHub again within the gap", async () => {
    const gh = github([[{ id: 1, name: "scriptor-web" }]]);
    expect(await syncRepositories(db(), gh.source, clock + 10_000, 30_000)).toBeNull();
    expect(gh.seen).toEqual([]);
  });

  it("says it is not set up while there is no token", async () => {
    expect((await call("POST", `${BASE}/refresh`, { as: TANVIR })).status).toBe(503);
    expect((await call("POST", `${BASE}/refresh`, { as: MISBAH })).status).toBe(403);
  });
});

describe("organizing", () => {
  it("files repositories, keeps each in one git project, and writes history", async () => {
    const a = await json<GitProject>("POST", `${BASE}/projects`, { as: FARHAN, body: { name: "Scriptor", description: " ", opsProjectId: "prj_scriptor" }, status: 201 });
    const b = await json<GitProject>("POST", `${BASE}/projects`, { as: FARHAN, body: { name: "Shared" }, status: 201 });
    expect(a).toMatchObject({ name: "Scriptor", description: null, opsProject: { id: "prj_scriptor", name: "Scriptor" } });
    expect((await call("POST", `${BASE}/projects`, { as: FARHAN, body: { name: "scriptor" } })).status).toBe(409);
    expect((await call("POST", `${BASE}/projects`, { as: FARHAN, body: { name: "" } })).status).toBe(400);
    expect((await call("POST", `${BASE}/projects`, { as: FARHAN, body: { name: "X", opsProjectId: "prj_nope" } })).status).toBe(404);

    await call("POST", `${BASE}/place`, { as: FARHAN, body: { repositoryIds: ["ghr_2", "ghr_3"], gitProjectId: a.id } });
    await call("POST", `${BASE}/place`, { as: FARHAN, body: { repositoryIds: ["ghr_3"], gitProjectId: b.id } });
    expect((await repo("scriptor-api")).gitProjectId).toBe(a.id);
    expect((await repo("scriptor-old")).gitProjectId).toBe(b.id);
    expect((await call("POST", `${BASE}/place`, { as: FARHAN, body: { repositoryIds: ["ghr_3"], gitProjectId: "gpr_nope" } })).status).toBe(404);
    const moves = await db().select().from(schema.gitOrganizerHistory).where(eq(schema.gitOrganizerHistory.targetId, "ghr_3")).all();
    expect(moves.map((m) => [m.action, m.oldValue, m.newValue, m.changedBy])).toEqual(
      expect.arrayContaining([
        ["moved", { gitProjectId: null }, { gitProjectId: a.id }, FARHAN],
        ["moved", { gitProjectId: a.id }, { gitProjectId: b.id }, FARHAN],
      ]),
    );

    const linked = await json<LinkedGitProject[]>("GET", `${BASE}/linked?projectId=prj_scriptor`, { as: FARHAN });
    expect(linked.map((x) => [x.id, x.repositories.map((r) => r.name)])).toEqual([[a.id, ["scriptor-api"]]]);

    const edited = await json<GitProject>("PUT", `${BASE}/projects/${a.id}`, { as: FARHAN, body: { name: "Scriptor app" } });
    expect(edited).toMatchObject({ name: "Scriptor app", opsProject: null });
  });

  it("archives a git project to Unsorted and brings its repositories back on restore", async () => {
    const made = await json<GitProject>("POST", `${BASE}/projects`, { as: TANVIR, body: { name: "Short lived" }, status: 201 });
    await call("POST", `${BASE}/place`, { as: TANVIR, body: { repositoryIds: ["ghr_2"], gitProjectId: made.id } });
    expect((await call("DELETE", `${BASE}/projects/${made.id}`, { as: TANVIR })).status).toBe(204);
    expect((await repo("scriptor-api")).gitProjectId).toBeNull();
    expect((await view()).projects.map((p) => p.id)).not.toContain(made.id);
    const back = await json<GitOrganizerView>("POST", `${BASE}/projects/${made.id}/restore`, { as: TANVIR });
    expect(back.repositories.find((r) => r.id === "ghr_2")?.gitProjectId).toBe(made.id);
    expect((await call("POST", `${BASE}/projects/${made.id}/restore`, { as: TANVIR })).status).toBe(404);
  });

  it("changes only the labels it is given, and clears with null", async () => {
    await json("PATCH", `${BASE}/repositories/ghr_3`, { as: TANVIR, body: { environment: "development", version: "old", note: " replaced by scriptor-api " } });
    const after = await json<GitRepository>("PATCH", `${BASE}/repositories/ghr_3`, { as: TANVIR, body: { environment: null } });
    expect(after).toMatchObject({ environment: null, version: "old", note: "replaced by scriptor-api" });
    expect((await call("PATCH", `${BASE}/repositories/ghr_3`, { as: TANVIR, body: { environment: "live" } })).status).toBe(400);
    // Marked before Staging and Development became one choice, Dev.
    await db().update(schema.gitRepositories).set({ environment: "staging" }).where(eq(schema.gitRepositories.id, "ghr_3"));
    expect(await repo((await json<GitRepository>("PATCH", `${BASE}/repositories/ghr_3`, { as: TANVIR, body: { note: "x" } })).name)).toMatchObject({ environment: "development" });
    expect((await call("PATCH", `${BASE}/repositories/ghr_3`, { as: TANVIR, body: { environment: "staging" } })).status).toBe(400);
    expect((await call("PATCH", `${BASE}/repositories/ghr_404`, { as: TANVIR, body: {} })).status).toBe(404);
  });
});

describe("who has access", () => {
  const writes: [string, string, unknown?][] = [
    ["GET", BASE],
    ["GET", `${BASE}/linked?projectId=prj_scriptor`],
    ["POST", `${BASE}/projects`, { name: "Nope" }],
    ["PUT", `${BASE}/projects/x`, { name: "Nope" }],
    ["DELETE", `${BASE}/projects/x`],
    ["POST", `${BASE}/projects/x/restore`],
    ["POST", `${BASE}/place`, { repositoryIds: ["ghr_1"], gitProjectId: null }],
    ["PATCH", `${BASE}/repositories/ghr_1`, {}],
    ["GET", `${BASE}/access`],
  ];

  it("is closed to Members on every route, and choosing is for Superadmins", async () => {
    for (const [method, path, body] of writes) {
      expect((await call(method, path, { as: MISBAH, body })).status, `${method} ${path}`).toBe(403);
    }
    expect((await call("GET", BASE)).status).toBe(401);
    expect((await call("GET", BASE, { as: FARHAN })).status).toBe(200);
    expect((await call("GET", `${BASE}/access`, { as: FARHAN })).status).toBe(403);
    expect((await setAccess(FARHAN, [FARHAN])).status).toBe(403);
  });

  it("gives it to a Member and takes it from an Admin and another Superadmin", async () => {
    const start = await json<GitOrganizerAccess>("GET", `${BASE}/access`, { as: TANVIR });
    const ids = start.people.map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining([MONIR, FARHAN]));
    expect(ids).not.toContain(MISBAH);
    expect(start.candidates.map((p) => p.id)).toContain(MISBAH);
    expect(start.candidates.map((p) => p.id)).not.toContain(TANVIR);

    const next = await json<GitOrganizerAccess>("PUT", `${BASE}/access`, { as: TANVIR, body: { userIds: [...ids.filter((id) => id !== MONIR && id !== FARHAN), MISBAH] } });
    expect(next.people.map((p) => p.id)).toContain(MISBAH);
    expect((await call("GET", BASE, { as: MISBAH })).status).toBe(200);
    expect((await call("POST", `${BASE}/projects`, { as: MISBAH, body: { name: "By a Member" } })).status).toBe(201);
    // Not a member of that project, so it cannot be linked or read.
    expect((await call("GET", `${BASE}/linked?projectId=prj_monsoon`, { as: MISBAH })).status).toBe(403);
    expect((await call("GET", BASE, { as: FARHAN })).status).toBe(403);
    expect((await call("GET", BASE, { as: MONIR })).status).toBe(403);
    // A Superadmin who lost it cannot give it back to themselves.
    expect((await setAccess(MONIR, [MONIR])).status).toBe(403);
    expect((await json<Person>("GET", "/api/v1/me", { as: MISBAH })).gitOrganizerAccess).toBe(true);
    expect((await json<Person>("GET", "/api/v1/me", { as: MONIR })).gitOrganizerAccess).toBe(false);
    const log = await json<Page<AuditEntry>>("GET", "/api/v1/audit-log?limit=50", { as: TANVIR });
    expect(log.items.find((e) => e.action === "git_organizer.access_changed")?.details).toMatch(/Gave the Git Organizer to .*Misbah.*Took the Git Organizer from/);
  });

  it("goes back to the defaults, and never takes it from the Superadmin asking", async () => {
    expect((await setAccess(TANVIR, ["usr_nobody"])).status).toBe(404);
    await setAccess(TANVIR, [MONIR, FARHAN]);
    expect((await call("GET", BASE, { as: MISBAH })).status).toBe(403);
    for (const id of [TANVIR, MONIR, FARHAN]) expect((await call("GET", BASE, { as: id })).status).toBe(200);
    const row = await db().select({ a: schema.users.gitOrganizerAccess }).from(schema.users).where(eq(schema.users.id, FARHAN)).get();
    expect(row?.a).toBeNull();
  });
});

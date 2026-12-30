import type { GitOrganizerAccess, GitOrganizerView, GitProject, GitProjectInput, GitRepository, GitRepositoryInput, LinkedGitProject } from "@big-brain/types";
import { canUseGitOrganizer } from "@big-brain/shared";
import { ApiError } from "../errors";
import { qs, type Http } from "../http";
import { people, personRef, projectSeeds } from "../mock/fixtures";
import { mockOrdered, resetMockOrders, saveMockOrder } from "../mock/personal-order";
import { conflict, invalid, mockList, mockRead, mockWrite, newId, notFound, nowIso, viewer } from "../mock/transport";

/**
 * Git Organizer: the organization's GitHub repositories, filed into git projects. Admins and Superadmins, and the
 * people a Superadmin gives it to; a Superadmin can take it from anyone else. Nothing here changes GitHub.
 */
export interface GitOrganizerApi {
  /** Every repository and git project, and how the last read of GitHub went. */
  view(): Promise<GitOrganizerView>;
  /** Reads the list from GitHub now. A failure comes back in `sync.problem`. */
  refresh(): Promise<GitOrganizerView>;
  /** The git projects linked to a project of the Projects module. */
  linked(projectId: string): Promise<LinkedGitProject[]>;
  createProject(input: GitProjectInput): Promise<GitProject>;
  /** Replaces the name, description and link. */
  updateProject(id: string, input: GitProjectInput): Promise<GitProject>;
  /** Its repositories become Unsorted; `restoreProject` brings them back. */
  archiveProject(id: string): Promise<void>;
  restoreProject(id: string): Promise<GitOrganizerView>;
  /** Files repositories into a git project, or to Unsorted (null). */
  /** Saves the signed-in person's own order of the git projects. */
  setOrder(ids: string[]): Promise<void>;
  place(repositoryIds: string[], gitProjectId: string | null): Promise<void>;
  /** Fields left out stay as they are; null clears. */
  updateRepository(id: string, input: GitRepositoryInput): Promise<GitRepository>;
  /** Superadmins: who uses it, themselves left out. */
  access(): Promise<GitOrganizerAccess>;
  /** Superadmins: replaces that list. Takes effect at once. */
  setAccess(userIds: string[]): Promise<GitOrganizerAccess>;
}

// ---------- Mock ----------

/** Superadmins' choices, same rules as apps/api/src/modules/git-organizer/access.ts. */
const choices = new Map<string, boolean>();

export function mockGitOrganizerChoice(userId: string): boolean | undefined {
  return choices.get(userId);
}

const has = (p: { id: string; level: "member" | "admin" | "superadmin" }) => canUseGitOrganizer(p.level, choices.get(p.id));

function requireOrganizer(): void {
  if (!has(viewer())) throw new ApiError("forbidden", "You do not have access to the Git Organizer. Ask a Superadmin to give it to you.", 403);
}

function requireManager(): void {
  if (viewer().level !== "superadmin") throw new ApiError("forbidden", "Only Superadmins can choose who uses the Git Organizer.", 403);
  requireOrganizer();
}

type ProjectRow = GitProject & { archived: boolean };
type Seed = [name: string, language: string | null, pushedAt: string, extra?: Partial<GitRepository>];

const REPOSITORIES: Seed[] = [
  ["scriptor-web", "TypeScript", "2026-11-17T09:20:00Z", { description: "The Scriptor editor", gitProjectId: "gpr_scriptor", environment: "production", version: "current" }],
  ["scriptor-api", "TypeScript", "2026-11-16T12:05:00Z", { description: "Scriptor API and workers", gitProjectId: "gpr_scriptor", environment: "production", version: "current" }],
  ["scriptor-api-v2", "Go", "2026-11-17T15:40:00Z", { description: "Rewrite of the API", gitProjectId: "gpr_scriptor", environment: "development", version: "current" }],
  ["scriptor-old", "PHP", "2025-02-03T08:00:00Z", { gitProjectId: "gpr_scriptor", version: "old", note: "Replaced by scriptor-web", archived: true }],
  ["landing-page-2023", "HTML", "2023-08-20T08:00:00Z", { description: "First company site", archived: true }],
  ["monsoon-firmware", "C++", "2026-11-10T06:30:00Z", { description: "Rain and soil sensor firmware", gitProjectId: "gpr_monsoon", environment: "production", version: "current" }],
  ["monsoon-dashboard", "TypeScript", "2026-10-28T11:15:00Z", { gitProjectId: "gpr_monsoon", environment: "development", version: "current" }],
  ["ledger-mobile", "Dart", "2026-11-15T10:00:00Z", { description: "Accounting app for Android and iPhone" }],
  ["ledger-mobile-2024", "Java", "2024-12-20T10:00:00Z", { description: "First Android version" }],
  ["bangla-nlp-corpus", "Python", "2026-11-12T13:45:00Z", { description: "Annotated corpus of modern Bangla", private: false }],
  ["bangla-tokenizer", "Rust", "2026-09-02T07:10:00Z", { private: false }],
  ["company-website", "Astro", "2026-08-19T05:00:00Z", { description: "big-matrix.com" }],
  ["design-tokens", "CSS", "2026-07-01T05:00:00Z", { fork: true }],
  ["intern-sandbox", null, "2025-06-11T05:00:00Z", { missingSince: "2026-11-01T00:00:00Z" }],
];

/** Demo data, also the API's seed. */
export function gitOrganizerFixtures(): { projects: ProjectRow[]; repositories: GitRepository[] } {
  return {
    projects: [
      { id: "gpr_scriptor", name: "Scriptor", description: "Editor, API and the old PHP version", opsProject: { id: "prj_scriptor", name: "Scriptor" }, archived: false },
      { id: "gpr_monsoon", name: "Monsoon Sensors", description: null, opsProject: null, archived: false },
    ],
    repositories: REPOSITORIES.map(([name, language, pushedAt, extra], i) => ({
      id: `ghr_${900 + i}`,
      name,
      fullName: `BigMatrixLab/${name}`,
      url: `https://github.com/BigMatrixLab/${name}`,
      description: null,
      language,
      private: true,
      archived: false,
      fork: false,
      defaultBranch: "main",
      pushedAt: new Date(pushedAt).toISOString(),
      gitProjectId: null,
      environment: null,
      version: null,
      note: null,
      missingSince: null,
      ...extra,
    })),
  };
}

let state = gitOrganizerFixtures();
let lastSyncedAt = "2026-11-18T04:00:00.000Z";

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
const live = () => state.projects.filter((p) => !p.archived);
const strip = ({ id, name, description, opsProject }: ProjectRow): GitProject => ({ id, name, description, opsProject });
const shown = (r: GitRepository): GitRepository => ({ ...r, gitProjectId: live().some((p) => p.id === r.gitProjectId) ? r.gitProjectId : null });
const find = (id: string) => live().find((p) => p.id === id) ?? notFound("That git project");

function viewNow(): GitOrganizerView {
  return {
    organization: "BigMatrixLab",
    projects: mockOrdered("git_projects", live().map(strip).sort(byName)),
    repositories: state.repositories.map(shown).sort(byName),
    sync: { configured: true, lastSyncedAt, problem: null },
  };
}

function fields(input: GitProjectInput, exceptId?: string): Omit<GitProject, "id"> {
  const name = input.name.trim();
  if (!name) invalid("Enter a name.", { name: "Enter a name." });
  if (live().some((p) => p.id !== exceptId && p.name.toLowerCase() === name.toLowerCase())) conflict(`There is already a git project called ${name}. Choose another name.`);
  const ops = input.opsProjectId ? (projectSeeds.find((p) => p.id === input.opsProjectId) ?? notFound("That project")) : null;
  return { name, description: input.description?.trim() || null, opsProject: ops ? { id: ops.id, name: ops.name } : null };
}

function accessView(): GitOrganizerAccess {
  const others = people.filter((p) => p.status === "active" && p.id !== viewer().id);
  return { people: others.filter(has).map((p) => personRef(p.id)).sort(byName), candidates: others.map((p) => personRef(p.id)).sort(byName) };
}

/** Puts the mock's data and choices back, for tests. */
export function resetGitOrganizerMock(): void {
  state = gitOrganizerFixtures();
  choices.clear();
  resetMockOrders();
}

export function mockGitOrganizerApi(): GitOrganizerApi {
  return {
    view: () =>
      mockList(
        () => {
          requireOrganizer();
          return viewNow();
        },
        () => ({ organization: "BigMatrixLab", projects: [], repositories: [], sync: { configured: false, lastSyncedAt: null, problem: null } }),
      ),
    refresh: () =>
      mockWrite(() => {
        requireOrganizer();
        lastSyncedAt = nowIso();
        return viewNow();
      }),
    setOrder: (ids) =>
      mockWrite(() => {
        requireOrganizer();
        saveMockOrder("git_projects", live().sort(byName), ids);
      }),
    linked: (projectId) =>
      mockRead(() => {
        requireOrganizer();
        const all = viewNow();
        return all.projects.filter((p) => p.opsProject?.id === projectId).map((p) => ({ ...p, repositories: all.repositories.filter((r) => r.gitProjectId === p.id) }));
      }),
    createProject: (input) =>
      mockWrite(() => {
        requireOrganizer();
        const row = { id: newId("gpr"), ...fields(input), archived: false };
        state.projects.push(row);
        return strip(row);
      }),
    updateProject: (id, input) =>
      mockWrite(() => {
        requireOrganizer();
        return strip(Object.assign(find(id), fields(input, id)));
      }),
    archiveProject: (id) =>
      mockWrite(() => {
        requireOrganizer();
        find(id).archived = true;
      }),
    restoreProject: (id) =>
      mockWrite(() => {
        requireOrganizer();
        const row = state.projects.find((p) => p.id === id && p.archived) ?? notFound("That git project");
        row.archived = false;
        return viewNow();
      }),
    place: (repositoryIds, gitProjectId) =>
      mockWrite(() => {
        requireOrganizer();
        if (gitProjectId) find(gitProjectId);
        for (const r of state.repositories) if (repositoryIds.includes(r.id)) r.gitProjectId = gitProjectId;
      }),
    updateRepository: (id, input) =>
      mockWrite(() => {
        requireOrganizer();
        const row = state.repositories.find((r) => r.id === id) ?? notFound("That repository");
        if (input.environment !== undefined) row.environment = input.environment;
        if (input.version !== undefined) row.version = input.version;
        if (input.note !== undefined) row.note = input.note?.trim() || null;
        return shown(row);
      }),
    access: () =>
      mockRead(() => {
        requireManager();
        return accessView();
      }),
    setAccess: (userIds) =>
      mockWrite(() => {
        requireManager();
        for (const p of people.filter((x) => x.status === "active" && x.id !== viewer().id)) {
          const want = userIds.includes(p.id);
          if (want === canUseGitOrganizer(p.level, null)) choices.delete(p.id);
          else choices.set(p.id, want);
        }
        return accessView();
      }),
  };
}

// ---------- HTTP ----------

export function httpGitOrganizerApi(http: Http): GitOrganizerApi {
  const base = "/v1/git-organizer";
  const project = (id: string) => `${base}/projects/${encodeURIComponent(id)}`;
  return {
    view: () => http.get(base),
    refresh: () => http.post(`${base}/refresh`),
    setOrder: (ids) => http.put(`${base}/order`, { ids }),
    linked: (projectId) => http.get(`${base}/linked${qs({ projectId })}`),
    createProject: (input) => http.post(`${base}/projects`, input),
    updateProject: (id, input) => http.put(project(id), input),
    archiveProject: (id) => http.delete(project(id)),
    restoreProject: (id) => http.post(`${project(id)}/restore`),
    place: (repositoryIds, gitProjectId) => http.post(`${base}/place`, { repositoryIds, gitProjectId }),
    updateRepository: (id, input) => http.patch(`${base}/repositories/${encodeURIComponent(id)}`, input),
    access: () => http.get(`${base}/access`),
    setAccess: (userIds) => http.put(`${base}/access`, { userIds }),
  };
}

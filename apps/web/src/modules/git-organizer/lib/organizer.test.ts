import { describe, expect, it } from "vitest";
import type { GitProject, GitRepository } from "@big-brain/types";
import { draggedIds, filterRepositories, NO_FILTERS, placesOf, sectionsFor } from "./organizer";

const repo = (id: string, extra: Partial<GitRepository> = {}): GitRepository => ({
  id, name: id, fullName: id, url: "", description: null, language: null, private: true, archived: false, fork: false, defaultBranch: null,
  pushedAt: null, gitProjectId: null, environment: null, version: null, note: null, missingSince: null, ...extra,
});
const project = (id: string): GitProject => ({ id, name: id, description: null, opsProject: null });
const ids = (rows: GitRepository[]) => rows.map((r) => r.id);

const rows = [
  repo("api", { gitProjectId: "p1", environment: "production", pushedAt: "2026-01-01T00:00:00Z", language: "Go" }),
  repo("web", { gitProjectId: "p1", version: "old", pushedAt: "2026-02-01T00:00:00Z", note: "Replaced by site" }),
  repo("lab", { archived: true }),
  repo("gone", { missingSince: "2026-01-01T00:00:00Z", archived: true }),
];
const view = { projects: [project("p1"), project("p2")], repositories: rows };

describe("filterRepositories", () => {
  it("puts the last pushed first, or sorts by name", () => {
    expect(ids(filterRepositories(rows, NO_FILTERS))).toEqual(["web", "api", "gone", "lab"]);
    expect(ids(filterRepositories(rows, { ...NO_FILTERS, sort: "name" }))).toEqual(["api", "gone", "lab", "web"]);
  });
  it("searches names, descriptions and notes, every word", () => {
    expect(ids(filterRepositories(rows, { ...NO_FILTERS, search: "site REPLACED" }))).toEqual(["web"]);
  });
  it("filters by label, by no label, by language and by state", () => {
    expect(ids(filterRepositories(rows, { ...NO_FILTERS, environment: "production" }))).toEqual(["api"]);
    expect(ids(filterRepositories(rows, { ...NO_FILTERS, version: "none", language: "Go" }))).toEqual(["api"]);
    expect(ids(filterRepositories(rows, { ...NO_FILTERS, state: "archived" }))).toEqual(["lab"]);
    expect(ids(filterRepositories(rows, { ...NO_FILTERS, state: "missing" }))).toEqual(["gone"]);
  });
});

describe("sectionsFor", () => {
  it("shows every git project then Unsorted, and hides empty ones while filtering", () => {
    expect(sectionsFor(view, "all", NO_FILTERS).map((s) => [s.project?.id ?? null, s.repositories.length])).toEqual([["p1", 2], ["p2", 0], [null, 2]]);
    expect(sectionsFor(view, "all", { ...NO_FILTERS, search: "api" }).map((s) => s.project?.id)).toEqual(["p1"]);
  });
  it("shows one shelf, empty or not", () => {
    expect(sectionsFor(view, "p2", NO_FILTERS)).toHaveLength(1);
    expect(ids(sectionsFor(view, "unsorted", NO_FILTERS)[0]!.repositories)).toEqual(["gone", "lab"]);
  });
});

it("remembers where each repository was, for Undo", () => {
  expect([...placesOf(rows, ["api", "lab"])]).toEqual([["p1", ["api"]], [null, ["lab"]]]);
});

it("drags the selection only when the dragged one is in it", () => {
  expect(draggedIds("a", new Set(["a", "b"]))).toEqual(["a", "b"]);
  expect(draggedIds("c", new Set(["a", "b"]))).toEqual(["c"]);
});

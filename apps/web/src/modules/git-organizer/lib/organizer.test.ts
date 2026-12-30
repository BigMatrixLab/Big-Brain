import { describe, expect, it } from "vitest";
import type { GitRepository } from "@big-brain/types";
import { countWords, draggedIds, filterRepositories, isArchived, NO_FILTERS, onShelf, placesOf, tickRows, withProject } from "./organizer";

const repo = (id: string, extra: Partial<GitRepository> = {}): GitRepository => ({
  id, name: id, fullName: id, url: "", description: null, language: null, private: true, archived: false, fork: false, defaultBranch: null,
  pushedAt: null, gitProjectId: null, environment: null, version: null, note: null, missingSince: null, ...extra,
});
const ids = (rows: GitRepository[]) => rows.map((r) => r.id);

const rows = [
  repo("api", { gitProjectId: "p1", environment: "production", pushedAt: "2026-01-01T00:00:00Z", language: "Go" }),
  repo("web", { gitProjectId: "p1", version: "old", pushedAt: "2026-02-01T00:00:00Z", note: "Replaced by site" }),
  repo("lab", { archived: true }),
  repo("gone", { missingSince: "2026-01-01T00:00:00Z", archived: true }),
];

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
    expect(ids(filterRepositories(rows, { ...NO_FILTERS, environment: "none" }))).toEqual(["web", "gone", "lab"]);
    expect(ids(filterRepositories(rows, { ...NO_FILTERS, language: "Go" }))).toEqual(["api"]);
    expect(ids(filterRepositories(rows, { ...NO_FILTERS, state: "active" }))).toEqual(["web", "api", "lab"]);
    expect(ids(filterRepositories(rows, { ...NO_FILTERS, state: "missing" }))).toEqual(["gone"]);
  });
});

it("puts away what is archived on GitHub, but not what GitHub no longer lists", () => {
  expect(ids(rows.filter(isArchived))).toEqual(["lab"]);
  expect([countWords(1), countWords(2, "archived")]).toEqual(["1 repository", "2 archived repositories"]);
});

it("shows everything, Unsorted, or one git project", () => {
  expect(onShelf(rows, "all")).toHaveLength(4);
  expect(ids(onShelf(rows, "unsorted"))).toEqual(["lab", "gone"]);
  expect(ids(onShelf(rows, "p1"))).toEqual(["api", "web"]);
  expect(onShelf(rows, "p2")).toEqual([]);
});

it("ticks one, or a range with Shift in either direction", () => {
  const shown = ["a", "b", "c", "d"];
  expect([...tickRows(new Set(), shown, "b", null, true)]).toEqual(["b"]);
  expect([...tickRows(new Set(["d"]), shown, "b", "d", true)].sort()).toEqual(["b", "c", "d"]);
  expect([...tickRows(new Set(shown), shown, "c", "a", true)]).toEqual(["d"]);
  // The last one ticked is hidden by a filter now.
  expect([...tickRows(new Set(), shown, "c", "gone", true)]).toEqual(["c"]);
});

it("adds and renames git projects by name, until someone has arranged them", () => {
  const p = (name: string, id = name) => ({ id, name, description: null, opsProject: null });
  const names = (list: { name: string }[]) => list.map((x) => x.name).join(" ");
  expect(names(withProject([p("A"), p("C")], p("b")))).toBe("A b C");
  expect(names(withProject([p("C"), p("A")], p("B")))).toBe("C A B");
  expect(names(withProject([p("C"), p("A")], p("Z", "C")))).toBe("Z A");
});

it("remembers where each repository was, for Undo", () => {
  expect([...placesOf(rows, ["api", "lab"])]).toEqual([["p1", ["api"]], [null, ["lab"]]]);
});

it("drags the selection only when the dragged one is in it", () => {
  expect(draggedIds("a", new Set(["a", "b"]))).toEqual(["a", "b"]);
  expect(draggedIds("c", new Set(["a", "b"]))).toEqual(["c"]);
});

import type { GitEnvironment, GitProject, GitRepository, GitSyncProblem } from "@big-brain/types";

export const ENVIRONMENT_LABEL: Record<GitEnvironment, string> = { production: "Production", development: "Dev" };

export const SYNC_PROBLEM: Record<GitSyncProblem, string> = {
  rejected: "GitHub did not accept the token. It may have expired or lost access to the organization. Ask whoever runs the server to set a new one.",
  no_organization: "GitHub could not find the organization with this token. Check the token belongs to the organization.",
  rate_limited: "GitHub asked us to slow down. The list refreshes by itself within the hour.",
  unreachable: "GitHub did not answer. The list refreshes by itself within the hour.",
  too_many: "The organization has more than 2,000 repositories. Only the first 2,000 are read.",
};

/** What the rail can show: every repository, the ones in no git project, or one git project (its id). */
export type Shelf = "all" | "unsorted" | (string & {});

export interface RepositoryFilters {
  search: string;
  environment: "" | GitEnvironment | "none";
  language: string;
  state: "" | "active" | "missing";
  sort: "pushed" | "name";
}

export const NO_FILTERS: RepositoryFilters = { search: "", environment: "", language: "", state: "", sort: "pushed" };

/** Sorting is not a filter: it hides nothing. */
export function isFiltering(f: RepositoryFilters): boolean {
  return Boolean(f.search.trim() || f.environment || f.language || f.state);
}

/** How many of the choices in the Filters sheet are on. The search box shows its own words. */
export function activeFilters(f: RepositoryFilters): number {
  return [f.environment, f.language, f.state].filter(Boolean).length;
}

const labelMatches = (value: string | null, wanted: string) => !wanted || (wanted === "none" ? value === null : value === wanted);

export function filterRepositories(rows: readonly GitRepository[], f: RepositoryFilters): GitRepository[] {
  const words = f.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const kept = rows.filter((r) => {
    const text = `${r.name} ${r.description ?? ""} ${r.note ?? ""}`.toLowerCase();
    const state = r.missingSince ? "missing" : "active";
    return (
      words.every((w) => text.includes(w)) &&
      labelMatches(r.environment, f.environment) &&
      (!f.language || r.language === f.language) &&
      (!f.state || f.state === state)
    );
  });
  return kept.sort((a, b) => (f.sort === "pushed" ? (b.pushedAt ?? "").localeCompare(a.pushedAt ?? "") : 0) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

/** Archived on GitHub. One GitHub no longer lists is "not found" instead: it needs a look, so it is not put away. */
export const isArchived = (r: GitRepository) => r.archived && !r.missingSince;

/** The repositories on one shelf, or all of them. */
export function onShelf(rows: readonly GitRepository[], shelf: Shelf): GitRepository[] {
  if (shelf === "all") return [...rows];
  return rows.filter((r) => r.gitProjectId === (shelf === "unsorted" ? null : shelf));
}

/** The selection after ticking one row. With Shift, every row from the last one ticked to this one follows it. */
export function tickRows(selected: ReadonlySet<string>, shown: readonly string[], id: string, last: string | null, shift: boolean): Set<string> {
  const next = new Set(selected);
  const on = !next.has(id);
  const from = shift && last !== null ? shown.indexOf(last) : -1;
  const to = shown.indexOf(id);
  const ids = from < 0 ? [id] : shown.slice(Math.min(from, to), Math.max(from, to) + 1);
  for (const one of ids) {
    if (on) next.add(one);
    else next.delete(one);
  }
  return next;
}

/** The git projects after one is made, renamed or brought back: by name while they still are, else it keeps its place or goes last. */
export function withProject(projects: readonly GitProject[], project: GitProject): GitProject[] {
  const byName = (a: GitProject, b: GitProject) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  const inPlace = projects.some((p) => p.id === project.id) ? projects.map((p) => (p.id === project.id ? project : p)) : [...projects, project];
  const named = projects.every((p, i) => i === 0 || byName(projects[i - 1]!, p) <= 0);
  return named ? inPlace.sort(byName) : inPlace;
}

/** Repositories by the git project they are in now, to put them back on Undo. */
export function placesOf(rows: readonly GitRepository[], ids: readonly string[]): Map<string | null, string[]> {
  const out = new Map<string | null, string[]>();
  for (const r of rows) if (ids.includes(r.id)) out.set(r.gitProjectId, [...(out.get(r.gitProjectId) ?? []), r.id]);
  return out;
}

/** What a drag moves: the whole selection when the dragged repository is part of it, else just that one. */
export function draggedIds(id: string, selected: ReadonlySet<string>): string[] {
  return selected.has(id) ? [...selected] : [id];
}

export const countWords = (n: number, kind = "") => `${n} ${kind}${kind && " "}${n === 1 ? "repository" : "repositories"}`;

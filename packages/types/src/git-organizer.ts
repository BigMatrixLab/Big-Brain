import type { PersonRef } from "./core";

export type GitEnvironment = "production" | "staging" | "development";
export type GitVersion = "current" | "old";

/** A GitHub repository of the organization, with where it is filed here. */
export interface GitRepository {
  id: string;
  name: string;
  /** "BigMatrixLab/scriptor-web". */
  fullName: string;
  url: string;
  description: string | null;
  language: string | null;
  private: boolean;
  /** Archived on GitHub. */
  archived: boolean;
  fork: boolean;
  defaultBranch: string | null;
  pushedAt: string | null;
  /** The git project it is in; null is Unsorted. */
  gitProjectId: string | null;
  environment: GitEnvironment | null;
  version: GitVersion | null;
  note: string | null;
  /** GitHub stopped listing it then: deleted, moved away, or the token lost access. */
  missingSince: string | null;
}

/** A group of repositories. Not a project of the Projects module, though it may link to one. */
export interface GitProject {
  id: string;
  name: string;
  description: string | null;
  opsProject: { id: string; name: string } | null;
}

/** Why the last refresh failed. */
export type GitSyncProblem = "rejected" | "no_organization" | "rate_limited" | "unreachable" | "too_many";

export interface GitSyncState {
  /** False until the Worker secret GITHUB_TOKEN is set. */
  configured: boolean;
  /** The last time the whole list was read. */
  lastSyncedAt: string | null;
  problem: GitSyncProblem | null;
}

export interface GitOrganizerView {
  organization: string;
  projects: GitProject[];
  repositories: GitRepository[];
  sync: GitSyncState;
}

export interface GitProjectInput {
  name: string;
  description?: string | null;
  opsProjectId?: string | null;
}

export interface GitRepositoryInput {
  environment?: GitEnvironment | null;
  version?: GitVersion | null;
  note?: string | null;
}

/** The git projects linked to one project of the Projects module, with their repositories. */
export interface LinkedGitProject extends GitProject {
  repositories: GitRepository[];
}

/** Who uses the Git Organizer, without the Superadmin asking (they cannot take it from themselves). */
export interface GitOrganizerAccess {
  people: PersonRef[];
  candidates: PersonRef[];
}

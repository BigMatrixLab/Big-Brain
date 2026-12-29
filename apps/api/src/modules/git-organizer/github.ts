import type { GitSyncProblem } from "@big-brain/types";

/*
 * Reads the organization's repositories from GitHub's GraphQL API: only the fields we keep, so a page of 100 is
 * small enough to parse within the free plan's CPU time. Read only; nothing here ever writes to GitHub.
 */

export interface GithubRepository {
  id: string;
  name: string;
  fullName: string;
  url: string;
  description: string | null;
  language: string | null;
  isPrivate: boolean;
  isArchived: boolean;
  isFork: boolean;
  defaultBranch: string | null;
  pushedAt: number | null;
}

export interface GithubPage {
  repositories: GithubRepository[];
  next: string | null;
}

/** GitHub could not be read. `problem` is what the page tells people. */
export class GithubError extends Error {
  constructor(readonly problem: GitSyncProblem) {
    super(`github: ${problem}`);
  }
}

export interface GithubSource {
  token: string;
  organization: string;
  fetch?: typeof fetch;
}

const QUERY = `query($org:String!,$after:String){organization(login:$org){repositories(first:100,after:$after,orderBy:{field:CREATED_AT,direction:ASC}){pageInfo{hasNextPage endCursor}nodes{databaseId name nameWithOwner url description isPrivate isArchived isFork pushedAt primaryLanguage{name}defaultBranchRef{name}}}}}`;

interface Node {
  databaseId: number;
  name: string;
  nameWithOwner: string;
  url: string;
  description: string | null;
  isPrivate: boolean;
  isArchived: boolean;
  isFork: boolean;
  pushedAt: string | null;
  primaryLanguage: { name: string } | null;
  defaultBranchRef: { name: string } | null;
}

interface Answer {
  data?: { organization: { repositories: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: (Node | null)[] } } | null };
  errors?: { type?: string }[];
}

export async function fetchRepositories(source: GithubSource, after: string | null): Promise<GithubPage> {
  const send = source.fetch ?? fetch;
  let res: Response;
  try {
    res = await send("https://api.github.com/graphql", {
      method: "POST",
      headers: { authorization: `Bearer ${source.token}`, "content-type": "application/json", "user-agent": "ops-git-organizer" },
      body: JSON.stringify({ query: QUERY, variables: { org: source.organization, after } }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new GithubError("unreachable");
  }
  if (res.status === 429 || (res.status === 403 && (res.headers.get("x-ratelimit-remaining") === "0" || res.headers.has("retry-after")))) throw new GithubError("rate_limited");
  if (res.status === 401 || res.status === 403) throw new GithubError("rejected");
  if (!res.ok) throw new GithubError("unreachable");
  const answer = (await res.json().catch(() => null)) as Answer | null;
  if (answer?.errors?.some((e) => e.type === "RATE_LIMITED")) throw new GithubError("rate_limited");
  if (answer?.errors?.some((e) => e.type === "FORBIDDEN")) throw new GithubError("rejected");
  if (!answer?.data) throw new GithubError("unreachable");
  const list = answer.data.organization?.repositories;
  if (!list) throw new GithubError("no_organization");
  return {
    repositories: list.nodes.flatMap((n) =>
      n
        ? {
            id: `ghr_${n.databaseId}`,
            name: n.name,
            fullName: n.nameWithOwner,
            url: n.url,
            description: n.description || null,
            language: n.primaryLanguage?.name ?? null,
            isPrivate: n.isPrivate,
            isArchived: n.isArchived,
            isFork: n.isFork,
            defaultBranch: n.defaultBranchRef?.name ?? null,
            pushedAt: n.pushedAt ? Date.parse(n.pushedAt) : null,
          }
        : [],
    ),
    next: list.pageInfo.hasNextPage ? list.pageInfo.endCursor : null,
  };
}

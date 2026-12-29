# 0022. Git Organizer keeps a read-only copy of GitHub's repository list

- **Status:** Accepted
- **Date:** 2026-12-29

## Context

The organization has many GitHub repositories. One product can have three or four: old versions, new ones, development and production. GitHub has no folders. We want them grouped in the app, with our own notes, without touching GitHub.

## Decision

1. One organization, read with one fine-grained personal access token held as the Worker secret `GITHUB_TOKEN`. It has read access to repository metadata only. The app never writes to GitHub and never reads code.
2. The list is copied to D1 (`git_repositories`) every hour and on Refresh. The page reads D1, so it is fast and works while GitHub is down.
3. The copy comes from GitHub's GraphQL API, which returns only the fields we ask for. One request and one SQL statement cover 100 repositories, and only changed rows are written, so a sync fits the free plan. It stops at 2,000 repositories.
4. A row is keyed by GitHub's own id, so a renamed repository keeps its place, labels and note.
5. A repository GitHub stops listing is marked missing, never removed. This happens only after a complete, non-empty read, so a bad token cannot mark everything missing.
6. Groups are called git projects and are separate from Projects. A repository is in one at most. A link to a project is optional.
7. Access follows the level by default (Admins and Superadmins) with one nullable column for a Superadmin's choice either way. Superadmins cannot take their own access away, so someone can always give it back.

## Consequences

- People with access see the names and descriptions of private repositories, even without a GitHub account.
- The token expires (a year at most). The page then says GitHub did not accept it, and the last list stays.
- A new repository can take up to an hour to show, or press Refresh.
- Migration `0044_git_organizer` adds the tables and the column.

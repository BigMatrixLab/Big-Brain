# git-organizer

Git Organizer: the GitHub organization's repositories, filed into git projects with an environment, a version and a note. Read only towards GitHub (decision 0022). Admins and Superadmins, and the people a Superadmin gives it to; a Superadmin can take it from anyone else (`access.ts`, routes in `routes-access.ts`).

- `github.ts`: reads one page of 100 repositories.
- `sync.ts`: the `git-sync` job (every 5 minutes from `apps/worker`, reads GitHub once an hour) and Refresh.
- `queries.ts`: what the page and the project page show.

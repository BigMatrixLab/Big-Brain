# DevOps

## Environments

| Environment | Where | Data |
| --- | --- | --- |
| Local | `pnpm dev`: Wrangler runs the API with a local D1, R2 and Durable Objects, and Next.js serves the web app | Demo data (`pnpm dev:reset` rebuilds it) |
| Staging | Separate Workers, D1 database and R2 bucket on the same free account | Test data only |
| Production | Main Workers, D1 and R2 | Real data |

The free plan allows 10 D1 databases and 100 Workers per account, so staging costs nothing. Production steps are in [docs/12-deployment](../12-deployment/README.md).

## Continuous integration (GitHub Actions)

The workflows are in `.github/workflows`. Only `ci.yml` and `deploy.yml` do real work today; the others are placeholders that run only when started by hand.

| Workflow | Runs on | Does today |
| --- | --- | --- |
| `ci.yml` | Every push and pull request | Job `check`: install, `pnpm typecheck`, `pnpm test` (all unit tests, including the API tests in the Workers runtime), `pnpm build`. Job `e2e` (after `check`): installs Chromium and runs `pnpm e2e` on mock data |
| `deploy.yml` | Started by hand | Builds and deploys only the web preview (`apps/web`, mock data) with `wrangler deploy`. Does not deploy the API or the cron Worker, apply migrations or set secrets |
| `lint.yml`, `test.yml`, `security.yml`, `release.yml` | Started by hand | Placeholders that only print a message |

Planned: lint, a weekly dependency audit and secret scan, a deploy that applies D1 migrations and deploys `apps/api` and `apps/worker` to staging (production started by hand), and release notes from tags.

GitHub Actions minutes are free for this use. Cloudflare deploys use an API token stored as a GitHub secret. GitHub has not run CI yet (see `HANDOFF.md`).

## Migrations

- Schema is in `packages/db/src/schema`. After a change, run `pnpm --filter @big-brain/api db:generate` (drizzle-kit). It writes a new SQL file to `database/migrations`.
- Applied with `wrangler d1 migrations apply DB` from `apps/api` (`--remote` for the deployed database). Locally, `pnpm dev:reset` rebuilds the database from the schema instead.
- Never edit a migration that has run anywhere. Add a new one.
- Before applying to production, note the current time: D1 Time Travel can restore to that point if a migration goes wrong.

## Secrets

- Local: `apps/api/.dev.vars`, created with random values by the first `pnpm dev`. Never committed.
- Deployed: `wrangler secret put <NAME>` per Worker. `CRON_SECRET` goes in both `apps/api` and `apps/worker`. Names are listed in `.env.example`.

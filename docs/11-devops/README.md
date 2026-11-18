# DevOps

## Environments

| Environment | Where | Data |
| --- | --- | --- |
| Local | Wrangler on the developer's machine | Local D1, R2 and Durable Objects |
| Staging | Separate Workers, D1 database and R2 bucket on the same free account | Test data only |
| Production | Main Workers, D1 and R2 | Real data |

The free plan allows 10 D1 databases and 100 Workers per account, so staging costs nothing.

## Continuous integration (GitHub Actions)

The workflows in `.github/workflows` are placeholders until the code exists. Planned:

| Workflow | Runs on | Does |
| --- | --- | --- |
| `ci.yml` | Pull requests | Install, typecheck, build all apps |
| `lint.yml` | Pull requests | ESLint and Prettier check |
| `test.yml` | Pull requests | Unit and API tests; end-to-end on `main` |
| `security.yml` | Weekly and pull requests | Dependency audit, secret scanning |
| `deploy.yml` | Push to `main` | Apply D1 migrations, deploy to staging; production deploy started by hand |
| `release.yml` | Tags | Changelog and release notes |

GitHub Actions minutes are free for this use. Cloudflare deploys use an API token stored as a GitHub secret.

## Migrations

- Written with Drizzle, stored in `database/migrations`, applied with `wrangler d1 migrations apply`.
- Never edit a migration that has run anywhere. Add a new one.
- Before applying to production, note the current time: D1 Time Travel can restore to that point if a migration goes wrong.

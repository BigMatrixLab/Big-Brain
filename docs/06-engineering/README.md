# Engineering

How to work in this repository. Coding rules are in `.claude/rules/`.

## Requirements

- Node.js (version in `.nvmrc`)
- pnpm
- A Cloudflare account (free) and Wrangler, logged in with `wrangler login`
- Linux, macOS or WSL on Windows (the Next.js and Wrangler tooling is most reliable there)

## Repository layout

| Path | Contents |
| --- | --- |
| `apps/web` | Next.js static export (frontend) |
| `apps/api` | Main Worker: Hono API, WebSocket entry, Durable Objects |
| `apps/worker` | Cron Worker for scheduled jobs |
| `packages/types`, `shared`, `validation` | Types, constants, Zod schemas shared by all apps |
| `packages/api-client` | Typed client the web app uses to call the API |
| `packages/ui`, `design-system` | Components and design tokens |
| `packages/document-templates` | Letterheads and PDF layouts per entity |
| `database/` | Drizzle schema, migrations, seeds |
| `docs/` | Documentation |

## Module pattern

Each module has the same name in the web app and the API.

```
apps/api/src/modules/logbook/
  routes.ts      Hono routes, permission checks, input validation
  service.ts     Business rules; the only thing other modules may call
  queries.ts     Drizzle queries for this module's tables
  *.test.ts

apps/web/src/modules/logbook/
  pages/         Screens
  components/    Module-specific components
  hooks.ts       Data fetching through packages/api-client
```

## Local development (planned)

```
pnpm install
pnpm db:migrate:local     # apply migrations to the local D1
pnpm db:seed:local        # roles, entities, document types, first Superadmin
pnpm dev                  # web, api and worker together
```

Wrangler runs D1, R2 and Durable Objects locally, so no Cloudflare resources are touched during development.

## Environment variables and secrets

Names only; values never go in the repository. See `.env.example`.

| Name | Used by | Purpose |
| --- | --- | --- |
| `APP_URL` | api, worker | Public URL, used in emails and links |
| `BETTER_AUTH_SECRET` | api | Signs sessions and tokens |
| `PASSWORD_PEPPER` | api | Secret added to every password hash |
| `BREVO_API_KEY` | api, worker | Sending email |
| `MAIL_FROM` | api, worker | Sender address |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | api, worker | Web Push |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ACCOUNT_ID`, `R2_BUCKET` | api | Signing upload and download URLs |
| `TOTP_ENCRYPTION_KEY` | api | Encrypts stored 2FA secrets |

Bindings (D1, R2, Durable Objects) are declared in each app's `wrangler.jsonc`.

## Branches and commits

- Branch from `main`: `<module>/<short-description>`.
- Commits are authored by the developer. No AI co-author lines.
- Open a pull request; CI must pass before merging.

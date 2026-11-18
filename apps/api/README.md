# API

The backend: one Cloudflare Worker (Hono) that serves the JSON API (`/api/*`), WebSockets (`/ws/*`) and the web app's static build (`apps/web/out`). It uses D1 (Drizzle), R2 for files, and two Durable Objects: `Conversation` (one per chat conversation) and `Dispatcher` (sends queued email and push). Contract: `docs/07-api/README.md`. Tables: `docs/08-database/README.md`. Decisions: 0006, 0011, 0012, 0013.

## Folder layout

```
apps/api/
├── src/
│   ├── index.ts            Hono app, mounts every module, exports the Durable Objects
│   ├── env.ts              Worker bindings, vars and secrets (typed)
│   ├── common/             session, permissions, audit, errors, files, notify, validation
│   ├── lib/                Web Crypto helpers: password, totp, crypto, recovery codes, ids, web-push
│   ├── modules/<module>/   routes.ts, service.ts, seed.ts (larger modules split further)
│   ├── durable/            Conversation and Dispatcher Durable Objects
│   └── seed/               demo accounts and the seed runner
├── scripts/
│   ├── setup-local.ts      writes .dev.vars, rebuilds the local D1, loads the demo data
│   ├── schema-sql.ts       CREATE statements from the Drizzle schema
│   └── seed-sql.ts         the demo seed as SQL
├── test/                   Vitest in the Workers runtime (one file per module)
├── drizzle.config.ts       drizzle-kit settings (migrations go to ../../database/migrations)
└── wrangler.jsonc          bindings, vars, assets, Durable Object classes
```

Modules: `auth`, `people`, `roles`, `files`, `projects`, `chat`, `meetings`, `logbook`, `finance`, `documents`, `notifications`, `dashboards`, `audit`, `jobs` (cron entry), `dev` (development only). The schema lives in `packages/db`, shared Zod schemas in `packages/validation`.

## Settings

Vars are in `wrangler.jsonc`. Secrets come from `.dev.vars` locally and `wrangler secret put` in production. `.env.example` at the repo root lists the names.

| Name | Kind | Purpose |
| --- | --- | --- |
| `ENVIRONMENT` | var | `development`, `test` or `production` |
| `APP_URL` | var | Public origin, used in email links |
| `MAIL_FROM` | var | Sender of email |
| `PBKDF2_ITERATIONS` | var | Password hashing cost (decision 0003) |
| `DEV_WEB_ORIGIN` | var | Next dev server origin, allowed for CORS in development only |
| `AUTH_SECRET` | secret | Signs the short-lived file URLs (decision 0012) |
| `PASSWORD_PEPPER` | secret | Pepper for password hashes |
| `TOTP_ENCRYPTION_KEY` | secret | Encrypts authenticator secrets |
| `CRON_SECRET` | secret | Shared with `apps/worker`; guards `/api/internal/jobs/*` |
| `BREVO_API_KEY` | secret | Email. Without it, mail waits in the outbox |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | secret | Web Push |
| `DEV_FIXED_2FA_CODE` | secret, dev only | A second-step code that always works. Never in production |
| `SEED_DEMO` | secret, dev only | `1` fills empty chat conversations with demo history. Never in production |

## Commands

Run from `apps/api` (or use `pnpm dev` from the repo root to start the API and the web app together).

```sh
pnpm dev                          # wrangler dev on http://localhost:8787
pnpm setup:local                  # new .dev.vars (if missing) and a fresh local D1 with demo data
pnpm db:generate                  # new migration from schema changes (database/migrations)
pnpm typecheck
npx vitest run                    # tests, in the Workers runtime
wrangler d1 migrations apply DB --remote   # apply migrations to production
wrangler deploy                   # deploy (build the web app first)
```

Development only: http://localhost:8787/api/dev/mail lists the emails the API would have sent.

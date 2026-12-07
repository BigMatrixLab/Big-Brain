# Backend on its own Cloudflare account

Decision 0019: the API runs on one Cloudflare account and the web app on another. This page covers the backend side. The frontend is on Cloudflare Pages at `ops.big-matrix.com` (`frontend-pages-setup.md`).

## What runs where

| Piece | Account | Name |
|---|---|---|
| API Worker (`/api/*`, `/ws/*`, no web app) | Bigmatrixsolutions | `big-brain-api`, https://big-brain-api.bigmatrixsolutions.workers.dev |
| Cron Worker | Bigmatrixsolutions | `big-brain-api-cron` (same three schedules as `apps/worker/wrangler.jsonc`) |
| D1 database | Bigmatrixsolutions | `big-brain` |
| R2 bucket (private) | Bigmatrixsolutions | `big-brain-files` |
| Email | Mailtrap | from `hr@big-matrix.com` (domain verified in Mailtrap) |

Config files: `apps/api/wrangler.backend.jsonc` and `apps/worker/wrangler.backend.jsonc`. `apps/api/wrangler.jsonc` is now only for local development. The old one-account production files (`deploy.config.json`, `scripts/prod-setup.ts`) are no longer used.

## How it deploys

Every push to `main` deploys the backend: GitHub Actions (workflow **Deploy**) runs `node scripts/deployment/deploy.mjs`, which runs `backend-setup.ts deploy` below. It needs the repository secret `CLOUDFLARE_API_TOKEN` set to this account's token. Cloudflare Pages builds the frontend from the same push. To deploy by hand from a computer with `.backend.vars`: `pnpm deploy:live`.

## The proxy secret

With `PROXY_SECRET` set, the API answers 403 to any request without the matching `x-bb-proxy` header. Only the frontend's Pages Functions send it, so the `workers.dev` address cannot be used directly. The proxy also sends the visitor's IP in `x-bb-client-ip`; the API trusts it only with a valid secret. The cron Worker reaches `/api/internal/*` through its service binding and is checked by `CRON_SECRET` instead.

A request with a valid secret is readdressed to `APP_URL` (`https://ops.big-matrix.com`) before the API handles it, so every link it builds (signed file URLs, avatars, downloads) points at the address the visitor uses.

The same `PROXY_SECRET` value must be set on the frontend's proxy (Pages Functions, see `frontend-pages-setup.md`).

## Secrets

All secrets live in `apps/api/.backend.vars` (gitignored, never committed or printed): the Cloudflare API token used to deploy, the Mailtrap token, and the Worker secrets (auth secret, password pepper, TOTP key, cron secret, proxy secret, VAPID keys). Losing the file means new secrets: everyone signs in again and 2FA must be set up again. Keep a copy in the team password manager.

The VAPID public key in that file is public. The frontend build needs it as `NEXT_PUBLIC_VAPID_PUBLIC_KEY`.

## Commands

Run from `apps/api`:

| Command | Does |
|---|---|
| `npx tsx scripts/backend-setup.ts deploy` | Applies D1 migrations, deploys the API and cron Workers |
| `npx tsx scripts/backend-setup.ts secrets` | Uploads the Worker secrets from `.backend.vars` |
| `npx tsx scripts/backend-setup.ts invite <email>` | A new Superadmin invite link; earlier links stop working |
| `npx tsx scripts/backend-setup.ts wrangler <args>` | Any wrangler command against this account |

`bootstrap <email>` was run once on the empty database (7 Dec 2026). It added the two entities, the roles, the leave types and one invited Superadmin named "superadmin" (`contact@big-matrix.com`, role CEO). Document types and categories come from the migrations. Do not run it again.

## The first sign-in

The invite email links to `https://ops.big-matrix.com/invite/?token=...`, so it works only once the frontend is live. It expires 30 days after it was sent; run `invite` for a fresh one. The link is also saved in `apps/api/.backend-invite.txt`.

## Not set up

- Voice rooms (`VOICE_ENABLED` is `false`): needs a Cloudflare Realtime app on this account (`voice.md`).
- The account also runs other Workers (crm, ielts, radiotherapysquare). They share the free plan's 100,000 requests a day and 5 cron triggers; Big Brain uses 3 of them.

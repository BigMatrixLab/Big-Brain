# Deployment

Everything runs on one Cloudflare account on the free plan. Two Workers are deployed: `big-brain` (`apps/api`: the API, the chat and Dispatcher Durable Objects, and the web app as static assets) and `big-brain-cron` (`apps/worker`: the Cron Triggers). Nothing here has been run against a real account yet.

## One-time setup

Run the `wrangler` commands from `apps/api` unless noted. Needs Node 22 and pnpm 10.

1. **Cloudflare account** (free). Decide the domain (see open questions below). Without a custom domain the app runs on a free `*.workers.dev` address.
2. **Log in:** `wrangler login`.
3. **D1:** `wrangler d1 create big-brain`. Copy the `database_id` it prints into `d1_databases` in `apps/api/wrangler.jsonc` (it holds a placeholder). For staging, create `big-brain-staging` the same way and use a separate config or environment.
4. **R2:** `wrangler r2 bucket create big-brain-files`. The bucket stays private. No R2 API keys are needed: the Worker signs its own file URLs ([decision 0012](../17-decisions/0012-files-through-signed-worker-urls.md)).
5. **Migrations:** `wrangler d1 migrations apply DB --remote`. The migrations are in `database/migrations` (the `migrations_dir` in `wrangler.jsonc`).
6. **Brevo:** create the account, verify the sending domain (SPF and DKIM records) and create an API key.
7. **Web Push:** generate a VAPID key pair once and keep it. The public key is needed again at web build time (step 10).
8. **Secrets**, one `wrangler secret put <NAME>` each, in `apps/api`:
   - `AUTH_SECRET`, `PASSWORD_PEPPER`, `TOTP_ENCRYPTION_KEY`: long random strings (for example `openssl rand -base64 32`). Keep a copy somewhere safe: losing `PASSWORD_PEPPER` locks everyone out, and losing `TOTP_ENCRYPTION_KEY` breaks every authenticator.
   - `CRON_SECRET`: a long random string. Put the **same value** in `apps/worker` too: `cd ../worker && wrangler secret put CRON_SECRET`.
   - `BREVO_API_KEY`.
   - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (for example `mailto:admin@your-domain`).
9. **Vars** in `apps/api/wrangler.jsonc`: set `ENVIRONMENT` to `production`, `APP_URL` to the public origin (for example `https://brain.example.com`) and `MAIL_FROM` to the verified sender. Remove `DEV_WEB_ORIGIN`. For a preview with demo people, set `MAIL_ALLOWLIST` (comma-separated addresses or `@domain` entries) so only those recipients get email; others are marked `skipped` in the outbox. `scripts/prod-setup.ts deploy` passes `APP_URL`, `MAIL_FROM` and `MAIL_ALLOWLIST` from `.prod.vars`.
10. **Build the web app** from the repo root, with the API on the same origin:
    `NEXT_PUBLIC_API_URL=/api NEXT_PUBLIC_VAPID_PUBLIC_KEY=<the VAPID public key> pnpm build`
    This writes `apps/web/out`, which `apps/api` serves as static assets.
11. **Deploy the API:** `wrangler deploy` in `apps/api`. Deploy it first: the cron Worker binds to it.
12. **Deploy the cron Worker:** `wrangler deploy` in `apps/worker`. It registers the three crons (see `apps/worker/README.md`).
13. **First account:** the demo seed is for local use only. There is no script yet that creates the real first Superadmin and the real team, roles, entities and document types in production. Build it before launch (see `HANDOFF.md`, "Still open").

**Never set `DEV_FIXED_2FA_CODE` or `SEED_DEMO` in production.** The first makes one known code pass the second step for the seeded accounts; the second fills chat with demo messages. Also never run `pnpm dev`, `pnpm dev:reset` or the setup script against production: they are for the local database only. `/api/dev/mail` answers only when `ENVIRONMENT` is `development` or `test`.

## Every release

1. CI passes on `main`.
2. Staging deploy and a quick check of sign-in, a board, chat and the Log Book.
3. Note the time, apply production migrations (`wrangler d1 migrations apply DB --remote`), build the web app (step 10), deploy `apps/api`, then `apps/worker` if it changed.
4. Add the release to `CHANGELOG.md`.

## What the Deploy workflow does today

`.github/workflows/deploy.yml` is started by hand (`workflow_dispatch`). It installs, runs `pnpm build` and runs `wrangler deploy` in `apps/web`, which publishes the web preview (`big-brain-web-preview`, mock data, no API). It needs the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. It does **not** apply migrations, set secrets or deploy `apps/api` or `apps/worker`, so the steps above are manual for now. A workflow that does them is a future task.

## Open questions

- Which domain or subdomain will Big Brain use, and is that domain already on Cloudflare?
- Which address should emails come from?
- How the first production Superadmin and the real team are created.

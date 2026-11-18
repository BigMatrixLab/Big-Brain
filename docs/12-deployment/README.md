# Deployment

Everything runs on one Cloudflare account on the free plan.

## One-time setup

1. **Cloudflare account** (free). Decide the domain (see open questions below). Without a custom domain the app runs on a free `*.workers.dev` address.
2. **D1:** create the production database (`big-brain`), plus `big-brain-staging`.
3. **R2:** create the private bucket (`big-brain-files`) and an R2 API token for signing URLs.
4. **Brevo:** create the account, verify the sending domain (SPF and DKIM records) and create an API key.
5. **Web Push:** generate a VAPID key pair once.
6. **Secrets:** set each secret listed in `docs/06-engineering` with `wrangler secret put`.
7. **Migrate and seed:** apply migrations, seed roles, entities and document types, and create the first Superadmin account.
8. **Deploy:** build `apps/web`, deploy `apps/api` (which serves the web build as static assets) and `apps/worker` (Cron Triggers).

## Every release

1. CI passes on `main`.
2. Staging deploy and a quick check of sign-in, a board, chat and the Log Book.
3. Note the time, apply production migrations, deploy production.
4. Add the release to `CHANGELOG.md`.

## Open questions

- Which domain or subdomain will Big Brain use, and is that domain already on Cloudflare?
- Which address should emails come from?

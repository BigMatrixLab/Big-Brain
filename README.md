# Big Brain

The company brain for **Big-Matrix Solutions** and **Big-Matrix R&D Lab**: people, projects, chat, weekly Log Book, finance and official documents in one invite-only app.

## Run it on your computer

### 1. Install the tools (once)

- **Node.js 22 or newer**: download from [nodejs.org](https://nodejs.org). Check with `node -v`.
- **pnpm**: run `npm install -g pnpm`. Check with `pnpm -v`.
- **Git**: [git-scm.com](https://git-scm.com).

### 2. Get the code and install packages

```sh
git clone https://github.com/BigMatrixLab/Big-Brain.git
cd Big-Brain
pnpm install
```

### 3. Start the app

```sh
pnpm dev
```

The first run takes a minute: it creates a local database and fills it with demo data. Wait until you see the web app say `Ready`.

### 4. Open it and sign in

1. Open [http://localhost:3000](http://localhost:3000) in your browser.
2. Sign in with a demo account from [CREDENTIALS.md](CREDENTIALS.md). The quickest is `misbah@big-matrix.com`.
3. If it asks for a 6-digit code, type `123456` (works on your computer only).

### Everyday commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Starts the app (API on port 8787, web on port 3000) |
| `Ctrl + C` | Stops it |
| `pnpm dev:reset` | Starts again with fresh demo data (undoes your changes) |
| `pnpm test` | Runs the tests |
| `pnpm check` | Everything CI would run: typecheck, tests and the browser tests (about 4 minutes) |

### Before you push

GitHub Actions is switched off for this repository, so the checks run on your computer instead.

- After `pnpm install`, every `git push` first runs `pnpm check:fast` (typecheck and tests, about 2 minutes). If anything fails, the push stops and the errors show above.
- Before a bigger change, also run `pnpm check` to include the browser tests.
- After `git pull`, new packages from teammates install on their own: when the pull changes `pnpm-lock.yaml`, a hook runs `pnpm install --frozen-lockfile`. If it fails, run `pnpm install` yourself.

### Auto-deploy when you push to main

Every push to `main` goes live, from any computer or a Claude cloud session. Your computer runs the checks (typecheck and unit tests) before the push. Then two things happen on their own: GitHub Actions (workflow **Deploy**, `.github/workflows/deploy.yml`) applies new D1 migrations and deploys the API and cron Workers to the backend Cloudflare account, and Cloudflare Pages builds the web app for `ops.big-matrix.com` on the frontend account. Both take about 3 to 5 minutes. Pushes to other branches never deploy. Watch it under the repository's **Actions** tab.

**One-time setup (owner)**

1. GitHub: the repository's **Settings > Secrets and variables > Actions**, secret `CLOUDFLARE_API_TOKEN` = the backend account's token (the same one as in `apps/api/.backend.vars`).
2. Cloudflare Pages on the frontend account: `docs/12-deployment/frontend-pages-setup.md`.

**Deploy the backend from your own computer instead** (when Actions is down): `BB_LOCAL_DEPLOY=1 git push` on `main`, or `pnpm deploy:live`. This needs `apps/api/.backend.vars` (ask the owner).

Backend settings (site address, email sender) are in `apps/api/wrangler.backend.jsonc`; how it all fits is in `docs/12-deployment/backend-account.md`. Secrets stay in Cloudflare.

Emails the app would send (invites, codes, reset links) show at [http://localhost:8787/api/dev/mail](http://localhost:8787/api/dev/mail).

### If something goes wrong

- **Port already in use**: another copy is still running. Close it, or restart your computer, then run `pnpm dev` again.
- **`EBUSY` or "resource busy" on Windows**: stop every running `pnpm dev`, then run `pnpm dev:reset`.
- **Sign-in says the code is wrong**: on your computer the code is `123456`. On the live site it is not (see below).

## Use the live site

A preview with the same demo data runs at **https://big-brain.mkhanmisbah007.workers.dev**.

1. Open https://big-brain.mkhanmisbah007.workers.dev
2. Enter `misbah@big-matrix.com` and the demo password from [CREDENTIALS.md](CREDENTIALS.md).
3. Select **Sign in**. A Member account like this one has no second step, so you land on Home.
4. To try an Admin or Superadmin account, follow "Accounts with a second step on the live site" in [CREDENTIALS.md](CREDENTIALS.md). The code `123456` does not work on the live site.

The demo password is public in this repository, so do not put real data on the preview.

## More

- [CREDENTIALS.md](CREDENTIALS.md): every demo account
- [HANDOFF.md](HANDOFF.md): what is built and what is still open
- [docs/12-deployment](docs/12-deployment/README.md): how to deploy to Cloudflare
- [Feature plan](docs/01-product/feature-plan.md) · [Docs index](docs/README.md) · [Changelog](CHANGELOG.md)





- there should be bit of a space between the title divider and the group header and rename Cards to Tasks
- The lane width should be adequate to fit all the content within the card
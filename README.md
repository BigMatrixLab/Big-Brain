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
- After `git pull`, run `pnpm install` again: new packages from teammates are not linked until you do.

### Auto-deploy when you push to main

A push to `main` also updates the live site: after the checks pass, your computer builds the app and deploys it to Cloudflare, then the push goes ahead (about 2 more minutes).

It deploys only when all of these are true, and otherwise says why and pushes without deploying:

- the push goes to `main` (pushes to other branches never deploy);
- you have no uncommitted changes (so only what is on `main` goes live);
- your `main` is up to date with GitHub (run `git pull` first);
- your computer can reach the Big Brain Cloudflare account.

If the deploy itself fails, the push stops, so `main` and the live site never drift apart.

**One-time setup for each teammate**

1. The account owner adds you in Cloudflare: **Manage account > Members > Invite**, role **Administrator** (or one that can edit Workers and D1). Accept the email invite.
2. In the project folder run `pnpm install` (turns on the push checks), then `cd apps/api` and `npx wrangler login`, and approve in the browser.
3. That's it. Your next push to `main` deploys. To deploy by hand without pushing: `pnpm deploy:live`.

Deploy settings everyone shares (site address, email sender, who may receive email, push key) are in `apps/api/deploy.config.json`. Secrets stay in Cloudflare.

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

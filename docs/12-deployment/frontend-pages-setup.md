# Big Brain frontend on Cloudflare Pages: setup plan

The backend is live on its own Cloudflare account. This plan puts the web app on Cloudflare Pages at **ops.big-matrix.com** (the account that holds the `big-matrix.com` zone) and joins the two. Background: decision 0019.

**How it fits together:** the browser only ever talks to `ops.big-matrix.com`. Pages serves the static app, and two small Pages Functions forward `/api/*` and `/ws/*` (chat WebSockets) to the API, adding a shared secret. The API refuses anything without that secret, so its `workers.dev` address can't be used directly. Same origin means cookies, file links and chat work with no CORS.

## Values you need

| Name | Value | Where it comes from |
|---|---|---|
| `API_ORIGIN` | `https://big-brain-api.bigmatrixsolutions.workers.dev` | Public |
| `NEXT_PUBLIC_API_URL` | `/api` | Public. Never the workers.dev URL: sign-in would break |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | `BEMO17dSwOflImHehvxB7zl2CRTn7bENgaq3W4tz7zYPfdSQAv3g0B0ZMp8XQoDGL2mnvUnlvs1s_hoBPKP8Ggc` | Public (web push) |
| `PROXY_SECRET` | **Ask Misbah** (password manager, never chat or git) | Secret |

## Step 1. Nothing to do in the repo

Everything is already on `main`, including the two proxy functions in the web app folder (`apps/web/functions/api/[[path]].ts` and `apps/web/functions/ws/[[path]].ts`). Pages picks them up by itself and runs them only on `/api/*` and `/ws/*`, so static pages stay free and don't use the Functions quota. Your part is Steps 2 to 4, all in the Cloudflare dashboard.

## Step 2. Create the Pages project

Cloudflare dashboard (big-matrix.com account) > Workers & Pages > Create > Pages > Connect to Git > `BigMatrixLab/Big-Brain`.

| Setting | Value |
|---|---|
| Production branch | `main` |
| Framework preset | None |
| Root directory | `apps/web` |
| Build command | `pnpm build` |
| Build output directory | `out` |

Settings > Variables and Secrets, **Production**:

- `NODE_VERSION` = `22`
- `PNPM_VERSION` = `10.28.0`
- `NEXT_PUBLIC_API_URL` = `/api`
- `NEXT_PUBLIC_VAPID_PUBLIC_KEY` = the value above
- `API_ORIGIN` = the value above
- `PROXY_SECRET` = from Misbah, type **Secret**

Leave `PROXY_SECRET` out of **Preview**. Preview builds on `*.pages.dev` can't sign in anyway (the API only accepts `ops.big-matrix.com`), so they stay plain previews.

Save, then Deployments > **Retry deployment** so the build picks up the variables.

## Step 3. Custom domain

Pages project > Custom domains > Set up a custom domain > `ops.big-matrix.com`. The zone is on this account, so Cloudflare adds the DNS record itself. Wait until it shows **Active** with SSL (usually a few minutes).

## Step 4. Check it works

| Open | Expect | If not |
|---|---|---|
| `https://ops.big-matrix.com/sign-in/` | The sign-in page | Build or domain problem: check the Pages build log |
| `https://ops.big-matrix.com/api/v1/me` | JSON `401` "Sign in to continue." | `403` "Open Big-Matrix Ops from its own address" = `PROXY_SECRET` wrong or missing. An HTML 404 = the functions were not deployed (Root directory must be `apps/web`) |
| `https://big-brain-api.bigmatrixsolutions.workers.dev/api/v1/me` | `403` | It must stay 403. Anything else, tell Misbah |

Then, together with Misbah:

1. The Superadmin opens the invite email sent to `contact@big-matrix.com` (from `hr@big-matrix.com`), chooses a password, sets up 2FA and signs in.
2. Upload a file in any module and download it again.
3. Send a chat message with the same channel open in a second browser: it should appear live (WebSocket through `/ws`).
4. Invite a test person from People: the email should arrive within 5 minutes.

## Good to know

- One branch, both sides: every push to `main` deploys the backend (GitHub Actions, workflow **Deploy**) and Pages rebuilds the frontend. Nobody deploys by hand.
- Free plan: every API call counts once on each account (100,000 a day each). Static pages don't count.
- Voice rooms are off on the new backend until a Cloudflare Realtime app is set up there.

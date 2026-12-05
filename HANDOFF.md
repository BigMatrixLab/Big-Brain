# Hand-off: Big Brain

First written 18 Nov 2026 for building the pages; updated 19 Nov 2026 when the backend was built. Read this first.

## Cloud hand-off (5 Dec 2026): read this section first

The owner moved work to a Claude cloud environment. Work on branch **`doc-hub`**. It holds `main` plus Slice A. The older sections below are background.

### State

- `main` (`6ae8a92` and earlier) is **live**. It includes the Standard v4 redesign Phases 0 to 3, the teammate's settings and UI update (`3d2303b`), and the plan docs.
- Branch `doc-hub`, commit "feat(files): view pdfs and images...", holds **Slice A** of `docs/01-product/document-hub-library-plan.md`. It is built but its validation is **not finished**:
  - Done and passing: typecheck, `pnpm test` (api 409, web 272, ui 59, api-client 390, shared 52, document-templates 7), `pnpm build`, and `tests/e2e/specs/file-viewer.spec.ts` (5 of 5, desktop).
  - Partly done: chat attachments. The name opens the viewer through a new optional `onOpenAttachment` prop on `ChatMessage`, and the icon downloads. Run the chat e2e specs to confirm.
  - Not done:
    1. `GET /v1/people/:id/avatar` still serves any stored type. Add `nosniff` and allow only png, jpeg, webp, gif and avif (anything else gives 404), with tests.
    2. PDF pages all render at once. Render them lazily (IntersectionObserver). Also serve pdf.js `standard_fonts/` (and `cmaps/` if small) the way `apps/web/scripts/sync-themes.mjs` copies the worker, and set `standardFontDataUrl`.
    3. Check that `pnpm install --frozen-lockfile` works with the pinned pnpm (`packageManager` in `package.json`). The lockfile was updated with pnpm 9.
    4. Add an `@phone` e2e test (390 wide): the viewer is full screen, buttons are at least 44px, Download and Close work by tap. Add a keyboard test (Tab stays inside, Escape closes, focus returns).
    5. Screenshots of the viewer in Standard light, Standard dark and FUI at 1280 and 390 wide. Text contrast at least 4.5:1.
    6. Run the e2e specs that touch files (receipts, attachments, uploads, fund tracker files, chat).
  - Known pre-existing e2e failures, not caused by this work: a11y `/projects/` (desktop and phone), `fund-sheet`, `fund-tracker`, `home-cards`, logbook keyboard (desktop and phone), projects "Member sees only their projects", and a flaky 2FA test.
- Branch `wip/standard-v4-phase4` holds the Standard v4 Phase 4 app shell: rail, context panel, tablet overlay and voice dock. It is **paused** and not validated. The owner said "feature first, redesign later". When it resumes, the gate failures left to fix are listed in `docs/04-design/v4-port-log.md` and in the plan `docs/01-product/standard-v4-plan.md`. FUI parity runs once, in Phase 17, against snapshots taken from `3d2303b`.

### Next, in order

1. Finish Slice A's validation (the list above), then commit.
2. **Slice B, the library**, then **Slice C, the storage meter and export**, both from `docs/01-product/document-hub-library-plan.md`. Each slice:
   - build;
   - check: typecheck, unit tests, API permission tests (Member, Admin, Superadmin, an outsider), its own e2e spec on the mock build, and screenshots at 1440 and 390 in Standard light, Standard dark and FUI;
   - commit.
3. Then the Superadmin activity email (`feature-plan.md`, Notifications, "Superadmin activity email").
4. Later: the remaining Standard v4 redesign phases (5 to 17), and decision 0019 (two Cloudflare accounts), which waits until the owner says to start.

### Cloud environment rules

- **Every change to `main` deploys** through GitHub Actions (workflow Deploy, `.github/workflows/deploy.yml`): D1 migrations, build, deploy, using the repository secret `CLOUDFLARE_API_TOKEN`. See the README, "Auto-deploy when you push to main".
  - `main` is protected by a GitHub rule: a direct `git push origin main` is rejected ("commit_refs_rules"). Change `main` only through a pull request.
  - Work on `doc-hub`. When the owner says to deploy: open a pull request from `doc-hub` to `main` and merge it. Afterwards, check the Deploy run passed (`gh run list --workflow Deploy`) and that the live site answers (https://big-brain.mkhanmisbah007.workers.dev/sign-in/ gives 200).
- Setup:
  - `pnpm install`, which also enables the pre-push checks;
  - `pnpm exec playwright install --with-deps chromium`.
  - The e2e tests run on the static mock build (`pnpm build`, then `pnpm e2e:only <spec>`) and need no secrets. API tests run in the local Workers pool (`pnpm test`).
- Git:
  - conventional commits, with no line over 100 characters;
  - **no `Co-Authored-By` or other AI attribution lines** (project rule);
  - never `--no-verify`;
  - push `doc-hub` after each committed slice; change `main` (which deploys) only when the owner asks.
- Models (the cloud has no RAM limit):
  - Opus plans, splits the work, writes exact briefs, reviews every agent's result and runs the final gates.
  - Sonnet agents write the code. Run several in parallel when the work splits cleanly, with no two agents editing the same file.
  - After each batch, Opus checks the result (typecheck, tests, review) before starting the next.
- Replies to the owner: short bullets, the result first, one screenful.

## Previous hand-off (updated 2 Dec 2026)

All five phases of the "Connected Big Brain" plan (`docs/01-product/connected-plan.md`) are built, committed on `main` and pushed. See "Deploying" for what is live.

### How the owner wants you to work

- **Plan first, show it, wait for approval, then build.** For anything bigger than a small fix, write the plan (a file in `docs/01-product/`, and a Claude artifact if asked) and get a yes before coding. The owner was angry when work started without an approved plan.
- **Do not change the design.** Reuse existing components, tokens and patterns exactly. For voice and Chat, follow the approved mockups in `design/components/standard/_redesign/` (`voice.html`, decisions V1 to V8 in `DECISIONS.md`). Check every UI change with Chromium screenshots at desktop (1440x900) and phone (390x844) widths in Standard light, Standard dark and FUI.
- **Models:** Opus plans and reviews; Sonnet agents write the code, one agent at a time, light on CPU. Give each agent an exact brief (files, endpoints, rules) and review its result before the next step.
- **Git:** conventional commits (`type(scope): lowercase subject`, every line under 100 characters), never a co-author line, push only when the owner says so in that message. Replies short, bullets, result first.
- **Repo rules:** `.claude/rules/*.md` (money in integer poisha, Dhaka time, nothing hard-deleted, audit sensitive actions, `db.batch()` for multi-step writes, at most 50 D1 queries per request, server checks every permission, files under 500 lines, no em dashes).

### What was built since 22 Nov 2026

| Area | State | Where |
| --- | --- | --- |
| Fund tracker detail panel, files, deadline reminders | Done, deployed | `apps/*/src/modules/fund-tracker` |
| Voice and video rooms (ported from `misbah/work`, decision 0016) | Done, deployed | `apps/*/src/modules/voice`, `apps/api/src/durable/voice-*` |
| Meet now (instant meeting) | Done, deployed | `apps/web/src/modules/meetings/components/instant-meeting-dialog.tsx` |
| Chat as a voice-and-text app: Voice channels section, call view inside Chat (`/chat/?v=`), dock at the channel column foot, Discord-style separate voice channels (migration 0009) | Done, pushed by the owner as `3d6a88c`; deploy state unknown, see below | `apps/web/src/modules/voice`, `apps/web/src/modules/chat`, `docs/01-product/voice-and-video-plan.md` |
| Leave management (plan `docs/01-product/leave-plan.md`, decision 0017, migration 0010) | Done and tested, not deployed | `apps/*/src/modules/leave`, `packages/*/src/leave*` |
| Connected Big Brain, Phase 1 API (person hub tabs, profile access rule, admin edit profile, role-change notice, offboarding with scheduled deactivation, migration 0011) | Done and tested, not deployed | `apps/api/src/modules/people/{access,profile-routes,offboard-*,jobs}.ts`, `packages/api-client/src/modules/people-hub.ts`, `people-offboarding.ts` |
| Connected Big Brain, Phase 1 web (profile tabs, edit profile, offboarding sheet, `PersonLink` with hover card in every module) | **Done and reviewed** (1 Dec), not deployed. Person-hub e2e 8 of 8; reviewed screenshots show no design drift | `apps/web/src/modules/people/components/profile/*`, `apps/web/src/shared/people/*`, `tests/e2e/specs/person-hub.spec.ts` |

### Phase 1 notes

- Names open the profile (with a hover card) in chat, projects (team, cards, comments, activity), meetings (organiser, invitees, action items), finance, leave, fund tracker, Log Book (team grid, history) and notifications. `Matrix` (`packages/ui/src/data/matrix.tsx`) and `NotificationFeed` gained optional `renderName` / `renderActor` props; their default look is unchanged.
- Left as plain text on purpose, because the name sits inside a row that is itself a link or button (a nested link is invalid): chat search results, the notification bell panel, meeting rows, the project card lead line, modal and toast sentences. Not swept (not in the plan list): dashboard names, Document Hub "Issued to".
- The Overview tab shows Message, Call and Edit profile in the Profile panel header (a row under the name on phones).
- Gaps: e2e covers the profile, offboarding and one project-team link; the wider name sweep has no e2e test.

### Phase 2 (the project as a hub): done 2 Dec 2026

- API: `GET /api/v1/projects/:id/money` (Superadmin only, audited as `finance.record_viewed`), `/availability?from&to` (max 62 days, leave redacted like the leave calendar), `/logbook-mentions?weeks=` (1 to 12, submitted lines only). `Project` gains `voiceChannelId` and `origin` (origin is set for Superadmins only, as the Fund tracker is Superadmin only). Code: `apps/api/src/modules/projects/hub*.ts`, `finance/project.ts`, `packages/api-client/src/modules/projects-hub.ts`, `packages/types/src/projects-hub.ts`.
- Web: project Money tab (Superadmin only) and Log Book tab, "Team this week" with Join voice on Overview, "Started from funding call" in the header, Finance fund page and Fund tracker panel link back to the project. Code: `apps/web/src/modules/projects/components/hub/*`, `lib/hub.ts`.
- Tests: API 23 new, api-client 13 new, web 5 new, e2e `tests/e2e/specs/project-hub.spec.ts` 12 of 12. Screenshots reviewed in Standard light, dark and FUI and on a phone: no design drift.

### Phase 3 (actions across modules): done 2 Dec 2026

- Leave warnings: `GET /api/v1/leave/availability` (any signed-in user, names and days only). The card sheet and meeting form show "X is on leave on Thu 3 Dec 2026." Card assignee picker hides deactivated people. Code: `apps/web/src/shared/leave/`, `apps/api/src/modules/leave/availability.ts`.
- Home approvals inbox: `approvals.items` on `GET /me/home` lists expense and leave requests (Superadmins) and funding calls closing within 7 days (Superadmins and the owner), with inline Approve and Decline. Code: `apps/api/src/modules/dashboards/approvals.ts`, `apps/web/src/modules/home/components/approval*.tsx`.
- Chat to card: "Create card" on project channel messages; the card stores its source (migration 0012) and shows "From a message in #channel". Chat to meeting: "Schedule a meeting" in the channel menu. Card to chat: "Discuss" posts the card to the project channel; "Mentioned in chat" lists messages naming the card. Code: `apps/api/src/modules/chat/cross-module.ts`, `apps/web/src/modules/projects/components/card-chat-panel.tsx`, `create-card-dialog.tsx`.
- Meeting action items to cards: one at a time or the first 8 at once (press again for the rest; kept small for the 50-query limit). Code: `apps/api/src/modules/meetings/cards.ts`, `projects/card-create.ts`.
- Not done: "Create card" on thread replies.

### Phase 4 (find and follow): done 2 Dec 2026

- Search: `GET /api/v1/search?q=` (about 13 queries) for people, projects, cards, meetings, channels, documents, funds and funding calls, each with its module's visibility; shown in the command menu (Ctrl+K). D1 rejects LIKE patterns over 50 bytes, so matching uses `instr` (`apps/api/src/common/like.ts`).
- Timelines: `GET /people/:id/timeline` and `/projects/:id/timeline` merge card, finance, fund tracker, leave, document and audit history with per-source visibility and cursor paging; an Activity tab on both pages (`apps/web/src/shared/timeline/`). Meetings have no history table, so they are not in it.
- Dashboard drill-down: every number links to its filtered list; mapping table in `apps/web/src/modules/dashboards/README.md`. `GET /me/meetings?show=all` added for Admins.

### Phase 5 (polish): done 2 Dec 2026

- `POST /leave/requests/:id/restore`: Undo on withdraw keeps the same request (10 minutes, requester only).
- `fund_call_assigned` notification on funding call owner change and offboarding handover (one notice per new owner).
- Split under 500 lines: api-client `meetings`, `people`, `projects`, `finance`, `dashboard`, and `dashboard-page.tsx`. Still over: api-client `chat.ts` (1,262), `logbook.ts` (809), `documents.ts` (701), `issue-document-page.tsx` (777), `packages/ui` `chat-message.tsx` (617).

### Your next job

Ask the owner. Nothing from the plan is left. No screenshots of Phase 3 to 5 screens were reviewed in the three themes yet; do that first if the owner reports a visual problem.

### Owner decisions already made (do not ask again)

- Profiles open to Superadmins, Admins, the person and the Leads of the person's projects only; others see names as plain text.
- Offboarding: every item can be skipped.
- Hover cards on person names only; projects are plain links.
- A project's Money tab is Superadmin only.
- Voice: only voice and Chat take the v4 look (tokens in `packages/design-system/themes/standard/v4/voice-tokens.css` and `v4/voice.css`); no server column in Chat; voice channels are separate, Admin-made, one per project seeded.

### Deploying (only when the owner asks)

- `pnpm deploy:live` (scripts/deployment/deploy.mjs) applies D1 migrations, builds the web app and deploys the API Worker; add `-- --worker` to also deploy the cron Worker. A push to `main` deploys automatically through `.githooks/pre-push` unless `BB_SKIP_DEPLOY=1` is set.
- Live is `https://big-brain.mkhanmisbah007.workers.dev`. The last deploy by this agent was `b57e690` (Meet now) on 25 Nov. The owner pushed `3d6a88c` on 26 Nov; if the hook ran, migration 0009 is live. Check with `npx wrangler d1 execute big-brain --remote --command "SELECT name FROM d1_migrations"` from `apps/api`. Not live yet: 0010 leave, 0011 offboarding (and maybe 0009).
- The live D1 once had migrations from `misbah/work` (0002 finance v2, 0003 payroll, 0004 calendar, 0005 voice rooms). Migration 0008 uses `IF NOT EXISTS` for that reason. Back up before deploying: `npx wrangler d1 export big-brain --remote --output .wrangler/backups/<name>.sql`.
- Cron triggers do not run on live (the Cloudflare account is at the free limit of 5). New jobs are added to the existing `*/5` list in `apps/worker/src/index.ts`; never add a new trigger.

### Known problems and traps

- **Tests with hard-coded dates expire.** On 1 Dec 2026 `packages/api-client/src/modules/finance.test.ts` failed because it used "2026-12-01" as a future date; it now uses 2099. Leave and projects API tests pin the clock to 18 Nov 2026, so they are safe. New tests should use 2099 or a pinned clock.
- **E2E failures that already existed before this work** (8): accessibility `/projects/` (desktop and phone), accessibility `/finance/fund/?id=fund_sol_operating` (phone), `fund-sheet` (expects a "Paid" word the register no longer shows), `home-cards`, `logbook` keyboard (desktop and phone), `projects` "a Member sees only their projects". The 2FA specs (`sign-in-2fa`, `two-factor-setup`) are flaky and pass on a re-run.
- **API tests flaky under load:** the pre-push hook runs every package's tests at once; API `testTimeout` is now 20 s (`apps/api/vitest.config.ts`), which stopped the timeouts. If one still fails, run it alone, then push again.
- **Leave:** the 24 holidays for 2026 and 2027 are sample data; the owner must check them. The mock's "today" is Wed 18 Nov 2026.
- **Person hub API deviations:** Admins and Leads get "on leave until" on Overview, not the Leave tab; offboarding decisions on the person's own requests send them no notice; per-call caps (100 cards, 10 meetings, 30 requests, 20 fund calls).
- **Mock drift:** the Dashboard mock keeps its own Log Book and meeting counts, so in the mock those two numbers differ from the lists they open (the real API agrees).
- **Voice:** a real two-person call through Cloudflare Realtime was never tested; tests use fake media. The Realtime secrets are set on live.
- **Tooling on this Windows machine:** the Bash tool mangles backslashes in heredocs and `sed`; write scripts with the Write tool. The `playwright` MCP often fails; use the `@playwright/test` package from the repo. There is no ESLint config.

## Where things stand

| Area | State |
| --- | --- |
| Product | Done. [Feature plan](docs/01-product/feature-plan.md) covers every module and rule. |
| Tech stack and architecture | Done. Decisions 0001 to 0013, docs in `docs/05-architecture`, `07-api`, `08-database`, `09-security`. |
| Design system | Done. Two themes, 56 components each, tokens, Tailwind bridge, icon vocabulary. Decisions 0008, 0009 and 0010. |
| Frontend code | **Done (Steps 0 to 3).** All 29 pages, the app shell and every component are written in Next.js and React, in Standard light, Standard dark and FUI, at desktop and phone widths. Runs on the real API (`pnpm dev`) or on mock data (`pnpm dev:mock`). Decision 0010. |
| API client | **Done.** `packages/api-client` has both an in-memory mock (with the real permission rules) and an HTTP implementation for every module. The app switches to HTTP when `NEXT_PUBLIC_API_URL` is set. Its mock fixtures also seed the local database. |
| Tests | **Done.** Unit tests (Vitest): API 176 (`cd apps/api && npx vitest run`, Workers runtime via `@cloudflare/vitest-plugin`), api-client 278, web 160, ui 58. Plus 115 end-to-end tests (`pnpm e2e`, Playwright, on mock data) covering the critical flows in `.claude/rules/testing.md`. |
| Backend: API (`apps/api`) | **Done.** Hono Worker with every module, chat Durable Objects, the email and push Dispatcher, file upload and download through R2, and seeded demo data. Contract: `docs/07-api/README.md`, `docs/08-database/`. Decisions 0011 and 0012. |
| Backend: cron worker (`apps/worker`) | **Done.** Three Cron Triggers that wake jobs in the API through a service binding (decision 0013). |
| Hosting | **Deployed as a preview with demo data** on a workers.dev address (19 Nov 2026): D1 `big-brain`, R2 `big-brain-files`, Workers `big-brain` and `big-brain-cron`. Production secrets are in `apps/api/.prod.vars` (gitignored, never commit); redeploy with `tsx scripts/prod-setup.ts deploy` from `apps/api` after building the web app with `NEXT_PUBLIC_API_URL=/api`. Cron schedules are **not active**: the Cloudflare account already uses the free limit of 5 cron triggers. Email is off until `BREVO_API_KEY` is set. |

### What exists in code

| Path | What it is |
| --- | --- |
| `apps/web` | Next.js static export: routes in `src/app`, pages per module in `src/modules`, the app shell in `src/shell`, theme bootstrap, PWA service worker |
| `apps/api` | Cloudflare Worker (Hono): JSON API, WebSockets, chat Durable Objects, Dispatcher, demo seed. See `apps/api/README.md` |
| `apps/worker` | Cron Worker: three triggers that call jobs in the API. See `apps/worker/README.md` |
| `packages/db` | Drizzle schema for D1, one file per module in `src/schema` |
| `packages/validation` | Zod schemas shared by the API and the web app |
| `database/migrations` | SQL migrations (`0000_init.sql`), generated by drizzle-kit |
| `scripts/development` | `dev.mjs`, the script behind `pnpm dev` |
| `packages/ui` | Every shared React component (rendered with the theme's `bb-` CSS) |
| `packages/api-client` | One file per module in `src/modules`, each with mock and HTTP versions |
| `packages/types` | Shared TypeScript types per module |
| `packages/shared` | Money in poisha with lakh grouping, Dhaka dates, Log Book weeks |
| `packages/document-templates` | A4 letterhead documents with QR codes, printed to PDF in the browser |
| `tests/e2e` | Playwright end-to-end suite |
| `packages/config`, `packages/utils` | Still placeholders |

## Trying the app

Needs Node 22 and pnpm 10.

- `pnpm install`, then `pnpm dev` from the repo root. It runs `scripts/development/dev.mjs`, which starts the API and the web app together.
- First run creates `apps/api/.dev.vars` (random secrets) and a local D1 database seeded from the mock fixtures. After that it only starts the servers.
- API: http://localhost:8787. Web: http://localhost:3000. Ctrl+C stops both.
- `pnpm dev:reset` wipes and rebuilds the local data.
- `pnpm dev:mock` runs only the web app on in-memory mock data, as before. Its Mock data panel (Help menu) switches theme, scenario, delay and who is signed in.

Demo sign-in:

- Email: any active person in the mock fixtures (for example `misbah@big-matrix.com`). Password: `DEMO_PASSWORD` in `apps/api/src/seed/accounts.ts`.
- Second step (Admins, Superadmins, Tahmina Akter): the code in `DEV_FIXED_2FA_CODE` in `.dev.vars` (development only). Recovery code `ABCD-EFGH` also works.
- No Brevo key locally: emails (invite links, reset links, sign-in codes) wait in the outbox. Read them at http://localhost:8787/api/dev/mail (development only).
- Seeded links (also work on the real local API): `/invite/?token=demo-invite` (Member), `/invite/?token=admin-invite` (Admin, 2FA required), `/reset-password/?token=demo-reset`, `/verify/?ref=BMS/HR/2026/0101`. New invites and resets arrive on the mail page.
- `/dev/components` shows every component in every state.

## Read in this order

1. `.claude/CLAUDE.md` and `.claude/rules/` (loaded automatically; `design.md` and `frontend.md` matter most here)
2. `docs/01-product/feature-plan.md`: what each module does and who may see what
3. `docs/04-design/README.md`: themes, UX principles, fixed rules
4. `packages/design-system/README.md`: tokens, theme switching, Tailwind bridge
5. `design/foundations/standard/README.md`: the Standard brand book
6. For each component you build: `design/components/standard/<Component>/README.md` plus its `preview.html`

Open `design/components/index.html` in a browser to see every component in Standard light, Standard dark and FUI. If the browser blocks local iframes, run `npx serve .` from the repo root and open `/design/components/`.

## The design system in one page

- **Two themes, one codebase.** Standard (default; light, dark, or follows the device; amber accent) and FUI (optional; dark only; signal green, chamfers). Same class names, same token names. Set `data-theme` and `data-mode` on `<html>` before first paint and load one theme's CSS. Details in decision 0008.
- **Tokens** live in `packages/design-system/themes/<theme>/tokens.json`; `tokens.css` is generated (`pnpm tokens`).
- **Tailwind v4 bridge** `packages/design-system/tailwind.css` gives token utilities: `bg-surface`, `text-text-muted`, `text-accent-text`, `bg-accent text-on-accent`, `border-separator`, `rounded-card`, `shadow-card`, `type-page-title`, `type-ui`, `type-meta`, `type-figure`, plus `fui:` and `standard:` variants. Tested with Tailwind 4.3.3.
- **Reference CSS** `themes/<theme>/components.css` implements every `bb-` component. Use it as the visual spec when writing React components (and you may import it while prototyping), but the React components in `packages/ui` are the long-term home.
- **Icons**: `lucide-react` pinned to **1.66.0**, only the meanings in `packages/design-system/icons/icons.json`. Icons sit next to words.
- **Standard previews are the source for markup and behaviour.** FUI previews predate the UX pass (older icons, fewer states): take FUI's look from its CSS, but Standard's structure and states.

## Build order

### Step 0. Scaffold

- `apps/web`: Next.js App Router with `output: "export"`, TypeScript strict, Tailwind v4, no Server Actions or server data fetching (decision 0004).
- Pin every dependency to an exact version. Use `pnpm`.
- Load fonts from `@fontsource` packages (Inter, JetBrains Mono, Noto Sans Bengali) and, for FUI, Saira and Rubik from `@big-brain/hud-kit/fonts.css`, instead of the Google Fonts import in `fonts.css`, so the app works offline as a PWA.
- Theme bootstrap: an inline script in `<head>` reads the saved `theme` and `mode` from `localStorage` and sets the attributes before paint; a `ThemeProvider` swaps the theme stylesheet when the person changes it.
- `packages/api-client` with a mock mode (in-memory fixtures, about 300ms delay, a switch to simulate errors and empty results) so every page can show loading, empty and error states.

### Step 1. Components in `packages/ui`

Build in this order, each as a typed React component with every state from its README:

1. Button, IconButton, Link, Kbd, Tooltip
2. TextField, TextArea, Select, SearchField, MoneyField, DateField, Checkbox, Radio (with choice cards), Switch (with setting rows), Slider, CodeInput, FileDrop
3. Panel, Modal (dialog and alert dialog), Toast (with Undo), Alert and Banner, Menu, Tabs, SegmentedControl, Breadcrumbs, Pagination, Stepper
4. Avatar, RoleBadge, StatusTag, Chip, EmptyState, Loader (skeleton, spinner, progress)
5. Table (sort, select, row actions, bulk bar), StatCard, SegmentBar, Gauge, LineChart, BarChart, Matrix, TimeRail
6. Module pieces: KanbanCard, KanbanLane, ChatMessage, Composer, WeekRail, LogEntry, FundSummary, ExpenseRequest, DocumentList, NotificationFeed

Add a `/dev/components` page in `apps/web` that renders each component in all states with a theme and mode switch. Check it against the previews in all three looks.

### Step 2. App shell

Sidebar (232px, collapses to a 64px rail; tab bar on phones), toolbar (page title, Dhaka time, entity filter, search, notifications, help, profile), command menu (Ctrl+K), notification panel, toast region, and the two sign-in modals (2FA reminder, missing Log Book weeks).

### Step 3. Pages

Static export cannot pre-build a page per ID, so record pages read the ID from the query string (for example `/projects/board?id=...`). Build in this order; each page lists who may open it.

| # | Page | Route | Who | Key pieces |
| --- | --- | --- | --- | --- |
| 1 | Sign in | `/sign-in` | Everyone | SignIn, CodeInput |
| 2 | Second step (2FA) | `/sign-in/verify` | Everyone | CodeInput, email and recovery-code fallbacks |
| 3 | Forgot password, set new password | `/forgot-password`, `/reset-password` | Everyone | TextField, Alert |
| 4 | Accept invite and finish setup | `/invite?token=` | Invited person | Stepper: password, profile, optional 2FA |
| 5 | Set up 2FA | `/settings/security/2fa` | Everyone; forced for Admin and Superadmin | QR code, CodeInput, recovery codes (download and copy) |
| 6 | Home | `/` | Everyone | Greeting, my cards due, this week's log, upcoming meetings, notifications |
| 7 | Entity dashboard | `/dashboard` | Admin, Superadmin (finance parts Superadmin only) | Entity filter, StatCards, overdue cards, Log Book status, meetings, team, approvals, recent documents |
| 8 | Projects list | `/projects` | Members see their projects; Admins see all | Table or grid, filters, New project (Admin) |
| 9 | Project | `/projects/view?id=` | Project members, Admins | Tabs: Board, Chat, Files, Meetings, Activity, Settings (Leads and Overseer) |
| 10 | Board | `/projects/board?id=` | Project members | KanbanLane, KanbanCard, filters, keyboard moves |
| 11 | Card detail | sheet over the board | Project members | Description, assignees, dates, labels, checklist, attachments, comments, history |
| 12 | Chat | `/chat?c=` | Everyone (per channel access) | Channel list, ChatMessage, Composer, thread pane, Clear clutter, search |
| 13 | Meetings | `/meetings` and `/meetings/view?id=` | Invitees; organisers create | Upcoming list, create sheet, notes |
| 14 | My Log Book | `/logbook` | Everyone except the CEO | WeekRail, LogEntry, past weeks with Late tags, edit history |
| 15 | Log Book grid | `/logbook/team` | Admin, Superadmin | Matrix, filters, open a person's log |
| 16 | Finance overview | `/finance` | Superadmin | FundSummary, LineChart, BarChart, close month |
| 17 | Fund sheet | `/finance/fund?id=` | Superadmin | Budget heads, income and expense table, export |
| 18 | Expense requests | `/finance/requests` | Everyone (own); Superadmin approves | Table, ExpenseRequest, request form with FileDrop and MoneyField |
| 19 | My salary | `/finance/salary` | Everyone (own) | Table of months and payment status |
| 20 | My documents | `/documents` | Everyone (own) | DocumentList, uploads |
| 21 | Document Hub | `/documents/hub` | Admin, Superadmin | All documents, filters |
| 22 | Issue a document | `/documents/issue` | Admin, Superadmin | Stepper: type, entity, person, fields, preview (browser PDF), issue |
| 23 | Verify a document | `/verify?ref=` | Public (QR code target) | Minimal page: genuine or not, issue date, entity |
| 24 | Notifications | `/notifications` | Everyone | NotificationFeed, filters |
| 25 | Profile and settings | `/settings` | Everyone | Profile, Appearance (theme, mode, sounds), Notifications, Sessions, Security |
| 26 | People | `/people`, `/people/view?id=` | Superadmin (list visible to Admins) | Invite, role and level, reset password, reset 2FA, deactivate, sessions |
| 27 | Roles | `/people/roles` | Superadmin | Role list, colour picker with contrast check, default level |
| 28 | Audit log | `/audit` | Superadmin | Table, filters, export |
| 29 | System pages | `/404`, `/no-access`, `/offline`, install guide for iPhone push | Everyone | EmptyState |

### Definition of done for each page

- Matches the component READMEs and the UX principles in `docs/04-design/README.md`.
- Loading, empty, error and permission-hidden states all built and reachable through the mock switch.
- Checked in Standard light, Standard dark and FUI, at 1280px and 390px wide.
- Keyboard only works end to end; focus is visible; every icon-only control has a name.
- No hard-coded colours, no em dashes, money and dates formatted as the rules say.
- A line in `CHANGELOG.md` under Unreleased.

## Mock data

Use invented people, never real staff details. The previews use these, which you can keep:

| Name | Role | Level |
| --- | --- | --- |
| Dr Monir Uddin | CEO | Superadmin |
| Ayesha Rahman | Researcher | Member |
| Nadia Karim | Research Assistant | Member |
| Farhan Mahmud | Software Developer | Admin |
| Misbah Khan | Software Developer | Member |
| Tanvir Hasan | COO | Superadmin (default mock viewer) |
| Rafiul Islam | Project Manager | Admin |
| Sadia Chowdhury | Office Manager | Admin (2FA off: shows the blocking 2FA prompt) |
| Tahmina Akter | Researcher | Member |
| Imran Hossain | Software Developer | Member |
| Abdul Karim | Designer | Member |
| Ruma Begum | Research Assistant | Invited |
| Jamal Uddin | Software Developer | Deactivated |

Projects (`projectSeeds` in `packages/api-client/src/mock/fixtures.ts`): Scriptor, Ledger Mobile, Monsoon Sensors, Bangla NLP Corpus, Website Refresh (archived).

Entities: Big-Matrix Solutions ("Company") and Big-Matrix R&D Lab ("Lab"). Sample project: Scriptor. Emails: `name@big-matrix.com`.

## Still open

Needs a person (accounts and decisions):

- Production domain, and the Brevo "from" address and API key (`MAIL_FROM`, `BREVO_API_KEY`).
- The real team list, to replace the demo people in the seed.
- The live preview runs with the demo people and the public demo password. Before real use: wipe the remote D1, create the real team, remove the `SEED_DEMO` secret, and set a production domain.
- Cron triggers: free 3 of the account's 5 cron slots (they are used by other Workers) or move to Workers Paid, then redeploy `apps/worker`. Until then the Friday Log Book email, meeting reminders and card due notices do not run.
- Brevo: `wrangler secret put BREVO_API_KEY` in `apps/api` (and set `MAIL_FROM` to a verified sender).
- Off-site backup (decision 0007 says none for now). Decide when to add one.
- GitHub Actions: the first CI run failed before any step ran and left no log, which usually means Actions minutes or a spending limit for private repositories, or Actions turned off for the organisation. Check the repository's Actions settings and billing.
- Logo and app icons: `apps/web/public/icons` holds temporary "BB" monogram icons.
- Letterheads for Company and Lab: `packages/document-templates/src/{solutions,lab}/letterhead.ts` are plain placeholders ("Registered address to be confirmed").
- Confirm assumptions made while building: document signatories (Company: COO, Lab: CEO); one Overseer per project picked from members; Clear clutter saved per conversation (the plan describes one personal switch); a Log Book entry edited after an on-time submission stays Submitted with the edit marked "After the deadline"; an expense request names a suggested budget head and the Superadmin picks the fund and head when paying; chat message ids start with their conversation id so flat `/v1/messages/:id` routes reach the right Durable Object; global chat search covers the 40 most recently active conversations to stay under the 50-subrequest limit.

Engineering follow-ups:

- FUI previews still need the UX pass that Standard had. The app already uses the newer classes, which were ported to FUI's `components.css`.
- Design-system gaps found while building (components work around them with token utilities): no styles for an indeterminate checkbox, disabled `bb-check`, `bb-switch`, `bb-range`, `bb-code` and `bb-drop`, a selected Kanban card, an over-limit lane, deleted and system chat messages, a "New messages" divider, a Revoked status, a responsive Table mode, a table totals row, vertical tabs, a sheet and a bottom tab bar. Fold them into both themes' `components.css`.
- Role colours: one colour per role cannot pass 4.5:1 on both light and dark surfaces. The app lightens role text on dark surfaces in `apps/web/src/styles/component-overrides.css`; a real fix could store a dark-mode shade per role.
- Not built yet: GIFs, stickers and sounds in chat, voice notes, link previews, card and board templates, payment vouchers and other non-personal documents. API routes marked *Planned* in `docs/07-api/README.md` are also not built.
- Not verified: a real deploy, real Brevo delivery and real Web Push delivery. They need the production accounts above.

## Next stage

1. Do the first deploy (`docs/12-deployment/README.md`) to a staging Worker and run the end-to-end suite against it.
2. Replace the demo seed with the real team and letterheads.
3. Build the routes marked *Planned* in `docs/07-api/README.md` as the web app needs them.

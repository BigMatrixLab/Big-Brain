# Hand-off: designing and building the Big Brain pages

Written 18 Nov 2026 for the next stage of work in Claude Code. Read this first, then follow the build order below.

## Where things stand

| Area | State |
| --- | --- |
| Product | Done. [Feature plan](docs/01-product/feature-plan.md) covers every module and rule. |
| Tech stack and architecture | Done. Decisions 0001 to 0007, docs in `docs/05-architecture`, `07-api`, `08-database`, `09-security`. |
| Design system | Done. Two themes, 56 components each, tokens, Tailwind bridge, icon vocabulary. Decisions 0008, 0009 and 0010. |
| App code | **Steps 0 and 1 done.** Components in `packages/ui` (see `/dev/components`). `apps/web` scaffolded with themes and fonts; `packages/api-client` has mock mode; `packages/types` started. `apps/api`, `apps/worker` and the other packages hold placeholders only. |

The next job is to turn the design system into the real frontend: scaffold `apps/web`, build the shared components in `packages/ui`, then build every page with mock data so the whole app can be clicked through before the API exists.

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
- Load fonts from `@fontsource` packages (Inter, JetBrains Mono, Noto Sans Bengali, and Chakra Petch for FUI) instead of the Google Fonts import in `fonts.css`, so the app works offline as a PWA.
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

Entities: Big-Matrix Solutions ("Solutions") and Big-Matrix R&D Lab ("Lab"). Sample project: Scriptor. Emails: `name@big-matrix.com`.

## Still open

- Production domain, the email "from" address for Brevo, and the real team list for seed data.
- FUI previews still need the UX pass that Standard had (icons, states). Not blocking: build with Standard's structure.
- Letterhead templates for the Document Hub (`packages/document-templates`) are not designed yet; the Big-Matrix Solutions and Lab brand files are the source.
- Fonts: confirm self-hosting through `@fontsource` replaces the Google Fonts import everywhere.

## Prompts to start with

Paste these into Claude Code one at a time, reviewing after each.

1. "Read HANDOFF.md and the rules in .claude/rules. Then do Step 0: scaffold apps/web as described, wire the design-system theme bootstrap and the Tailwind bridge, add the mock mode to packages/api-client, and show me a blank page that switches between Standard light, Standard dark and FUI."
2. "Do Step 1, group 1 and 2 (actions and forms) in packages/ui, following each component's README and preview. Add the /dev/components page and show me every state."
3. "Finish Step 1, groups 3 to 6, then check /dev/components against design/components/index.html in all three looks and list any differences."
4. "Do Step 2: the app shell with sidebar, toolbar, command menu, notification panel and the two sign-in modals."
5. "Build pages 1 to 5 (sign-in and account setup) with mock data and every state, then pages 6 and 7."
6. Continue page by page through the table, one module at a time, using the frontend-engineer agent.

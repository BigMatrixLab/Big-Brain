# Standard v4 look on main: plan

Status: approved by the owner, 3 Dec 2026. Built in phases on branch `feat/standard-v4`.

## What happened

- The owner approved the Standard redesign mockups on 21 Nov 2026: `design/components/standard/_redesign/*.html`, decisions in `DECISIONS.md` (batches 1 to 5 and voice).
- The look was built the same day on the local branch `feat/standard-redesign` (commits `2037d16`, `1ea6633`, `4148021`). Follow-up fixes are on `misbah/work` (`a1b0ebe`: tab edge fade, finance line chart and pace meter, `chat-message.tsx` split, the three long-failing projects tests).
- **None of it reached `main`.** Only the voice part (`v4/voice-tokens.css`, `v4/voice.css`) was ported on 26 Nov. 45 commits (leave, person hub, project hub, connected plan Phases 3 to 5, voice channels) were built on the old v3 look since.
- 3 Dec 2026: the owner checked screenshots of the 21 Nov build (`Projects/Audit/SS/big-brain-v4-*`) and confirmed it is the look to port.

## Goal

Every Standard screen looks like the approved mockups and works well on phones, tablets and desktops. No feature or behaviour changes.

## Hard rules (owner)

- **Do not touch FUI.** No edit under `packages/design-system/themes/fui/`, `packages/hud-kit/`, or any FUI rule. New Standard-only elements get `fui:hidden`; old structure Standard drops gets `standard:hidden`; never remove or rename a class FUI CSS uses; never branch on the theme in TypeScript. The FUI parity spec (`tests/e2e/specs/zz-fui-parity.spec.ts`, baseline from current main) must show zero pixel difference in Phase 17 (one run, not per phase).
- **Mobile and tablet friendly everywhere**, not only desktop (see the check below).
- **One phase at a time, one page at a time.** Each page is run locally and checked before the next one starts. Opus reviews the evidence; nothing moves on with a failure.
- Source of truth, in order: `_redesign/DECISIONS.md` (wins: share of a total is Option B, date field is Option B, week rail and empty state stay v3), the mockups, then the built code on `feat/standard-redesign` plus `a1b0ebe`, reused where it still fits.

## The check after every page (the gate)

Run locally (the mock build the e2e suite serves, and the full dev stack for pages that need the API). For each page and each of its states (tabs, filters, empty, loading, error, open sheet or menu):

| Width | Device it stands for |
| --- | --- |
| 390 x 844 | Phone |
| 768 x 1024 | Tablet portrait |
| 1024 x 768 | Tablet landscape |
| 1440 x 900 | Desktop |

- Standard light and Standard dark at every width.
- **Measured, not eyeballed**, with Playwright Chromium:
  - no horizontal page scroll (`scrollWidth <= clientWidth`);
  - no clipped or overlapping text;
  - every tap target at least 44 x 44 px on phone and tablet widths, and 24 px on desktop;
  - visible focus ring on every interactive element when tabbing;
  - text contrast at least 4.5:1, including text over glass;
  - status tags at 7.5:1 in light and 6.15:1 in dark.
- **Interaction:**
  - taps and clicks, keyboard only (Tab, Enter, Escape, arrows);
  - every tab, filter and state;
  - sheets and menus open and close;
  - the phone tab bar and the tablet layout of the sidebar work;
  - `prefers-reduced-motion` and `prefers-reduced-transparency` (glass turns solid).
- **Screenshots** side by side with the matching mockup, saved to `Projects/Audit/SS` as `big-brain-v4-<page>-<width>-<mode>-<date>.png`.
- **FUI:** not checked per phase (owner, 5 Dec 2026). FUI code is never edited; the full parity spec runs once in Phase 17 against the snapshots taken from main at 3d2303b, and any difference is reverted then.
- **Tests:** the page's e2e spec passes, typecheck passes, and the touched package unit tests pass.
- A short pass or fail table per page goes into `docs/04-design/v4-port-log.md`.

## Phases

| Phase | What | Pages checked at the gate |
| --- | --- | --- |
| 0 | FUI parity baseline on current main, plus Standard "before" shots | All |
| 1 | Design layer only: `v4/{base,shell,nav,charts,cards,forms,overlays}.css`, tokens, fonts (Geist, then Noto Sans Bengali), icon vocabulary, `sync-themes.mjs` order; keep `v4/voice*.css` last. No markup changes | Sign-in, Home (smoke check that nothing breaks) |
| 2 | Shared controls in `packages/ui`: buttons, fields, select, date field (Option B), checkbox, switch, stepper, money field, code input, segmented control, tabs, pagination, menu, tooltip, chips, status tags, avatars | The gallery (`/dev/`) at all widths, then Settings |
| 3 | Overlays and feedback: modal, sheet (glass, 8 px inset; full screen on phone), toast, alert, empty and error states | A modal, a sheet and a toast on three pages |
| 4 | App shell: ink rail, glass context panel, week card, scope switcher, transparent toolbar, breadcrumb chips, phone floating tab bar; **tablet layout** (rail plus panel that collapses to an overlay below 1024 px) | Every top-level page, navigation only |
| 5 | Sign-in, 2FA, invite | Each auth page |
| 6 | Home (week card, my cards, approvals inbox, meetings, notifications) and Dashboard (stat cards, charts, drill-down links) | Home, Dashboard |
| 7 | Projects: list, board (kanban card, lanes), card sheet (create card, chat panel), project hub tabs (Overview, Team this week, Money, Log Book, Activity) | Each page and tab |
| 8 | Chat and voice: channel list, voice channels, message thread, composer, thread pane, call view; voice dock at the panel foot (V6) | Chat, a call, a DM |
| 9 | Meetings: list, meeting page, action items to cards, meeting form, Meet now | Each |
| 10 | Log Book: my week, team grid, history | Each |
| 11 | Finance: overview, fund page (pace meter, line chart), requests, approvals, salary | Each |
| 12 | Fund tracker: board and sheet | Each |
| 13 | Documents: hub, issue flow, issued view | Each |
| 14 | People: list, person hub tabs, edit profile, offboarding sheet | Each |
| 15 | Leave: my leave, calendar, requests, settings | Each |
| 16 | Notifications, Settings, command menu search, Activity timeline | Each |
| 17 | Final: full e2e, full FUI parity, every page at all four widths in one sweep; decision record `0020-standard-ink-world.md` (the branch's 0014, renumbered), component READMEs and previews, `CHANGELOG.md`, `HANDOFF.md`; owner approves the screenshots, then merge to main and deploy | All |

Each phase is committed on `feat/standard-v4` when its gate passes. The owner can look at any phase's screenshots on the way.

## Known merge work

The 21 Nov build conflicts with main in 21 files. They are merged by hand in the phase that owns them, keeping main's later additions (`PersonLink` / `renderName`, `onCreateCard`, approvals, voice channels):

| Phase | Files |
| --- | --- |
| 2 | charts (bar, donut, line); `date-field`, `select`; `menu`, `pagination`, `segmented-control`, `tabs` |
| 4 | `app-shell`, `page-header`, `sheet` |
| 5 | `auth-card` |
| 7 | `kanban-card` |
| 8 | `chat-message` (split as in `a1b0ebe`), `channel-list`, `chat-page` |
| 11 | `expense-request` |

After each merge, the file is diffed against main to make sure no later fix was dropped.

## How it is built

- Opus plans each phase and reviews every gate.
- Sonnet agents build one at a time, light on CPU. One agent per phase, and it stops at each page's gate.
- Screens built after 21 Nov have no mockup. They are restyled only with the v4 components and tokens, and no new looks are invented.

## Risks

- **Drift.** Main moved 45 commits on v3. Each merged file is diffed against main.
- **Glass blur on low-end phones.** `prefers-reduced-transparency` falls back to solid, and blur radius is kept modest on phone widths.
- **E2E text locators.** Tests find elements by their visible text, so duplicating that text breaks them. Grep the specs before changing any visible text.

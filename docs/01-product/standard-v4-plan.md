# Standard v4 look on main: plan

Status: draft for the owner, 3 Dec 2026. Nothing built yet.

## What happened

- The owner approved the Standard redesign mockups on 21 Nov 2026: `design/components/standard/_redesign/*.html`, decisions in `DECISIONS.md` (batches 1 to 5 and voice).
- The look was built the same day on the local branch `feat/standard-redesign` (commits `2037d16`, `1ea6633`, `4148021`: six builders, shell, nav, charts, cards, forms, overlays; FUI parity checked on 26 screens). Follow-up fixes followed on `misbah/work` (`a1b0ebe`: tab edge fade, finance line chart and pace meter, `chat-message.tsx` split, the three long-failing projects tests).
- **None of it reached `main`.** Only the voice part (`v4/voice-tokens.css`, `v4/voice.css`) was ported on 26 Nov. Every other screen on main and on live still has the old Standard v3 look, and 45 commits (leave, person hub, project hub, Phase 3 to 5, voice channels) were built on top of v3 since.

## Goal

Every Standard screen on main looks like the approved mockups. FUI does not change by one pixel. No feature or behaviour changes.

## Source of truth, in order

1. `design/components/standard/_redesign/DECISIONS.md` (wins where it differs from a mockup: share of a total is Option B, date field is Option B, week rail and empty state stay v3).
2. The mockups in the same folder.
3. The built code on `feat/standard-redesign` plus `a1b0ebe`, reused as is wherever it still fits.

## Steps

### 0. Confirm the look (before any code on main)

- Run the `feat/standard-redesign` build locally and send the owner screenshots of 6 screens (Home, project board, chat, finance fund, a form sheet, sign-in) in Standard light and dark, next to the matching mockup. The owner confirms this is the look, or says what differs.

### 1. Baselines on current main

- FUI: screenshots of every screen (the 26 from `zz-fui-parity.spec.ts` on the branch, plus the screens built since: leave, fund tracker, person hub tabs, offboarding, project hub tabs, Home approvals, Activity, search menu, voice channels). These become the FUI parity baseline.
- Standard "before" shots of the same screens at 1440x900 and 390x844, light and dark.

### 2. Design layer

- Bring over from the branch: `themes/standard/v4/{base,shell,nav,charts,cards,forms,overlays}.css`, `tokens.css` and `tokens.json` changes, `fonts.css` (Geist, then Noto Sans Bengali for the taka sign), the icon vocabulary additions in `icons.json`, the `sync-themes.mjs` v4 load order, and `tools/design-system/build-tokens.mjs`.
- Merge with what main already has: `v4/voice-tokens.css` and `v4/voice.css` stay and load last.
- Add `a1b0ebe`'s CSS (tab edge fade, `nav.css`).

### 3. Shared components (`packages/ui`)

- Apply the branch's markup changes. 21 files conflict with main and are merged by hand, keeping main's later additions (`renderName` / `PersonLink`, `onCreateCard`, approvals, voice):
  - charts: bar, donut (Option B), line
  - forms: date field (Option B), select
  - overlays: menu, pagination, segmented control, tabs
  - kanban card, expense request, chat message (split as in `a1b0ebe`)
- Every new element Standard needs is `fui:hidden`; old structure Standard drops is `standard:hidden` (rules in `_redesign/BUILD-BRIEF.md`).

### 4. Shell and chat

- `app-shell.tsx`, `page-header.tsx`, `sheet.tsx`, `auth-card.tsx`:
  - two-layer sidebar (ink rail plus glass context panel)
  - week card
  - transparent toolbar that turns to glass on scroll
  - breadcrumb chips
  - floating phone tab bar
  - glass sheet 8px from the edges
  - sign-in glass card
- Chat (`channel-list.tsx`, `chat-page.tsx`):
  - merge the v4 shell with main's voice channels section
  - put the voice dock at the context panel foot (decision V6)
  - keep the call view at `/chat/?v=`

### 5. Sweep the screens built after 21 Nov

These screens were built on v3 with custom markup. They must use the v4 components and tokens, with no new looks invented:

- Leave (calendar, requests, settings)
- Fund tracker board and sheet
- Person hub tabs and offboarding sheet
- Project hub Money, Log Book and Team this week
- Home approvals rows
- Activity timeline
- Command menu result rows
- Create card dialog and card chat panel
- Meeting action items
- Dashboard drill-down links and filter chips
- Meet now dialog

### 6. Check

- FUI parity: every baseline screen pixel-equal. Any difference fails the step.
- Standard: every screen in light and dark at 1440 and 390, reviewed side by side with its mockup.
- Full unit tests, typecheck, and full e2e. Fix only what this work breaks. The 8 known e2e failures are listed in `HANDOFF.md`, and `a1b0ebe` should fix 3 of them.
- Contrast: status tags at 7.5:1 light and 6.15:1 dark, and text over glass at 4.5:1 or more. `prefers-reduced-transparency` makes glass solid.

### 7. Docs

- Decision record `0018-standard-ink-world.md`: the branch's `0014-standard-ink-world.md` renumbered, because main's 0014 is the fund tracker.
- The component READMEs and previews from the branch.
- `CHANGELOG.md` and `HANDOFF.md`.

## How it is built

- Work goes on a new branch `feat/standard-v4` off `main`. It merges into `main` only after the owner approves the screenshots, then deploys.
- Opus plans and reviews. Sonnet agents build one at a time, light on CPU:
  - A: steps 2 and 3 (design layer and `packages/ui`)
  - B: step 4 (shell and chat)
  - C: step 5 (the sweep)
  - D: step 6 screenshots and the parity run
- Opus reviews every batch of screenshots against the mockups before the next one starts.

## Risks

- **Drift.** Main moved 45 commits on v3, so merging by hand can drop a later fix. Each conflicting file is diffed against main afterwards.
- **FUI parity.** The baseline has to come from current main, not from the branch's old baseline.
- **Glass blur on low-end phones.** The mockups assume it. `prefers-reduced-transparency` falls back to solid.
- **E2E text locators.** Tests that find elements by their visible text break if text is duplicated. The rule in `BUILD-BRIEF.md` applies.

## Rough size

The branch adds about 2,400 lines of CSS and about 1,000 lines of TSX. The sweep in step 5 touches about 30 web files.

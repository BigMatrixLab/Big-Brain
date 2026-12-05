# Standard v4 port log

Pass or fail per page from `pnpm design:gate` (scripts/design/v4-gate.mjs). Detail: `docs/04-design/v4-gate/<label>.json`.

## Phase 1: design layer (CSS, tokens, fonts), 3 Dec 2026: PASS

Checked by an Opus validator over four rounds, Chromium, 390, 768, 1024 and 1440 wide, Standard light and dark.

| Page | Result | Notes |
| --- | --- | --- |
| Sign-in | Pass 8/8 | Muted and amber text darkened over the glow (bridge in `v4/base.css`, until Phase 5). "Operations" wordmark waived (logotype). |
| Home | Pass 8/8 | Week chips fit at 768 (bridge, until Phase 6). Inline notification link waived (WCAG 2.5.8 inline exemption, until Phase 6). |
| Chat | Pass 8/8 | 2px glyph overhang on wrapped messages at 1024 waived (until Phase 8). |
| Project board | Pass 8/8 | |
| Finance fund | Pass 8/8 | Stat figures shrink to fit their card (`clamp(28px, 16cqi, 44px)`). |
| Leave | Pass 8/8 | |
| Person | Pass 8/8 | Role chips wrap in narrow cells. |
| Dashboard | Pass 8/8 vs the old code | Overdue tape back at the card edge; mini bar labels fit; past meetings on a solid surface; table card titles 44px tall on phones. Past meeting times are 2.4:1, as before (fix in Phase 6). |

- FUI: generated FUI CSS byte-identical to the old sources; parity spec 96/96. With zero tolerance, one phone screen (project page) differs by 2px in 3 of 7 runs even unchanged, so the spec keeps its 0.2% allowance until that screen is stable.
- E2E sign-in, home, two-factor: `home-cards` fails, and `two-factor-setup` is flaky. Both do the same on the old code.
- Not checked: WebKit and Firefox (Chromium only, as agreed for Big Brain).

## Phase 2: shared controls, forms, charts and data, 3 Dec 2026: PASS

Checked by an Opus validator over three rounds plus a final gate run, Chromium, four widths, light and dark.

| Area | Result | Notes |
| --- | --- | --- |
| Tabs and segmented control | Pass | Thumb sat in page flow (1.28:1 selected tab on every page); fixed by keeping thumbs absolute. Thumb follows load, click and link tabs; edge fade only when tabs overflow. |
| Menu, select, pagination | Pass | Keyboard and pointer. Pagination drops the word "Showing" in Standard only (no test reads it). |
| Date field (Option B) | Pass | Week strip days and week buttons 44px on phones and tablets; seven days share the strip at phone width. "Tomorrow" saves. |
| Money field, code input, stepper, switch, checkbox | Pass | Stepper done steps 44px wide on phones. |
| File drop | Pass | Laid out by its own width (container queries), so the Settings photo column at 1024 fits. |
| Charts and data | Pass | Share of a total is one 100% bar with a ranked list (Option B). |
| Gate pages | Pass | 10 pages x 4 widths x 2 modes. Gallery and Settings added. |

- Waived: gallery pagination (34px) and "Show all 7 members" (32px), the same on the old code (until Phase 16); gallery step date notes (false contrast reading); Settings "PNG, JPG or WebP" at 768, from a page layout fault on the old code (until Phase 4).
- FUI parity 96/96. E2E 277 of 287; all 10 failures also fail on the old code (8 known, `fund-tracker` where a card covers the "Approved" menu item, and flaky 2FA).
- Gate tool: ignores React ids in keys and screen-reader-only text; per-page `busyOk` and `expectErrors`.

## Phase 3: overlays and feedback, 3 Dec 2026: PASS

Checked by an Opus validator, Chromium, four widths, light and dark. Three gate pages added: a card sheet on the board, the gallery dialog and the gallery Undo toast.

| Area | Result | Notes |
| --- | --- | --- |
| Sheet | Pass | 8px from the edges with a 24px radius and glass at 768 and 1440; full screen with no radius on phones. Header buttons 44px on phones and tablets (the header rules missed the header because the grip comes first; fixed). Title 600 18px as in the mockup. |
| Modal | Pass | Head stacks icon over title. Escape closes, focus returns to "Open dialog". |
| Toast, alert, banner | Pass | Tone set with `data-tone`; actions sit on the text line. |
| Reduced motion and transparency | Pass | No slide; glass turns solid white. |
| Other 10 gate pages | Pass 8/8 each | |

- Waived: "Attachments" on the sheet at 1440 light (2.12:1), a false reading. The heading is below the sheet's bottom edge, hidden by its overflow, so the gate sampled the page behind it.
- FUI parity 96/96. E2E 279 of 287; all 8 failures are on the known list.
- Not checked: a desktop browser narrower than 640px shows the phone sheet 378px wide, not 390 (likely the scrollbar; touch devices measure 390). The toast page's wait matches the gallery's static toasts, so a manual probe confirmed the new toast appears.

## Phase 4: app shell, 5 Dec 2026: PASS

Checked with Playwright Chromium, 390, 768, 1024 and 1440 wide, Standard light and dark, plus hand checks of the tablet overlay, keyboard paths and the phone tab bar. Nine top-level pages were added to the gate (Projects, Meetings, Log Book, Finance, Fund tracker, Documents, People, Audit log, Notifications), navigation only: 22 pages x 4 widths x 2 modes = 176 checks, 176 pass.

| Area | Result | Notes |
| --- | --- | --- |
| Ink rail (768px and up) | Pass | 44px targets on tablets, 24px minimum on desktop. Fixed on short windows (1024 x 768): gap and padding tighten so all 12 module icons and the foot fit without scrolling. |
| Context panel (1024px and up) | Pass | Inline glass column: scope switcher, module name, search, the module's sections, voice dock, week card. |
| Tablet layout (768 to 1023px) | Pass | The panel was stuck at `display: none` when opened (Tailwind `hidden` sits in a later layer than the theme's `.is-open`). It now drops `hidden`, `sticky` and `z-30` while open. Verified by hand: toolbar button or Enter opens it, focus moves to the scope switcher, Tab stays inside, Escape or a scrim click closes it and focus returns to "Show navigation panel". |
| Phone tab bar (under 768px) | Pass | Floating ink pill, 48px tabs, open tab opens into a paper capsule with its name, count badges, "More" opens the sheet and Escape returns focus to it. The old edge bar stays in the DOM for FUI only. |
| Toolbar, crumbs, week card, scope switcher | Pass | Transparent toolbar turns glass when the page scrolls; crumb chips 44px on tablets. |
| Reduced motion | Pass | The overlay and scrim have no animation (`animation-name: none` checked in the browser). |
| Reduced transparency | Pass (CSS) | Chromium cannot be switched to it from Playwright, so this was read from the CSS. Dark mode set the rail and phone pill from a literal at 82% alpha, so they stayed see-through; `base.css` now sets them solid. Light and the other glass already turned solid. |
| Gate pages | Pass 8/8 each | All 22 pages. |

- Baseline: `v4-gate/before.json` was re-taken on the pre-Phase-4 code (`49e0813`, built and run today) because nine pages were added and the Phase 3 gallery and toast readings had drifted from the Phase 0 baseline. Phase 4 must not be worse than that code.
- Waived (all in `scripts/design/v4-pages.json`, none in the shell):
  - Same on the old code: gallery toast actions "Undo", "Dismiss", "Retry now" are 36px with a mouse pointer (the 44px rule is for touch; until Phase 16).
  - False readings: the toast page's "Card archived", its message and "Undo" (a fixed toast sampled from the full-page screenshot; a viewport shot shows it legible; until none).
  - Narrower content column beside the rail and panel, owned by the page's phase: Projects card stat labels at 1024 and 1440 and the unselected "Table" label at 390 light (Phase 7); person hub "Phone" label at 1024 (Phase 14); Finance budget head amounts at 1440 and the table scroll bar at 1024 (Phase 11); Fund tracker notes at 4.2 to 4.5 over glass (Phase 12).
  - The Settings "PNG, JPG or WebP" waiver (until Phase 4) is no longer needed; the profile card stacks below 1280px.
- Dashboard day labels and the two Phase 1 to 3 gallery items stay waived as before.
- E2E (`E2E_PORT=4793`, desktop and phone, FUI parity excluded): 193 passed, 8 failed, 1 skipped. All 8 are on the known list: accessibility `/projects/` (desktop and phone), `fund-sheet`, `fund-tracker`, `home-cards`, Log Book keyboard (desktop and phone), and Projects "a Member sees only their projects".
- Typecheck, `@big-brain/web` tests (59) and `@big-brain/ui` tests pass. FUI files untouched.
- Not checked: FUI (per owner, Phase 17); WebKit and Firefox.
- Gate runs longer than 30 minutes are killed when started as a background task; run the full gate with `timeout` set to 2 hours.

## Phase 5: sign-in, 2FA, invite, 5 Dec 2026: PASS

Checked with Playwright Chromium, 390, 768, 1024 and 1440 wide, Standard light and dark, plus hand checks of the keyboard path (Tab, Enter) through sign-in and the code step. 14 public pages and states were added to the gate, plus the signed-in 2FA setup page: 15 pages x 4 widths x 2 modes = 120 checks, 120 pass.

| Area | Result | Notes |
| --- | --- | --- |
| Sign-in (and wrong-password state) | Pass 8/8 each | D5.7: one centred glass card over the ambient field. The FUI stage (data rain, readout bar, "Operations" hero, ticker) is hidden in Standard with `standard:hidden` plus an explicit rule in `v4/overlays.css` (the stage CSS is unlayered and beats the utility); FUI markup and CSS are untouched. The logo sits on an ink tile (Standard-only element, `fui:hidden`; the old logo is `standard:hidden`). The older stage rules gave the card 80% paper and a 10px blur; the glass tokens now apply, and turn solid under reduced transparency. |
| Verify (app, email, recovery) | Pass 8/8 each | Six code wells share the card width on phones (they overflowed the card padding at 390 and were 43px wide). The way-back link is a plain link in Standard (no decoding glyphs or second chevron; those stay for FUI). Account chip is a quiet pill. Segmented control: the selected option now shows the focus ring (it was cleared by the `is-ready` rule, a Phase 2 gap). |
| Forgot password (form and sent), reset password, new password | Pass 8/8 each | Status tiles take their tone as a tint (ink for the brand tone). |
| Invite (step 1, profile step, expired link) | Pass 8/8 each | Same card on the wide width (560px). |
| Offline, install, not found | Pass 8/8 each | Not found expects the 404 status the static server returns for an unknown path. |
| Two-factor setup (Settings, in the shell) | Pass 8/8 | "Settings" back link and "Set up on a new phone" given 44px below 1440 and 24px at 1440. |

- Targets: inside auth cards, buttons, segmented options, the way-back link, footer links, the "Forgot password?" link (hit area grows without moving the label), the show-password button and the country button are 44px below 1440 and 24px at 1440. The mock data panel button is 44px below 1440 (mock builds only).
- Public frame footer ("Big-Matrix Solutions and Big-Matrix R&D Lab") now shows in Standard under the card, and its text is darkened in light mode (4.2:1 over the glow before). The Phase 1 contrast bridge in `v4/base.css` was removed and replaced by the same values scoped to `.bb-signin` and `.bb-publicfoot`.
- Waivers (all in `scripts/design/v4-pages.json`): the 24px checkbox box on the verify and recovery states (its 44px row is the target); the 1px hidden "Profile photo" file input (its drop zone and button are the targets); seven app shell controls on the 2FA setup page that are 40px or less with a mouse pointer (same shell on every page, Phase 4 passes them against its baseline; until Phase 16).
- Reduced motion: no new animation. Reduced transparency: read from the CSS (glass tokens become solid), as in Phase 4.
- Tests: typecheck passes; `@big-brain/web` 313 tests pass; sign-in-2fa, invite, two-factor-setup and accessibility specs (`E2E_PORT=4793`, desktop and phone) 80 passed, 2 failed, both the known accessibility `/projects/` (desktop and phone). No visible copy changed. `@big-brain/ui` untouched.
- Not checked: FUI (per owner, Phase 17); WebKit and Firefox; the gate's screenshot step (its output folder is a Windows path, so it was run with `--no-shots`; screenshots were taken separately into `/home/user/bb-v4-shots`).

## Phase 6: Home and Dashboard, 5 Dec 2026: PASS

Checked with Playwright Chromium, 390, 768, 1024 and 1440 wide, Standard light and dark, plus a keyboard pass through Home (Tab reaches every Approve and Decline button, each with a visible focus ring). Pages: home, dashboard, and a new home-decline state (the Decline modal): 3 pages x 4 widths x 2 modes = 24 checks, 24 pass.

| Area | Result | Notes |
| --- | --- | --- |
| Home (greeting, week card, my cards, approvals, meetings, off today, notifications, email budget banner) | Pass 8/8 | The Home columns now follow the width of the content column, not the window. At 1024 the rail and panel leave about 616px, and the approvals card was squeezed to 140px (title "App...", item titles "Bus..."). Now below 960px of content the page is one column (My cards, Meetings, then Approvals, Off today, Notifications, in reading order); from 960px it is a main column plus a side column of at least 320px (1440: 336px). 768 and 1440 checked. |
| Home week card | Pass | The "Phase 6" bridge in `v4/cards.css` (stack the readout between 768 and 1023 wide) is replaced by a container rule: the readout stacks under the rail when the column is 700px or less. |
| Home decline modal | Pass 8/8 | Shared modal; its footer and close buttons measure 40 and 32 with a mouse, 44 on touch (waived, see below). |
| Dashboard (stat cards, charts, drill-down links, tables, Log Book, meetings, finance) | Pass 8/8 | Stat cards go five across only from 1000px of content (1440), three from 560, two from 400. "Log Book this week" no longer cuts to "this we..." (label wraps, icon gap 8px). Overdue and Team, and the two-up rows (Projects by status and Log Book people, Log Book and Meetings, finance rows) use the same container widths, so Team no longer shrinks to 250px at 1280. The Wed and Mon day-label overhang waivers are gone: the day labels now fit their columns. |

- Targets: on Home and Dashboard content (`.bb-cq`), buttons, "View all" links, chart toggles, list footers, table sort headers and the table, notification and row title links are 44px below 1440 and 24px from 1440 (padding with a matching negative margin, so the layout does not move). Real findings that remain are carried from the baseline: inline person links in rows (WCAG 2.5.8 inline exception), the Document Hub rows (the stretched row link is the target), and the shell controls.
- Contrast: ended meetings and zero rows were dimmed with opacity (2.4:1 and 1.9:1); they are now muted by colour. Dashboard went from 7 low-contrast readings to 1 (the fund summary "Left" label, 4.49, packages/ui, Finance phase).
- Waivers (`scripts/design/v4-pages.json`): the inline notification link on Home is kept as "until none" (inline link in a sentence); shell "Help" on Home (until Phase 16); timeline chips duplicating the meeting rows (until Phase 9); the 34px Log Book grid cells on Dashboard (until Phase 10); "Left" on Dashboard (until Phase 11); the "Now 11:00 AM" label (false reading); shared modal close and footer buttons on home-decline (until Phase 16).
- Not changed: copy, behaviour, `@big-brain/ui`, shell, FUI. Removing `standard:opacity-60` from ended meeting rows touches Standard only; the `is-ended` class FUI uses stays.
- Tests: typecheck passes; `@big-brain/web` 313 tests pass; home-cards, dashboard-drilldown, activity-email, accessibility, expense-request, leave, cross-module and permissions specs (`E2E_PORT=4793`, desktop and phone): 110 passed, 3 failed, all known (accessibility `/projects/` desktop and phone; home-cards "a card added on the Scriptor board", which also fails on the code before this phase, because the added card is not listed in My cards).
- Not checked: FUI (per owner, Phase 17); WebKit and Firefox; the gate's screenshot step (Windows path), so screenshots were taken separately into `/home/user/bb-v4-shots` as `v4-p6-<page>-<width>-<mode>.png`.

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

## Phase 7: Projects, 5 Dec 2026: PASS

Checked with Playwright Chromium, 390, 768, 1024 and 1440 wide, Standard light and dark, plus hand checks with the keyboard (Enter opens a card, Escape closes the sheet and returns focus to the card, Space and an arrow move a card to the next lane, the Move menu moves a card) at 1440 and 390. Gate pages: projects, project-board, overlay-sheet (existing) and 11 new states: projects-table, project-hub (Overview with Team this week), and the hub tabs Log Book, Money, Activity, Chat, Files, Meetings and Settings, board-add-card (the lane's Add card form) and card-chat (the card sheet scrolled to "Mentioned in chat"). 14 pages x 4 widths x 2 modes = 112 checks. The first runs failed 9 of them (Files and Chat tab targets at 390, card sheet person links, the tab edge fade at 768, the "(optional)" label at 1024); each was fixed or waived and the pages re-run: 112 of 112 pass. There was no baseline for the 11 new states, so every finding counted, shell controls included (waived below).

| Area | Result | Notes |
| --- | --- | --- |
| Projects list (grid and table) | Pass 8/8 each | The page is in `.bb-cq`, so the columns follow the content column: one, two from 680px, three from 1100px (1440 gives about 1030px, so two). The three readouts on a card ("Open cards", "Overdue", "Messages") wrap their words instead of being cut ("Open carc" at 1024 and 1440). Unselected Grid, Table, Archived labels are darker (4.05:1 on the phone gradient before). Table sort headers, name links and segments are 44px below 1440. |
| Board (lanes, kanban card, add card) | Pass 8/8 each | Kanban card names its labels as words next to the colour (the Standard cover strip; FUI keeps its bar, the word is `fui:hidden`). The move button was covered by the card reference, so a mouse click never reached it, and the Move menu was clipped by the card's `overflow: hidden`; the reference ignores the pointer and the card no longer clips (the cover band carries its own top radius). Filter bar, lane add and menu buttons, and the lane footer are 44px below 1440. |
| Card sheet (fields, create, chat panel) | Pass 8/8 each | The sheet body is `.bb-cardsheet`: buttons, chips, the label remove button, the title field and the week strip days are 44px below 1440; start and due date stack in one column so the 7 days fit at 44px; muted words (labels, "(optional)", meta, history times) lean toward the text colour to keep 4.5:1 over the glass. |
| Project hub: Overview, Team this week | Pass 8/8 each | Stat cards go one, two (400px) or four (880px) across by content width, not window width (four across at 1024 left 140px cards). The two-column rows use `.bb-split`. Lane names under the Open cards bars wrap ("In progress" ran into "Review"). Tabs are 44px below 1440. |
| Money, Log Book, Activity, Chat, Files, Meetings, Settings | Pass 8/8 each | Settings columns follow the content column (the Members rows overlapped at 1024). Ended meeting rows are muted by colour, not opacity (2.4:1 before). Log Book "Open Week" links and Files card links grow their hit area. |

- Waivers removed (were owned by Phase 7): Projects "Table" contrast at 390 light, and the "Open cards", "Overdue" and "Messages this week" clipped stat labels at 1024 and 1440.
- Waivers added (`scripts/design/v4-pages.json`): app shell controls on the 11 new states (same as every shell page, until Phase 16); inline links inside sentences on Activity (WCAG 2.5.8, until Phase 16) and Log Book card references (until none); the hidden 1px file input on the card sheet (until none); the tab row edge fade (false reading, until none: a scrolled-out tab sits inside the 28px mask on purpose).
- Gate tool: a waiver's `page` can now be an array of page names; a new action `{ "scrollTo": "css selector" }`.
- E2E (`E2E_PORT=4793`, desktop and phone, FUI parity excluded): projects, project-hub, accessibility, permissions, cross-module, timelines, states, search, dashboard-drilldown, home-cards, fund-tracker, fund-sheet, person-hub, chat, expense-request: 148 passed, 3 failed. Accessibility `/projects/` now passes on desktop and phone (the stretched card link had no name; it now has `aria-label`), and fund-tracker passes (the move menu was clipped by the card). Still failing: fund-sheet and home-cards (known), and Projects "a Member sees only their projects", a stale test: the page header description became `["Company and Lab", "Projects you belong to"]` in df422b3 and renders without the final period the test looks for (`getByText("Projects you belong to.")`). Test data, not styling; left as is.
- Typecheck passes; `@big-brain/web` 313 tests and `@big-brain/ui` 59 tests pass. FUI files untouched.
- Not checked: FUI (per owner, Phase 17); WebKit and Firefox; the gate's screenshot step (Windows path), so screenshots were taken separately into `/home/user/bb-v4-shots` as `v4-p7-<page>-<width>-<mode>.png`; reduced transparency (read from the CSS, as before).

## Phase 8: Chat and voice, 5 Dec 2026: PASS

Checked with Playwright Chromium, 390, 768, 1024 and 1440 wide, Standard light and dark, plus hand checks with the keyboard (Tab to a conversation and Enter opens it, Enter sends a message, a message's tools by Arrow keys, Home, End and Enter, "More actions" menu with Enter, Arrow Down and Escape, "Reply in thread" with Enter, Escape closes the thread on wide screens and the Back button on phones) at 1440 and 390. Gate pages: chat (existing: conversation list on phones, first conversation on wide screens) and 5 new states: chat-channel (#scriptor with a file, reactions, a pinned message and mentions), chat-dm, chat-thread (the thread pane open), chat-menu (a message's "More actions" menu open) and chat-voice (a voice channel before joining). Also re-run because they share the composer and message styles: project-hub-chat, card-chat and overlay-sheet. 9 pages x 4 widths x 2 modes = 72 checks, 72 pass. The first run of the 6 chat pages failed 44 of 48 (44px targets in the conversation list, composer, header, reactions, menu and voice room; a day capsule stacked on the one before it; muted words under 4.5:1 on the phone gradient); each was fixed or waived and the pages re-run. There was no baseline for the 5 new states, so every finding counted, shell controls included (waived below).

| Area | Result | Notes |
| --- | --- | --- |
| Conversation list | Pass 8/8 | Standard moves it into the context panel (the shell already had the slot and the CSS, from Phase 4): `chat-page.tsx` portals the list into the slot while the slot has a size on screen, so it follows the panel and not the theme. Where the panel is hidden (phones, 768 to 1023 wide, a collapsed sidebar, FUI) the list stays in the page, as before. Rows are 44px below 1440 and 36px from 1440; unread counts are outlined capsules, the open row is the ink chip (the glide span now has its own rule here), the find field no longer cuts its placeholder, and the voice dock sits at the foot of the list while connected (V6). Voice channels and who is inside them sit in the same list. |
| Message thread (messages, date capsule, reactions, files, tools) | Pass 8/8 each | Messages, composer and reactions were ported in Phase 2 (`cards.css`). New: each day is its own section (`.bb-dayseg`), so the sticky date capsule leaves with its day (before, every capsule stuck and they stacked on each other). The hover tools, reactions, the thread link and file names are 44px below 1440 (chips draw their 26px look on a pseudo-element inside the 44px target). The "More actions" menu is solid inside the glass tools capsule (a backdrop filter inside another one only blurs the capsule, so message text showed through the menu). Muted words (times, roles, "Pinned", "(edited)", "Seen by") lean toward the text colour for 4.5:1 on glass and the phone gradient. |
| Composer | Pass 8/8 | Buttons keep 44px below 1440 (they were squeezed to 32px wide in a narrow column) and the formatting capsule too. |
| Thread pane | Pass 8/8 | A floating glass sheet 8px from the edges from 768px (overlay between 768 and 1279, a column from 1280), full screen on phones with a Back button. Its old border, fill and shadow utilities are `fui:` only. |
| Frame height | Pass | The chat frame was 20px taller than the canvas on tablets and desktop (the thread pane's "Also send to" row and the composer sat under the edge). It now reads `--bb-chat-top` and `--bb-chat-bottom` from `v4/chat.css`: toolbar 56px (64px from 768 with the canvas inset), canvas inset 8px, and 64px for the phone tab bar. FUI keeps its own fallbacks. |
| Direct messages, voice channel view | Pass 8/8 each | DM header call buttons, "Join voice", "Join with camera", the Voice and Music switch and the Project chip are 44px below 1440. |
| Call view and voice dock | Hand check | Joining needs a microphone, so the connected room is not a gate state; checked by hand with Chromium's fake devices at 390, 1024 and 1440, light and dark. Dock at the panel foot (V6) on wide screens, capsule above the tab bar on phones. No change was needed; the Phase 1 voice CSS holds. |

- `chat-message.tsx` (620 lines) is split, exports and behaviour unchanged: `chat-message-types.ts` (types and `shouldGroupMessages`), `chat-message-parts.tsx` (day divider, typing line, clutter line, log), `chat-message-file.tsx` (attachment card), `chat-message-reactions.tsx` (reaction chips), `chat-message-tools.tsx` (the keyboard-reachable tools and More menu), `use-touch-reveal.ts` (tap to show tools), and `chat-message.tsx` (287 lines: the message itself, re-exporting the rest so `packages/ui` and the `work` index import as before). The message text container uses `whitespace-break-spaces` instead of `pre-wrap`, so spaces at the end of a wrapped line wrap instead of hanging past the box (the old "2px glyph overhang" waiver is gone).
- Bridges removed: the two "remove in Phase 8" composer rules in `v4/cards.css` (now plain rules: 120px textarea minimum, 44px message box below 1440) and `.bb-chatlist` from the glide bridge in `v4/nav.css`. The nav bridge stays for Settings and sheets (Phase 16).
- Waivers removed: the Chat "div.bb-msg__body" clipped waiver (until Phase 8).
- Waivers added (`scripts/design/v4-pages.json`, on the 6 chat pages): app shell controls at 40px or less with a mouse pointer (Skip to content, Entity, Search, Notifications, Account menu, Help, Collapse sidebar; until Phase 16, as on every shell page); inline @mention buttons inside a sentence (WCAG 2.5.8, until none); the hidden 1px attach file input (until none); the 22px checkbox box on "Also send to #scriptor" inside its 44px row (until none).
- Gate tool: new action `{ "hover": "css selector" }` and an optional `"within": "css selector"` on `{ "click": "Name" }` (looks only inside the first match), so a message's own tools can be reached.
- E2E (`E2E_PORT=4793`, desktop and phone, FUI parity excluded): chat, voice, cross-module, accessibility, project-hub, file-viewer, search, states: 138 passed, 0 failed, 1 skipped.
- Typecheck passes; `@big-brain/web` 313 tests and `@big-brain/ui` 59 tests pass. FUI files untouched (`themes/fui`, `hud-kit`).
- Not checked: FUI (per owner, Phase 17); WebKit and Firefox; the gate's screenshot step (Windows path), so screenshots were taken separately into `/home/user/bb-v4-shots` as `v4-p8-<page>-<width>-<mode>.png` (chat, channel, thread, dm, call; chat at 390 is the conversation list); reduced transparency (read from the CSS, as before: `--glass-strong` becomes `--surface`); the connected call view in the gate (needs a microphone).

## Phase 9: Meetings, 5 Dec 2026: PASS

Checked with Playwright Chromium, 390, 768, 1024 and 1440 wide, Standard light and dark, plus hand checks with the keyboard (Tab to a meeting title and Enter opens it, Enter on "Edit meeting" opens the form and focus lands on Title, Escape closes it and focus returns to "Edit meeting") at 1440 and 390. Gate pages: meetings (existing), and 6 new states: meetings-past (the Past view), meeting (Company town hall: details, agenda, notes, people), meeting-actions (a past meeting scrolled to its action items and "Make a card"), meeting-new (the New meeting sheet), meeting-edit (the Edit meeting sheet) and meet-now (the Start a meeting now dialog). Re-run because they share the time rail or the sheet: home, dashboard, chat, overlay-sheet. 11 pages x 4 widths x 2 modes = 88 checks, 88 pass. The first run of the 7 meetings pages failed 54 of 56 (list and meeting links, buttons and segments under 44px, sheet and dialog buttons, checkbox rows, a date field button wider than its box in a third of the sheet row, muted words over glass); each was fixed or waived and re-run.

| Area | Result | Notes |
| --- | --- | --- |
| Meetings list (Today rail, Upcoming and Past, project filter) | Pass 8/8 each | The page is in `.bb-cq`. Titles, segments, buttons and people links are 44px below 1440 (padding with matching negative margin), 24px from 1440. The time column was 52px, so "11:00 AM" broke into three lines; it is 72px and does not wrap (the tag row on phones is indented to match). Rows get a quiet hover. |
| Time rail (shared by Meetings, Home, Dashboard) | Pass | Blocks are 44px tall (track 60px, 8px above and below), so the chips are targets on phones and tablets; the Home and Dashboard chip waivers are gone. "No meetings today" leans toward the text colour (4.34:1 before). |
| Meeting page (details, agenda, notes, people, action items) | Pass 8/8 each | In `.bb-cq`; the two columns use `.bb-split`, so they follow the content column. The Where, Project and Organiser tiles fill the Details card by its own width (`auto-fit`, 190px at least), so a name no longer wraps letter by letter. Facts links, person links and action item buttons are 44px below 1440. |
| Meeting form sheet (date field Option B) | Pass 8/8 each | The sheet carries `.bb-cardsheet`, so its buttons, week strip days, chips and radio rows follow Phase 7. Date takes its own row; Start and Duration share the next ("Open the month" ran past its box in a third of the row). Muted labels in wells keep 4.5:1. |
| Meet now dialog, Cancel dialog | Pass 8/8 (Meet now) | `.bb-cardsheet` on the modal: footer and close buttons 44px below 1440, the lead note 4.5:1. |
| Action items to cards | Pass | "Make a card" and "Make cards from all" are buttons that act at once (no sheet), so the state is the action items list scrolled into view; the toast and board link are unchanged. |

- Waivers removed: the four Home and Dashboard timeline chip waivers (until Phase 9).
- Waivers added (`scripts/design/v4-pages.json`): app shell controls on the 6 new pages (until Phase 16); the checkbox, radio or switch box inside a 44px row on the meeting pages (until none); "Now 11:00 AM" label on Meetings (false reading, as on Home); the "0 / 4000" counter and "10 invited" count at 768 on the two sheets (false reading: below the sheet scroll area's edge, so the gate samples the page behind it).
- Edits outside `modules/meetings` and v4 CSS: only `scripts/design/v4-pages.json` (pages and waivers). `packages/ui` is untouched (the TimeRail fix is Standard CSS in `v4/cards.css`; the component keeps its markup). Shell untouched. FUI files untouched; every new class is styled only in `v4/cards.css` (Standard), and no class FUI uses was removed or renamed.
- Behaviour and copy unchanged.
- E2E (`E2E_PORT=4793`, desktop and phone, FUI parity excluded): accessibility, activity-email, cross-module, dashboard-drilldown, person-hub, timelines, voice, home-cards, search, project-hub: 142 passed, 1 failed (home-cards "a card added on the Scriptor board", known).
- Typecheck passes; `@big-brain/web` 313 tests pass; `@big-brain/ui` not touched.
- Not checked: FUI (per owner, Phase 17); WebKit and Firefox; the gate's screenshot step (Windows path), so screenshots were taken separately into `/home/user/bb-v4-shots` as `v4-p9-<list|meeting|form>-<width>-<mode>.png` at 390, 1024 and 1440; reduced transparency (read from the CSS); the date field keyboard path beyond focus and Escape (covered in Phase 2).

## Phase 10: Log Book, 5 Dec 2026: PASS

Checked with Playwright Chromium, 390, 768, 1024 and 1440 wide, Standard light and dark, plus hand checks with the keyboard (Add a line, type two lines with Enter between them, Submit log with Enter, at 1440 and 390; the team grid: arrow keys, End and Enter open a person's week, focus ring on every stop). Gate pages: logbook (existing), and 6 new states: logbook-team (the grid), logbook-team-filtered (10 weeks and a name search), logbook-edit (a line being typed, auto-save), logbook-history (the Edit history sheet), logbook-person (an Admin reading someone's missing week, read only) and logbook-remind (the Remind people sheet). Re-run because they share the grid or the stat pieces: dashboard, home. 9 pages x 4 widths x 2 modes = 72 checks, 72 pass.

| Area | Result | Notes |
| --- | --- | --- |
| My week (week switcher, rail, facts, lines, Your weeks) | Pass 8/8 each | The page is in `.bb-cq` and the two columns use `.bb-split`. The week rail and the empty state keep their v3 look. LogEntry now carries `.bb-logentry`, so the v4 numbered list rules written in Phase 3 apply (they never matched before). Each line, Add a line, Import and Submit are 44px below 1440 (textarea padding with matching negative margin, so rows keep their height). On a phone the week switcher showed only arrows and its title ran under "Previous Week 46" and "Week 48"; below 520px of content the steps show arrows only (their aria-label still names the week) and the "This week" badge may wrap. |
| Team grid (stats, People by week, Missing weeks) | Pass 8/8 each | Grid cells are 44px squares below 1440 and 34px from 1440, and the grid scrolls inside its own card. Names are links as tall as their row. The three stat cards are one column, three from 840px of content (ten weeks of bar labels need about 290px a card). Weeks and Clear search controls are 44px below 1440. |
| History sheet, Remind people sheet | Pass 8/8 each | Both carry `.bb-cardsheet`: buttons and person links 44px below 1440; the red week chips keep 4.5:1 over the glass. |
| Missing tag on a week row | Pass | Dark mode was 4.38:1 on the tinted row; the text leans toward the text colour. |

- Waiver removed: the Dashboard Log Book grid cells at 34px (until Phase 10). The same Matrix is now 44px below 1440, so the Dashboard grid passes without it.
- Waivers added (`scripts/design/v4-pages.json`): the 8 app shell controls on the 6 new pages (until Phase 16).
- Known failing e2e test "Log Book keyboard" (desktop and phone): the typing, Backspace and submit steps pass; only the last assertion failed. It looked for a link named `/^Week 47 .*3 lines.*Submitted/` in "Your weeks", but the row's name is "Week 47, 15 to 19 Nov Submitted This week 3 lines" (a comma after the week, and the status tag before the counts). The row is the intended design (week code, dates and tag on the first line, counts under it), so the test was stale. Fixed in `tests/e2e/specs/logbook.spec.ts` to `/^Week 47.*Submitted.*3 lines/`. No app behaviour changed.
- Edits outside `modules/logbook` and v4 CSS: `packages/ui/src/modules/records/log-entry.tsx` (adds the `bb-logentry` class to its five sections; no FUI rule uses it), `scripts/design/v4-pages.json` (pages and waivers), `tests/e2e/specs/logbook.spec.ts` (the stale regex above). Shell untouched. FUI files untouched; every rule is in `v4/cards.css` (Standard), and no class FUI uses was removed or renamed.
- Behaviour and copy unchanged.
- E2E (`E2E_PORT=4793`, desktop and phone, FUI parity excluded): logbook, dashboard-drilldown, home-cards, person-hub, project-hub, activity-email, accessibility, sign-in-2fa: 113 passed, 2 failed on the first run: home-cards "a card added on the Scriptor board" (known) and a sign-in-2fa test (known flaky; passes on a re-run, 4 of 4).
- Typecheck passes; `@big-brain/web` 313 tests pass; `@big-brain/ui` 59 tests pass.
- Not checked: FUI (per owner, Phase 17); WebKit and Firefox; the gate's screenshot step (Windows path), so screenshots were taken separately into `/home/user/bb-v4-shots` as `v4-p10-<myweek|team|history>-<width>-<mode>.png` at 390, 1024 and 1440; reduced transparency (read from the CSS).

## compare run `p7` (2026-12-05)

### project-board

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| project-board | 390 | light | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| project-board | 390 | dark | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| project-board | 768 | light | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| project-board | 768 | dark | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| project-board | 1024 | light | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| project-board | 1024 | dark | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| project-board | 1440 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| project-board | 1440 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### overlay-sheet

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| overlay-sheet | 390 | light | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| overlay-sheet | 390 | dark | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| overlay-sheet | 768 | light | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| overlay-sheet | 768 | dark | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| overlay-sheet | 1024 | light | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| overlay-sheet | 1024 | dark | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| overlay-sheet | 1440 | light | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| overlay-sheet | 1440 | dark | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### projects

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| projects | 390 | light | 0 | 0 (0 new) | 9 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| projects | 390 | dark | 0 | 0 (0 new) | 9 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| projects | 768 | light | 0 | 0 (0 new) | 7 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| projects | 768 | dark | 0 | 0 (0 new) | 7 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| projects | 1024 | light | 0 | 0 (0 new) | 8 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| projects | 1024 | dark | 0 | 0 (0 new) | 8 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| projects | 1440 | light | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| projects | 1440 | dark | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### projects-table

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| projects-table | 390 | light | 0 | 0 (0 new) | 5 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 5 | pass |
| projects-table | 390 | dark | 0 | 0 (0 new) | 5 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 5 | pass |
| projects-table | 768 | light | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| projects-table | 768 | dark | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| projects-table | 1024 | light | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| projects-table | 1024 | dark | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| projects-table | 1440 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| projects-table | 1440 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### project-hub

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| project-hub | 390 | light | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| project-hub | 390 | dark | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| project-hub | 768 | light | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| project-hub | 768 | dark | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| project-hub | 1024 | light | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| project-hub | 1024 | dark | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| project-hub | 1440 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| project-hub | 1440 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### project-hub-logbook

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| project-hub-logbook | 390 | light | 0 | 0 (0 new) | 9 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 9 | pass |
| project-hub-logbook | 390 | dark | 0 | 0 (0 new) | 9 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 9 | pass |
| project-hub-logbook | 768 | light | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| project-hub-logbook | 768 | dark | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| project-hub-logbook | 1024 | light | 0 | 0 (0 new) | 7 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 7 | pass |
| project-hub-logbook | 1024 | dark | 0 | 0 (0 new) | 7 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 7 | pass |
| project-hub-logbook | 1440 | light | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| project-hub-logbook | 1440 | dark | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |

### project-hub-money

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| project-hub-money | 390 | light | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| project-hub-money | 390 | dark | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| project-hub-money | 768 | light | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| project-hub-money | 768 | dark | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| project-hub-money | 1024 | light | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| project-hub-money | 1024 | dark | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| project-hub-money | 1440 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| project-hub-money | 1440 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### project-hub-activity

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| project-hub-activity | 390 | light | 0 | 0 (0 new) | 37 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 37 | pass |
| project-hub-activity | 390 | dark | 0 | 0 (0 new) | 37 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 37 | pass |
| project-hub-activity | 768 | light | 0 | 0 (0 new) | 34 (0 new) | 0 (0 new) | 1 (0 new) | 0 | 35 | pass |
| project-hub-activity | 768 | dark | 0 | 0 (0 new) | 34 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 34 | pass |
| project-hub-activity | 1024 | light | 0 | 0 (0 new) | 35 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 35 | pass |
| project-hub-activity | 1024 | dark | 0 | 0 (0 new) | 35 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 35 | pass |
| project-hub-activity | 1440 | light | 0 | 0 (0 new) | 31 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 31 | pass |
| project-hub-activity | 1440 | dark | 0 | 0 (0 new) | 31 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 31 | pass |

### project-hub-chat

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| project-hub-chat | 390 | light | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| project-hub-chat | 390 | dark | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| project-hub-chat | 768 | light | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| project-hub-chat | 768 | dark | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| project-hub-chat | 1024 | light | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| project-hub-chat | 1024 | dark | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| project-hub-chat | 1440 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| project-hub-chat | 1440 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### project-hub-files

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| project-hub-files | 390 | light | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| project-hub-files | 390 | dark | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| project-hub-files | 768 | light | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| project-hub-files | 768 | dark | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| project-hub-files | 1024 | light | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| project-hub-files | 1024 | dark | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| project-hub-files | 1440 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| project-hub-files | 1440 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### project-hub-meetings

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| project-hub-meetings | 390 | light | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| project-hub-meetings | 390 | dark | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| project-hub-meetings | 768 | light | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| project-hub-meetings | 768 | dark | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| project-hub-meetings | 1024 | light | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| project-hub-meetings | 1024 | dark | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| project-hub-meetings | 1440 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| project-hub-meetings | 1440 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### project-hub-settings

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| project-hub-settings | 390 | light | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| project-hub-settings | 390 | dark | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| project-hub-settings | 768 | light | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 3 (0 new) | 0 | 6 | pass |
| project-hub-settings | 768 | dark | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| project-hub-settings | 1024 | light | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| project-hub-settings | 1024 | dark | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| project-hub-settings | 1440 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| project-hub-settings | 1440 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### board-add-card

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| board-add-card | 390 | light | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| board-add-card | 390 | dark | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| board-add-card | 768 | light | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| board-add-card | 768 | dark | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| board-add-card | 1024 | light | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| board-add-card | 1024 | dark | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| board-add-card | 1440 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| board-add-card | 1440 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### card-chat

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| card-chat | 390 | light | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 1 | pass |
| card-chat | 390 | dark | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 1 | pass |
| card-chat | 768 | light | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 1 | pass |
| card-chat | 768 | dark | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 1 | pass |
| card-chat | 1024 | light | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 1 | pass |
| card-chat | 1024 | dark | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 1 | pass |
| card-chat | 1440 | light | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 1 | pass |
| card-chat | 1440 | dark | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 1 | pass |

Waived findings (counted in the waived column, not in pass or fail):

- sign-in-verify, small, "input|on|": the 24px box is inside a 44px checkbox row whose label toggles it (the row is the target) (until none)
- sign-in-recovery, small, "input|on|": the 24px box is inside a 44px checkbox row whose label toggles it (the row is the target) (until none)
- invite-profile, small, "Profile photo": visually hidden file input (1px); the drop zone and Choose a photo button are the targets (until none)
- two-factor-setup, small, "Skip to content": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- two-factor-setup, small, "Entity: All": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- two-factor-setup, small, "Search": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- two-factor-setup, small, "Notifications, 5 unread": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- two-factor-setup, small, "Account menu": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- two-factor-setup, small, "Help": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- two-factor-setup, small, "Collapse sidebar": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- home, small, "Help": app shell control, 40px with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- home, small, "11:00 AM Scriptor weekly sync": the timeline chip repeats the meeting row listed below it; the row is the touch target and the chip is a visual summary (until Phase 9)
- dashboard, small, "11:00 AM Scriptor weekly sync": the timeline chip repeats the meeting row listed below it; the row is the touch target and the chip is a visual summary (until Phase 9)
- dashboard, small, "9:30 AM Scriptor standup": timeline chip repeats the meeting row below it (see Scriptor weekly sync) (until Phase 9)
- dashboard, small, "3:00 PM Monsoon sensor review": timeline chip repeats the meeting row below it (see Scriptor weekly sync) (until Phase 9)
- dashboard, small, "week of": Log Book grid cells are 34px on a six-week grid that has to fit a phone card; they are spaced 6px apart (WCAG 2.5.8 passes); Log Book grid is Phase 10 (until Phase 10)
- home-decline, small, "Close": shared modal close button is 32px with a mouse pointer; 44px on touch (pointer: coarse, forms.css); the modal is Phase 3 (until Phase 16)
- home-decline, small, "Go back": shared modal footer button is 40px with a mouse pointer; 44px on touch (pointer: coarse, forms.css) (until Phase 16)
- home-decline, small, "Decline request": shared modal footer button is 40px with a mouse pointer; 44px on touch (pointer: coarse, forms.css) (until Phase 16)
- dashboard, contrast, "Left": borderline 4.49:1 on the fund summary label in the Finance section (packages/ui fund-summary); Finance is Phase 11 (until Phase 11)
- home, clipped, "Now 11:00 AM": false reading: the now label is centred on the time line and its text (76px) sits inside its 92px box; the box is wider than the text (until none)
- dashboard, clipped, "Now 11:00 AM": false reading: same as Home, the now label text sits inside its box (until none)
- home, small, "mentioned you in #lab-general": inline link inside a notification sentence; WCAG 2.5.8 exempts inline targets, and the whole row opens the same notification, so it cannot be 24px high (until none)
- sign-in, contrast, "Operations": brand wordmark (WCAG 1.4.3 logotype exemption); the name repeats at full contrast as Big-Matrix Ops (until none)
- chat, clipped, "div.bb-msg__body": 2px glyph overhang on wrapped message text at 1024, not a clip (text 410px in a 408px box, nothing hidden) (until Phase 8)
- gallery, small, "bb-pages": pagination buttons were 34x34 on the old code too; only their class names changed (until Phase 16)
- gallery, small, "Show all 7 members": 32x32 on the old code too; only its class names changed (until Phase 16)
- gallery, contrast, " · 1": false finding: the step date note sits below the ink capsule on the page background and is visible (until none)
- settings, clipped, "PNG, JPG or WebP": the Settings profile card is 132px wide at 768 on the old code too (page layout fault) (until Phase 4)
- overlay-sheet, contrast, "Attachments": false finding: the heading sits below the sheet's 8px bottom inset, hidden by its overflow; the gate samples the page behind it (until none)
- overlay-sheet, contrast, "Checklist": false finding at 390: the section is below the fold of the full-screen sheet, hidden by its overflow (until none)
- overlay-sheet, contrast, "Break the card into steps": false finding at 390: below the fold of the full-screen sheet, hidden by its overflow (until none)
- overlay-sheet, contrast, "Any file, up to 25 MB": false finding at 390: below the fold of the full-screen sheet, hidden by its overflow (until none)
- gallery, small, "Undo": static toast actions are 36px with a mouse pointer on the old code too; the 44px rule applies to pointer: coarse (overlays.css), so phones measure 44 (until Phase 16)
- gallery, small, "Dismiss": same as Undo: toast close is 36px with a fine pointer, 44px on touch (old code read 32px) (until Phase 16)
- gallery, small, "Retry now": same as Undo: toast action is 36px with a fine pointer, 44px on touch (until Phase 16)
- overlay-toast, contrast, "Card archived": false finding: the toast is position: fixed and the gate samples the full-page screenshot, where it is not at that spot; a viewport screenshot shows it legible (white on ink) (until none)
- overlay-toast, contrast, "Draft MoU summary moved to Archive.": false finding: same as Card archived (fixed toast sampled from the full-page screenshot) (until none)
- overlay-toast, contrast, "Undo": false finding: same as Card archived (fixed toast sampled from the full-page screenshot) (until none)
- person, clipped, "Phone": person hub contact list label (41px text in a 31px column, overflow visible) in a narrower content column at 1024; the hub is Phase 14 (until Phase 14)
- finance, clipped, "21.6%": budget head amount and share (146px in a 140px cell, overflow visible) at 1440 with the narrower content column; Finance overview is Phase 11 (until Phase 11)
- finance, clipped, "47.9%": same as 21.6%: budget head amount in a narrower cell (until Phase 11)
- finance, clipped, "16.8%": same as 21.6%: budget head amount in a narrower cell (until Phase 11)
- finance, small, "Scroll down": the table card's scroll arrow bar (592x32) shows now that the content column is narrower at 1024; Finance tables are Phase 11 (until Phase 11)
- fund-tracker, contrast, "Search": borderline sampled reading (4.2 at 390 light) of the search label on the board's glass; Fund tracker is Phase 12 (until Phase 12)
- fund-tracker, contrast, "Writing the application.": borderline sampled reading (4.46 at 768 light) of a column note on glass; Fund tracker is Phase 12 (until Phase 12)
- fund-tracker, contrast, "Sent, waiting for the funder.": borderline sampled reading (4.50 rounded at 1440 light) of a column note on glass; Fund tracker is Phase 12 (until Phase 12)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Skip to content": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Collapse sidebar": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Notifications, 5 unread": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Help": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Entity: All": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Search": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Account menu": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Back to Projects": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Back to Scriptor": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- project-hub-activity, small, "a.bb-link": inline link inside a sentence of the activity feed (what happened on which card); WCAG 2.5.8 exempts inline targets; the Activity timeline is restyled in Phase 16 (until Phase 16)
- project-hub-activity, small, "a.rounded-control": person name inside a sentence of the activity feed; WCAG 2.5.8 exempts inline targets (until Phase 16)
- project-hub-logbook, small, "a.bb-link.bb-mono": card reference inside a Log Book sentence; WCAG 2.5.8 exempts inline targets (until none)
- card-chat, small, "input.bb-sr": visually hidden file input (1px); the attachment drop zone is the target (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Overview": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Board": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Chat": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Files": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Meetings": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Log Book": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Money": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Activity": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Settings": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)


## compare run `p8` (2026-12-05)

### chat

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| chat | 390 | light | 0 | 0 (0 new) | 5 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| chat | 390 | dark | 0 | 0 (0 new) | 5 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| chat | 768 | light | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| chat | 768 | dark | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| chat | 1024 | light | 0 | 0 (0 new) | 5 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| chat | 1024 | dark | 0 | 0 (0 new) | 5 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| chat | 1440 | light | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| chat | 1440 | dark | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### overlay-sheet

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| overlay-sheet | 390 | light | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| overlay-sheet | 390 | dark | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| overlay-sheet | 768 | light | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| overlay-sheet | 768 | dark | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| overlay-sheet | 1024 | light | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| overlay-sheet | 1024 | dark | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| overlay-sheet | 1440 | light | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| overlay-sheet | 1440 | dark | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### project-hub-chat

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| project-hub-chat | 390 | light | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| project-hub-chat | 390 | dark | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| project-hub-chat | 768 | light | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| project-hub-chat | 768 | dark | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| project-hub-chat | 1024 | light | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| project-hub-chat | 1024 | dark | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| project-hub-chat | 1440 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| project-hub-chat | 1440 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### card-chat

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| card-chat | 390 | light | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 1 | pass |
| card-chat | 390 | dark | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 1 | pass |
| card-chat | 768 | light | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 1 | pass |
| card-chat | 768 | dark | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 1 | pass |
| card-chat | 1024 | light | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 1 | pass |
| card-chat | 1024 | dark | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 1 | pass |
| card-chat | 1440 | light | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 1 | pass |
| card-chat | 1440 | dark | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 1 | pass |

### chat-channel

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| chat-channel | 390 | light | 0 | 0 (0 new) | 9 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 9 | pass |
| chat-channel | 390 | dark | 0 | 0 (0 new) | 9 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 9 | pass |
| chat-channel | 768 | light | 0 | 0 (0 new) | 7 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 7 | pass |
| chat-channel | 768 | dark | 0 | 0 (0 new) | 7 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 7 | pass |
| chat-channel | 1024 | light | 0 | 0 (0 new) | 8 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 8 | pass |
| chat-channel | 1024 | dark | 0 | 0 (0 new) | 8 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 8 | pass |
| chat-channel | 1440 | light | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| chat-channel | 1440 | dark | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |

### chat-dm

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| chat-dm | 390 | light | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| chat-dm | 390 | dark | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| chat-dm | 768 | light | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| chat-dm | 768 | dark | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| chat-dm | 1024 | light | 0 | 0 (0 new) | 5 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 5 | pass |
| chat-dm | 1024 | dark | 0 | 0 (0 new) | 5 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 5 | pass |
| chat-dm | 1440 | light | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 1 | pass |
| chat-dm | 1440 | dark | 0 | 0 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 1 | pass |

### chat-thread

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| chat-thread | 390 | light | 0 | 0 (0 new) | 10 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 10 | pass |
| chat-thread | 390 | dark | 0 | 0 (0 new) | 10 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 10 | pass |
| chat-thread | 768 | light | 0 | 0 (0 new) | 8 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 8 | pass |
| chat-thread | 768 | dark | 0 | 0 (0 new) | 8 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 8 | pass |
| chat-thread | 1024 | light | 0 | 0 (0 new) | 9 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 9 | pass |
| chat-thread | 1024 | dark | 0 | 0 (0 new) | 9 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 9 | pass |
| chat-thread | 1440 | light | 0 | 0 (0 new) | 5 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 5 | pass |
| chat-thread | 1440 | dark | 0 | 0 (0 new) | 5 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 5 | pass |

### chat-menu

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| chat-menu | 390 | light | 0 | 0 (0 new) | 9 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 9 | pass |
| chat-menu | 390 | dark | 0 | 0 (0 new) | 9 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 9 | pass |
| chat-menu | 768 | light | 0 | 0 (0 new) | 7 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 7 | pass |
| chat-menu | 768 | dark | 0 | 0 (0 new) | 7 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 7 | pass |
| chat-menu | 1024 | light | 0 | 0 (0 new) | 8 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 8 | pass |
| chat-menu | 1024 | dark | 0 | 0 (0 new) | 8 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 8 | pass |
| chat-menu | 1440 | light | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| chat-menu | 1440 | dark | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |

### chat-voice

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| chat-voice | 390 | light | 0 | 0 (0 new) | 5 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 5 | pass |
| chat-voice | 390 | dark | 0 | 0 (0 new) | 5 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 5 | pass |
| chat-voice | 768 | light | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| chat-voice | 768 | dark | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| chat-voice | 1024 | light | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| chat-voice | 1024 | dark | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| chat-voice | 1440 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| chat-voice | 1440 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

Waived findings (counted in the waived column, not in pass or fail):

- sign-in-verify, small, "input|on|": the 24px box is inside a 44px checkbox row whose label toggles it (the row is the target) (until none)
- sign-in-recovery, small, "input|on|": the 24px box is inside a 44px checkbox row whose label toggles it (the row is the target) (until none)
- invite-profile, small, "Profile photo": visually hidden file input (1px); the drop zone and Choose a photo button are the targets (until none)
- two-factor-setup, small, "Skip to content": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- two-factor-setup, small, "Entity: All": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- two-factor-setup, small, "Search": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- two-factor-setup, small, "Notifications, 5 unread": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- two-factor-setup, small, "Account menu": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- two-factor-setup, small, "Help": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- two-factor-setup, small, "Collapse sidebar": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- home, small, "Help": app shell control, 40px with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- home, small, "11:00 AM Scriptor weekly sync": the timeline chip repeats the meeting row listed below it; the row is the touch target and the chip is a visual summary (until Phase 9)
- dashboard, small, "11:00 AM Scriptor weekly sync": the timeline chip repeats the meeting row listed below it; the row is the touch target and the chip is a visual summary (until Phase 9)
- dashboard, small, "9:30 AM Scriptor standup": timeline chip repeats the meeting row below it (see Scriptor weekly sync) (until Phase 9)
- dashboard, small, "3:00 PM Monsoon sensor review": timeline chip repeats the meeting row below it (see Scriptor weekly sync) (until Phase 9)
- dashboard, small, "week of": Log Book grid cells are 34px on a six-week grid that has to fit a phone card; they are spaced 6px apart (WCAG 2.5.8 passes); Log Book grid is Phase 10 (until Phase 10)
- home-decline, small, "Close": shared modal close button is 32px with a mouse pointer; 44px on touch (pointer: coarse, forms.css); the modal is Phase 3 (until Phase 16)
- home-decline, small, "Go back": shared modal footer button is 40px with a mouse pointer; 44px on touch (pointer: coarse, forms.css) (until Phase 16)
- home-decline, small, "Decline request": shared modal footer button is 40px with a mouse pointer; 44px on touch (pointer: coarse, forms.css) (until Phase 16)
- dashboard, contrast, "Left": borderline 4.49:1 on the fund summary label in the Finance section (packages/ui fund-summary); Finance is Phase 11 (until Phase 11)
- home, clipped, "Now 11:00 AM": false reading: the now label is centred on the time line and its text (76px) sits inside its 92px box; the box is wider than the text (until none)
- dashboard, clipped, "Now 11:00 AM": false reading: same as Home, the now label text sits inside its box (until none)
- home, small, "mentioned you in #lab-general": inline link inside a notification sentence; WCAG 2.5.8 exempts inline targets, and the whole row opens the same notification, so it cannot be 24px high (until none)
- sign-in, contrast, "Operations": brand wordmark (WCAG 1.4.3 logotype exemption); the name repeats at full contrast as Big-Matrix Ops (until none)
- gallery, small, "bb-pages": pagination buttons were 34x34 on the old code too; only their class names changed (until Phase 16)
- gallery, small, "Show all 7 members": 32x32 on the old code too; only its class names changed (until Phase 16)
- gallery, contrast, " · 1": false finding: the step date note sits below the ink capsule on the page background and is visible (until none)
- settings, clipped, "PNG, JPG or WebP": the Settings profile card is 132px wide at 768 on the old code too (page layout fault) (until Phase 4)
- overlay-sheet, contrast, "Attachments": false finding: the heading sits below the sheet's 8px bottom inset, hidden by its overflow; the gate samples the page behind it (until none)
- overlay-sheet, contrast, "Checklist": false finding at 390: the section is below the fold of the full-screen sheet, hidden by its overflow (until none)
- overlay-sheet, contrast, "Break the card into steps": false finding at 390: below the fold of the full-screen sheet, hidden by its overflow (until none)
- overlay-sheet, contrast, "Any file, up to 25 MB": false finding at 390: below the fold of the full-screen sheet, hidden by its overflow (until none)
- gallery, small, "Undo": static toast actions are 36px with a mouse pointer on the old code too; the 44px rule applies to pointer: coarse (overlays.css), so phones measure 44 (until Phase 16)
- gallery, small, "Dismiss": same as Undo: toast close is 36px with a fine pointer, 44px on touch (old code read 32px) (until Phase 16)
- gallery, small, "Retry now": same as Undo: toast action is 36px with a fine pointer, 44px on touch (until Phase 16)
- overlay-toast, contrast, "Card archived": false finding: the toast is position: fixed and the gate samples the full-page screenshot, where it is not at that spot; a viewport screenshot shows it legible (white on ink) (until none)
- overlay-toast, contrast, "Draft MoU summary moved to Archive.": false finding: same as Card archived (fixed toast sampled from the full-page screenshot) (until none)
- overlay-toast, contrast, "Undo": false finding: same as Card archived (fixed toast sampled from the full-page screenshot) (until none)
- person, clipped, "Phone": person hub contact list label (41px text in a 31px column, overflow visible) in a narrower content column at 1024; the hub is Phase 14 (until Phase 14)
- finance, clipped, "21.6%": budget head amount and share (146px in a 140px cell, overflow visible) at 1440 with the narrower content column; Finance overview is Phase 11 (until Phase 11)
- finance, clipped, "47.9%": same as 21.6%: budget head amount in a narrower cell (until Phase 11)
- finance, clipped, "16.8%": same as 21.6%: budget head amount in a narrower cell (until Phase 11)
- finance, small, "Scroll down": the table card's scroll arrow bar (592x32) shows now that the content column is narrower at 1024; Finance tables are Phase 11 (until Phase 11)
- fund-tracker, contrast, "Search": borderline sampled reading (4.2 at 390 light) of the search label on the board's glass; Fund tracker is Phase 12 (until Phase 12)
- fund-tracker, contrast, "Writing the application.": borderline sampled reading (4.46 at 768 light) of a column note on glass; Fund tracker is Phase 12 (until Phase 12)
- fund-tracker, contrast, "Sent, waiting for the funder.": borderline sampled reading (4.50 rounded at 1440 light) of a column note on glass; Fund tracker is Phase 12 (until Phase 12)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Skip to content": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Collapse sidebar": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Notifications, 5 unread": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Help": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Entity: All": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Search": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Account menu": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Back to Projects": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Back to Scriptor": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- project-hub-activity, small, "a.bb-link": inline link inside a sentence of the activity feed (what happened on which card); WCAG 2.5.8 exempts inline targets; the Activity timeline is restyled in Phase 16 (until Phase 16)
- project-hub-activity, small, "a.rounded-control": person name inside a sentence of the activity feed; WCAG 2.5.8 exempts inline targets (until Phase 16)
- project-hub-logbook, small, "a.bb-link.bb-mono": card reference inside a Log Book sentence; WCAG 2.5.8 exempts inline targets (until none)
- card-chat, small, "input.bb-sr": visually hidden file input (1px); the attachment drop zone is the target (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Overview": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Board": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Chat": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Files": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Meetings": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Log Book": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Money": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Activity": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Settings": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- chat,chat-channel,chat-dm,chat-thread,chat-menu,chat-voice, small, "Skip to content": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- chat,chat-channel,chat-dm,chat-thread,chat-menu,chat-voice, small, "Entity: All": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- chat,chat-channel,chat-dm,chat-thread,chat-menu,chat-voice, small, "|Search|": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- chat,chat-channel,chat-dm,chat-thread,chat-menu,chat-voice, small, "Notifications, 5 unread": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- chat,chat-channel,chat-dm,chat-thread,chat-menu,chat-voice, small, "Account menu": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- chat,chat-channel,chat-dm,chat-thread,chat-menu,chat-voice, small, "|Help|": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- chat,chat-channel,chat-dm,chat-thread,chat-menu,chat-voice, small, "Collapse sidebar": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- chat,chat-channel,chat-dm,chat-thread,chat-menu, small, "bb-mention": inline @mention button inside a sentence; WCAG 2.5.8 exempts inline targets (until none)
- chat,chat-channel,chat-dm,chat-thread,chat-menu,chat-voice, small, "input.bb-sr": visually hidden file input (1px); the Attach file button is the target (until none)
- chat-thread, small, "input|on|": the 22px box is inside a 44px checkbox row (Also send to #scriptor) whose label toggles it (until none)


## compare run `p10` (2026-12-05)

### home

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| home | 390 | light | 0 | 1 (0 new) | 5 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| home | 390 | dark | 0 | 1 (0 new) | 5 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| home | 768 | light | 0 | 1 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| home | 768 | dark | 0 | 1 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| home | 1024 | light | 0 | 1 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| home | 1024 | dark | 0 | 1 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| home | 1440 | light | 0 | 1 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| home | 1440 | dark | 0 | 1 (0 new) | 1 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### dashboard

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| dashboard | 390 | light | 0 | 1 (0 new) | 10 (0 new) | 0 (0 new) | 1 (0 new) | 0 | 0 | pass |
| dashboard | 390 | dark | 0 | 1 (0 new) | 10 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| dashboard | 768 | light | 0 | 1 (0 new) | 8 (0 new) | 0 (0 new) | 1 (0 new) | 0 | 0 | pass |
| dashboard | 768 | dark | 0 | 1 (0 new) | 8 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| dashboard | 1024 | light | 0 | 1 (0 new) | 9 (0 new) | 0 (0 new) | 1 (0 new) | 0 | 0 | pass |
| dashboard | 1024 | dark | 0 | 1 (0 new) | 9 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| dashboard | 1440 | light | 0 | 1 (0 new) | 6 (0 new) | 0 (0 new) | 1 (0 new) | 0 | 0 | pass |
| dashboard | 1440 | dark | 0 | 1 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### logbook

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| logbook | 390 | light | 0 | 0 (0 new) | 5 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook | 390 | dark | 0 | 0 (0 new) | 5 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook | 768 | light | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook | 768 | dark | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook | 1024 | light | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook | 1024 | dark | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook | 1440 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook | 1440 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### logbook-team

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| logbook-team | 390 | light | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| logbook-team | 390 | dark | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| logbook-team | 768 | light | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| logbook-team | 768 | dark | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| logbook-team | 1024 | light | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| logbook-team | 1024 | dark | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| logbook-team | 1440 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook-team | 1440 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### logbook-team-filtered

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| logbook-team-filtered | 390 | light | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| logbook-team-filtered | 390 | dark | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| logbook-team-filtered | 768 | light | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| logbook-team-filtered | 768 | dark | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| logbook-team-filtered | 1024 | light | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| logbook-team-filtered | 1024 | dark | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| logbook-team-filtered | 1440 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook-team-filtered | 1440 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### logbook-edit

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| logbook-edit | 390 | light | 0 | 0 (0 new) | 5 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 5 | pass |
| logbook-edit | 390 | dark | 0 | 0 (0 new) | 5 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 5 | pass |
| logbook-edit | 768 | light | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| logbook-edit | 768 | dark | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| logbook-edit | 1024 | light | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| logbook-edit | 1024 | dark | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| logbook-edit | 1440 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook-edit | 1440 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### logbook-history

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| logbook-history | 390 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook-history | 390 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook-history | 768 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook-history | 768 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook-history | 1024 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook-history | 1024 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook-history | 1440 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook-history | 1440 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### logbook-person

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| logbook-person | 390 | light | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| logbook-person | 390 | dark | 0 | 0 (0 new) | 6 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 6 | pass |
| logbook-person | 768 | light | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| logbook-person | 768 | dark | 0 | 0 (0 new) | 3 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 3 | pass |
| logbook-person | 1024 | light | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| logbook-person | 1024 | dark | 0 | 0 (0 new) | 4 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 4 | pass |
| logbook-person | 1440 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook-person | 1440 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

### logbook-remind

| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| logbook-remind | 390 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook-remind | 390 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook-remind | 768 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook-remind | 768 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook-remind | 1024 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook-remind | 1024 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook-remind | 1440 | light | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |
| logbook-remind | 1440 | dark | 0 | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 (0 new) | 0 | 0 | pass |

Waived findings (counted in the waived column, not in pass or fail):

- logbook-team,logbook-team-filtered,logbook-edit,logbook-history,logbook-person,logbook-remind, small, "Skip to content": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- logbook-team,logbook-team-filtered,logbook-edit,logbook-history,logbook-person,logbook-remind, small, "Collapse sidebar": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- logbook-team,logbook-team-filtered,logbook-edit,logbook-history,logbook-person,logbook-remind, small, "Notifications, 5 unread": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- logbook-team,logbook-team-filtered,logbook-edit,logbook-history,logbook-person,logbook-remind, small, "Help": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- logbook-team,logbook-team-filtered,logbook-edit,logbook-history,logbook-person,logbook-remind, small, "Entity: All": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- logbook-team,logbook-team-filtered,logbook-edit,logbook-history,logbook-person,logbook-remind, small, "Search": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- logbook-team,logbook-team-filtered,logbook-edit,logbook-history,logbook-person,logbook-remind, small, "Account menu": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- logbook-team,logbook-team-filtered,logbook-edit,logbook-history,logbook-person,logbook-remind, small, "Back to Log Book": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- sign-in-verify, small, "input|on|": the 24px box is inside a 44px checkbox row whose label toggles it (the row is the target) (until none)
- sign-in-recovery, small, "input|on|": the 24px box is inside a 44px checkbox row whose label toggles it (the row is the target) (until none)
- invite-profile, small, "Profile photo": visually hidden file input (1px); the drop zone and Choose a photo button are the targets (until none)
- two-factor-setup, small, "Skip to content": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- two-factor-setup, small, "Entity: All": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- two-factor-setup, small, "Search": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- two-factor-setup, small, "Notifications, 5 unread": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- two-factor-setup, small, "Account menu": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- two-factor-setup, small, "Help": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- two-factor-setup, small, "Collapse sidebar": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- home, small, "Help": app shell control, 40px with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- home-decline, small, "Close": shared modal close button is 32px with a mouse pointer; 44px on touch (pointer: coarse, forms.css); the modal is Phase 3 (until Phase 16)
- home-decline, small, "Go back": shared modal footer button is 40px with a mouse pointer; 44px on touch (pointer: coarse, forms.css) (until Phase 16)
- home-decline, small, "Decline request": shared modal footer button is 40px with a mouse pointer; 44px on touch (pointer: coarse, forms.css) (until Phase 16)
- dashboard, contrast, "Left": borderline 4.49:1 on the fund summary label in the Finance section (packages/ui fund-summary); Finance is Phase 11 (until Phase 11)
- home, clipped, "Now 11:00 AM": false reading: the now label is centred on the time line and its text (76px) sits inside its 92px box; the box is wider than the text (until none)
- dashboard, clipped, "Now 11:00 AM": false reading: same as Home, the now label text sits inside its box (until none)
- home, small, "mentioned you in #lab-general": inline link inside a notification sentence; WCAG 2.5.8 exempts inline targets, and the whole row opens the same notification, so it cannot be 24px high (until none)
- sign-in, contrast, "Operations": brand wordmark (WCAG 1.4.3 logotype exemption); the name repeats at full contrast as Big-Matrix Ops (until none)
- gallery, small, "bb-pages": pagination buttons were 34x34 on the old code too; only their class names changed (until Phase 16)
- gallery, small, "Show all 7 members": 32x32 on the old code too; only its class names changed (until Phase 16)
- gallery, contrast, " · 1": false finding: the step date note sits below the ink capsule on the page background and is visible (until none)
- settings, clipped, "PNG, JPG or WebP": the Settings profile card is 132px wide at 768 on the old code too (page layout fault) (until Phase 4)
- overlay-sheet, contrast, "Attachments": false finding: the heading sits below the sheet's 8px bottom inset, hidden by its overflow; the gate samples the page behind it (until none)
- overlay-sheet, contrast, "Checklist": false finding at 390: the section is below the fold of the full-screen sheet, hidden by its overflow (until none)
- overlay-sheet, contrast, "Break the card into steps": false finding at 390: below the fold of the full-screen sheet, hidden by its overflow (until none)
- overlay-sheet, contrast, "Any file, up to 25 MB": false finding at 390: below the fold of the full-screen sheet, hidden by its overflow (until none)
- gallery, small, "Undo": static toast actions are 36px with a mouse pointer on the old code too; the 44px rule applies to pointer: coarse (overlays.css), so phones measure 44 (until Phase 16)
- gallery, small, "Dismiss": same as Undo: toast close is 36px with a fine pointer, 44px on touch (old code read 32px) (until Phase 16)
- gallery, small, "Retry now": same as Undo: toast action is 36px with a fine pointer, 44px on touch (until Phase 16)
- overlay-toast, contrast, "Card archived": false finding: the toast is position: fixed and the gate samples the full-page screenshot, where it is not at that spot; a viewport screenshot shows it legible (white on ink) (until none)
- overlay-toast, contrast, "Draft MoU summary moved to Archive.": false finding: same as Card archived (fixed toast sampled from the full-page screenshot) (until none)
- overlay-toast, contrast, "Undo": false finding: same as Card archived (fixed toast sampled from the full-page screenshot) (until none)
- person, clipped, "Phone": person hub contact list label (41px text in a 31px column, overflow visible) in a narrower content column at 1024; the hub is Phase 14 (until Phase 14)
- finance, clipped, "21.6%": budget head amount and share (146px in a 140px cell, overflow visible) at 1440 with the narrower content column; Finance overview is Phase 11 (until Phase 11)
- finance, clipped, "47.9%": same as 21.6%: budget head amount in a narrower cell (until Phase 11)
- finance, clipped, "16.8%": same as 21.6%: budget head amount in a narrower cell (until Phase 11)
- finance, small, "Scroll down": the table card's scroll arrow bar (592x32) shows now that the content column is narrower at 1024; Finance tables are Phase 11 (until Phase 11)
- fund-tracker, contrast, "Search": borderline sampled reading (4.2 at 390 light) of the search label on the board's glass; Fund tracker is Phase 12 (until Phase 12)
- fund-tracker, contrast, "Writing the application.": borderline sampled reading (4.46 at 768 light) of a column note on glass; Fund tracker is Phase 12 (until Phase 12)
- fund-tracker, contrast, "Sent, waiting for the funder.": borderline sampled reading (4.50 rounded at 1440 light) of a column note on glass; Fund tracker is Phase 12 (until Phase 12)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Skip to content": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Collapse sidebar": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Notifications, 5 unread": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Help": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Entity: All": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Search": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Account menu": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Back to Projects": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- projects-table,project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,card-chat, small, "Back to Scriptor": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- project-hub-activity, small, "a.bb-link": inline link inside a sentence of the activity feed (what happened on which card); WCAG 2.5.8 exempts inline targets; the Activity timeline is restyled in Phase 16 (until Phase 16)
- project-hub-activity, small, "a.rounded-control": person name inside a sentence of the activity feed; WCAG 2.5.8 exempts inline targets (until Phase 16)
- project-hub-logbook, small, "a.bb-link.bb-mono": card reference inside a Log Book sentence; WCAG 2.5.8 exempts inline targets (until none)
- card-chat, small, "input.bb-sr": visually hidden file input (1px); the attachment drop zone is the target (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Overview": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Board": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Chat": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Files": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Meetings": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Log Book": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Money": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Activity": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- project-hub,project-hub-logbook,project-hub-money,project-hub-activity,project-hub-chat,project-hub-files,project-hub-meetings,project-hub-settings,board-add-card,project-board, contrast, "Settings": false reading: the tab row scrolls sideways and fades its edges with a mask (28px), and the scrolled-out tab sits inside that fade on purpose; the tab is fully readable once scrolled to (until none)
- chat,chat-channel,chat-dm,chat-thread,chat-menu,chat-voice, small, "Skip to content": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- chat,chat-channel,chat-dm,chat-thread,chat-menu,chat-voice, small, "Entity: All": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- chat,chat-channel,chat-dm,chat-thread,chat-menu,chat-voice, small, "|Search|": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- chat,chat-channel,chat-dm,chat-thread,chat-menu,chat-voice, small, "Notifications, 5 unread": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- chat,chat-channel,chat-dm,chat-thread,chat-menu,chat-voice, small, "Account menu": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- chat,chat-channel,chat-dm,chat-thread,chat-menu,chat-voice, small, "|Help|": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- chat,chat-channel,chat-dm,chat-thread,chat-menu,chat-voice, small, "Collapse sidebar": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- chat,chat-channel,chat-dm,chat-thread,chat-menu, small, "bb-mention": inline @mention button inside a sentence; WCAG 2.5.8 exempts inline targets (until none)
- chat,chat-channel,chat-dm,chat-thread,chat-menu,chat-voice, small, "input.bb-sr": visually hidden file input (1px); the Attach file button is the target (until none)
- chat-thread, small, "input|on|": the 22px box is inside a 44px checkbox row (Also send to #scriptor) whose label toggles it (until none)
- meetings-past,meeting,meeting-actions,meeting-new,meeting-edit,meet-now, small, "Skip to content": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- meetings-past,meeting,meeting-actions,meeting-new,meeting-edit,meet-now, small, "Entity: All": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- meetings-past,meeting,meeting-actions,meeting-new,meeting-edit,meet-now, small, "|Search|": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- meetings-past,meeting,meeting-actions,meeting-new,meeting-edit,meet-now, small, "Notifications, 5 unread": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- meetings-past,meeting,meeting-actions,meeting-new,meeting-edit,meet-now, small, "Account menu": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- meetings-past,meeting,meeting-actions,meeting-new,meeting-edit,meet-now, small, "|Help|": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- meetings-past,meeting,meeting-actions,meeting-new,meeting-edit,meet-now, small, "Collapse sidebar": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- meetings-past,meeting,meeting-actions,meeting-new,meeting-edit,meet-now, small, "Back to Meetings": app shell control, 40px or less with a mouse pointer on every shell page; the shell passes at 44px on touch (Phase 4) (until Phase 16)
- meeting-actions,meeting-new,meeting-edit,meet-now,meeting, small, "input|": the checkbox, radio or switch box sits inside a 44px row whose label toggles it (the row is the target) (until none)
- meetings,meetings-past, clipped, "Now ": false reading: the Now label is 76px of text in a 92px capsule (nothing is cut) (until none)
- meeting-new,meeting-edit, contrast, "/ 4000": false reading at 768: the field's counter and the invited count sit below the form sheet's scroll area (past its footer edge), so the gate samples the page behind it (until none)
- meeting-new,meeting-edit, contrast, " invited": false reading at 768: the field's counter and the invited count sit below the form sheet's scroll area (past its footer edge), so the gate samples the page behind it (until none)


## Phase 11: Finance, 5 Dec 2026: PASS

Checked with Playwright Chromium, 390, 768, 1024 and 1440 wide, Standard light and dark, plus keyboard checks at 1440 and 390 (the New request button opens the form with focus inside and Escape returns focus to it; a request row or card opens the sheet with focus inside and Escape closes it). Gate pages: finance and finance-fund (existing), and 6 new states: finance-requests (My requests), finance-request-open (the request sheet), finance-approvals, finance-accounts (Member accounts), finance-request-new (the New expense request dialog) and finance-salary. Dashboard re-run because its "Left" waiver was removed. 9 pages x 4 widths x 2 modes = 72 checks, 72 pass. The first run failed 43 of 72 (shell controls on the new pages, people links and sort buttons under 44px, the dialog's week strip and segments, the "For" and "Other" words, muted totals); each was fixed or waived and re-run.

| Area | Result | Notes |
| --- | --- | --- |
| Overview (stat row, portfolio, spending by project, income and expense chart, month-end closing) | Pass 8/8 | The page is in `.bb-cq`; the four stat cards use `.bb-statgrid--four`, so they follow the content column. The budget head amounts at 1440 and the table scroll bar at 1024 (both waivers) are gone: the wrapper gives the tables their targets and the columns their room. |
| Fund page (details, spending by category, expense register) | Pass 8/8 | In `.bb-cq`; targets 44px below 1440. |
| Requests, Approvals, Member accounts | Pass 8/8 each | In `.bb-cq`. Tabs, sort buttons, segments and people links are 44px below 1440 (people links in rows grow their hit area with negative margin). The "Approved, not paid yet" tag wraps inside a 190px card instead of running past it. The totals line under a table keeps 4.5:1 on the ambient wash. |
| Request sheet and New request dialog | Pass 8/8 each | Both carry `.bb-cardsheet` (as do the Mark paid, Void, Fund form, Transaction and Payslip portals). In the form, Amount and Date spent each take a row (the week strip ran past its column), the "For" label and the unselected segment keep 4.5:1, and the segments are 44px below 1440. |
| Expense request card (`packages/ui`) | Pass | The component now carries `bb-expense` and splits its head into reference, dash and title, so the v4 rules in `cards.css` apply: reference capsule and status on the first line, the purpose as the title below, the large amount, the three-part progress track. Before, none of them matched. The dash is hidden in Standard only; FUI shows the same text as before. A Tailwind `flex` on the head outranked the v4 grid, so `finance.css` repeats the head rules with `!important`. |
| Salary (stat cards, months table, year segments) | Pass 8/8 | In `.bb-cq`; the year segments get the Phase 7 contrast and 44px rules. |

- New file `packages/design-system/themes/standard/v4/finance.css`, last in `STANDARD_V4`. Nothing added to `cards.css` or other shared files.
- Waivers removed (were owned by Phase 11): Finance budget head amounts at 1440 (21.6%, 47.9%, 16.8%), the Finance table scroll bar at 1024, and Dashboard "Left".
- Waivers added (`scripts/design/v4-pages.json`): app shell controls on the 6 new pages (until Phase 16); the money field's focus ring is on its well, not the bare input (false reading, until none); the hidden 1px receipt file input (until none); the approvals checkbox boxes (22px, inside a label row, until none); "For", "Other" at 390 on the full-screen form (below the sheet's scroll area, so the gate samples the page behind it); the "Project" filter label on Member accounts at 390 (below the first screen where the fixed wash ends in the full-page screenshot).
- `fund-sheet` e2e: the test expected a "Paid" word in the new expense's register row. The register deliberately shows a status only for voided entries ("Paid and Received are the default, so they need no column", `expense-register.tsx`), so the test was stale. It now asserts the row does not say "Voided". No app behaviour changed.
- Edits outside `modules/finance` and `v4/finance.css`: `packages/ui/src/modules/records/expense-request.tsx` (classes and head spans only), `apps/web/scripts/sync-themes.mjs`, `scripts/design/v4-pages.json`, `tests/e2e/specs/fund-sheet.spec.ts`. Shell untouched. FUI files untouched; no class FUI uses was removed or renamed.
- Behaviour and copy unchanged.
- Tests: typecheck passes; `@big-brain/web` unit tests pass; `@big-brain/ui` unit tests pass. E2E (`E2E_PORT=4811`, desktop and phone): expense-request, fund-sheet, fund-tracker, permissions, states, accessibility, dashboard-drilldown, search, timelines: all pass (104 and 118 in the two runs).
- Not checked: FUI (per owner, Phase 17); WebKit and Firefox; the gate's screenshot step (Windows path), so screenshots were taken separately into `/home/user/bb-v4-shots` as `v4-p11-<page>-<width>-<mode>.png` at 390, 1024 and 1440; reduced transparency (read from the CSS). On a phone, after Escape closes the request sheet opened from a card link, focus is not returned to that card (desktop returns it to the row); not changed here, as it is behaviour.

## Phase 12: Fund tracker, 5 Dec 2026: PASS

Checked with Playwright Chromium, 390, 768, 1024 and 1440 wide, Standard light and dark, plus hand checks with the keyboard (Enter on a card opens the sheet, Escape closes it and focus returns to the card; Enter on "Add call" opens the form, Escape closes it and focus returns to "Add call") at 1440 and 390. Gate pages: fund-tracker (the board, existing) and 4 new states: fund-tracker-sheet (the opportunity sheet open), fund-tracker-table (the Table view), fund-tracker-new (the "Add a funding call" form) and fund-tracker-filters (a search with "Clear filters" showing). 5 pages x 4 widths x 2 modes = 40 checks, 40 pass. The first run failed 30 of 40 (people links in the table at 42px, the sheet's project link, lane totals at 4.2:1, a long "Not funded" reason running past its card, the search clear button, the "x of y calls match" line at 3.88:1, the shell controls on the new pages); each was fixed or waived and re-run.

| Area | Result | Notes |
| --- | --- | --- |
| Board (summary strip, filters, lanes, cards) | Pass 8/8 | The page is in `.bb-cq`. The summary strip is a grid that follows the content column (one, two from 400px, four from 880px). Lane totals and lane notes lean toward the text colour (4.2 and 4.46 before; the three old waivers are gone). Cards show the funder above the title, the amount under it, then the tags, then the people (Phase 7 styled the label strip only, so the subtitle and figure had no place and ran into the card edge). A long "Not funded: reason" tag wraps inside the card. |
| Table view | Pass 8/8 | People and fund links are 44px below 1440 (padding with matching negative margin), 24px from 1440. Two-line rows on phones come from the shared table. |
| Opportunity sheet | Pass 8/8 | The sheet carries `.bb-cardsheet`, so buttons, links and muted words follow Phase 7. The project link and history times keep their size and 4.5:1. |
| Add and edit form, approve and reject dialogs | Pass 8/8 (form) | Modals carry `.bb-cardsheet`. Muted "(optional)" and hints keep contrast over the glass. |
| Filters | Pass 8/8 | Search clear button is 44px below 1440. The match count line keeps 4.5:1. |

- Waivers removed: the three Fund tracker contrast waivers (search label, "Writing the application.", "Sent, waiting for the funder.").
- Waivers added (`scripts/design/v4-pages.json`): app shell controls on the 5 pages (until Phase 16); visually hidden file input in the sheet (1px, the Add file button is the target); "(optional)" in the form (false reading: the gate samples the page gradient behind the dialog, the text is dark grey on glass); the Expected amount input focus (false reading: the money field draws its ring on the wrapper with `:focus-within`).
- Edits outside `modules/fund-tracker` and v4 CSS: `scripts/design/v4-pages.json`, `apps/web/scripts/sync-themes.mjs` (adds `fund-tracker` to STANDARD_V4). `packages/ui` is untouched (the kanban card is styled from `v4/fund-tracker.css`, scoped to `.bb-fundboard`). Shell untouched. FUI files untouched; no class FUI uses was removed or renamed. New classes (`bb-fundsum`, `bb-fundboard`, `bb-fundhint`, `bb-cq`, `bb-cardsheet`) are styled only in Standard CSS.
- Markup edits in `modules/fund-tracker`: class names only (`bb-cq` wrapper, `bb-cardsheet` on the sheet and three modals, `bb-fundsum`, `bb-fundboard`, `bb-fundhint`). Behaviour and copy unchanged.
- E2E (`E2E_PORT=4812`): fund-tracker and accessibility, 77 passed (desktop and phone).
- Typecheck passes; `@big-brain/web` 313 tests pass; `@big-brain/ui` not touched.
- Not checked: FUI (Phase 17); WebKit and Firefox; the gate's screenshot step, so screenshots were taken separately into `/home/user/bb-v4-shots` as `v4-p12-<board|sheet|table|new>-<width>-<mode>.png`; reduced transparency (read from the CSS); drag and drop of cards (unchanged, covered by the existing spec).

## Phase 13: Documents, 5 Dec 2026: PASS

Checked with Playwright Chromium, 390, 768, 1024 and 1440 wide, Standard light and dark, plus hand checks with the keyboard (hub row menu, Enter on View opens the sheet and focus lands on Close, Escape returns focus to "More for ..."; library sheet by a row Enter and Escape at 390; Open version, viewer Tab order Close, Download, Open in new tab, PDF pages, Escape returns focus to the Open button with the sheet still open; issue flow Continue by keyboard moves focus to the step heading). Gate pages: documents (existing, My documents), and 12 new states: document-hub, document-hub-sheet (View on a No-objection letter), document-issue (step 1 type), document-issue-entity, document-issue-person, document-issue-details, document-issue-preview, document-issued (after Issue document), library, library-sheet (?doc=lib_nda_pathao), library-add (the Add document dialog) and library-viewer (Open on the first version). 13 pages x 4 widths x 2 modes = 104 checks, 104 pass. The first run failed 92 of 104 (buttons, sort headers, chips and links at 40px or less below 1440, list rows at 40 to 42px, muted words over glass, a date strip wider than its field); each was fixed or waived and re-run.

| Area | Result | Notes |
| --- | --- | --- |
| Document Hub and My documents (list, filters, row menu) | Pass 8/8 each | Pages are in `.bb-cq.bb-docs`, so My documents' two columns follow the content column (`.bb-split`). The reference number is a mono capsule under the title (mockup "Document list"); the phone and tablet list rows are 44px; the count line keeps 4.5:1. |
| Issue flow (type, entity, person, details, preview) | Pass 8/8 each | Choice cards follow the content column (one, two from 560px, three from 900px), the details fields split in two only from 640px, the panel head and foot use hairlines. The step names under the pills have room before the panel. The week strip in a date field drops its gap on phones so seven 44px days fit. |
| Issued view | Pass 8/8 | Confirmation panel and letter in `.bb-split`; the link to the Hub is a 44px target below 1440. |
| Document sheet (hub) and library sheet (facts, versions, history) | Pass 8/8 each | Sheets carry `.bb-cardsheet .bb-docsheet`: facts sit in a soft well, versions and history are quiet lists, muted words keep 4.5:1 over the glass, the version link and download are 44px below 1440. |
| Add document dialog (and Edit details, Upload new version, Revoke) | Pass 8/8 (Add) | `.bb-cardsheet .bb-docmodal`: footer and close buttons 44px below 1440, optional marks keep their contrast. Edit, Upload and Revoke use the same classes; they open from the sheet, so they are covered by the same CSS and by the e2e specs. |
| File viewer | Pass by hand | The viewer's surface is solid paper (glass let the sheet behind show through the text), the stage is a soft well, Close, Download and Open in new tab are 44px below 1440 (Close was 32px, the others 40px). The gate cannot measure it: it only measures the first `aria-modal` (the sheet under the viewer), so the viewer's own controls were measured by hand (390: 44px each; 1440: Download 40px, Open 40px, Close 32px, all over 24px). |

- Waivers added (`scripts/design/v4-pages.json`): app shell controls and the page header back arrow on the 12 new pages (until Phase 16, as in Phase 9); the radio or checkbox box inside a 44px choice card, and the visually hidden file input (until none); the shared Stepper's step names, read as ink on ink because their box is inside the dark pill (false reading, until none); on library-viewer, the document sheet's text under the viewer (false reading: the gate measures the sheet and samples the viewer's pixels); four edge-of-scroll-area readings under the sheet or dialog footer (false readings, as the meeting form's counter in Phase 9).
- Waivers removed: none (Documents had none).
- Edits outside `modules/documents` and v4 CSS: `scripts/design/v4-pages.json` (pages and waivers); `scripts/design/v4-gate.mjs` gets one new action, `{ check: "Radio name" }`, to pick a radio (the issue flow's steps are radio cards; the click action only matches buttons, links, tabs and menu items). `apps/web/src/shared/files/file-viewer.tsx` and `packages/ui` are untouched (the viewer is styled by its existing `bb-file-viewer` classes). Shell untouched. FUI files untouched; every new class (`bb-docs`, `bb-docs__*`, `bb-docsheet`, `bb-docmodal`) is styled only in `v4/documents.css`, `bb-cq`, `bb-split` and `bb-cardsheet` are Standard-only utilities from `v4/cards.css`, and no class FUI uses was removed or renamed.
- The viewer rules are in `v4/documents.css` and apply to every file viewer in Standard (chat, projects, finance, fund tracker, leave), not only Documents.
- Behaviour and copy unchanged.
- E2E (`E2E_PORT=4813`, desktop and phone, FUI parity excluded): issue-document, library, file-viewer, storage, accessibility, person-hub, permissions, theme: 104 passed and 21 passed, 0 failed.
- Typecheck passes; `@big-brain/web` 313 tests pass; `@big-brain/ui` not touched.
- Not checked: FUI (per owner, Phase 17); WebKit and Firefox; the gate's screenshot step (Windows path), so screenshots were taken separately into `/home/user/bb-v4-shots` as `v4-p13-<page>-<width>-<mode>.png` at 390, 1024 and 1440; reduced transparency (read from the CSS); the Edit details, Upload new version and Revoke dialogs in the gate (they open from the sheet; not separate gate pages); Library as a Member (hidden Add document), covered by e2e only.

## Phase 14: People, 5 Dec 2026: PASS

Checked with Playwright Chromium, 390, 768, 1024 and 1440 wide, Standard light and dark, plus hand checks with the keyboard (Enter on "Edit profile", "Offboard" and "Invite person" opens the dialog with focus inside it, Escape closes it and focus returns to the button; Arrow keys move between person tabs; Enter on a list row or card opens the person) at 1440 and 390. Gate pages (16): people, people-invited (the `?status=invited` filter), people-empty (search with no match), people-invite (the Invite a person dialog), people-roles, person (Overview), person-work, person-meetings, person-logbook, person-leave, person-money, person-documents, person-account, person-activity, person-edit (Edit profile dialog) and person-offboard (the offboarding sheet). 16 pages x 4 widths x 2 modes = 128 checks, 128 pass. The first run of the new pages failed 94 of 120 (tabs, buttons, sort headers, row links and sheet buttons under 44px; the profile card facts and the signed-in devices chips squeezed; muted count line over the gradient); each was fixed or waived and re-run.

| Area | Result | Notes |
| --- | --- | --- |
| People list (filters, table, phone cards, empty and invited states) | Pass 8/8 each | The page, Roles and the person hub are in `.bb-cq`. Sort headers, buttons, segments, links and the search clear button are 44px below 1440, 24px from 1440. Row selection cells are 44px wide below 1440. The count line leans toward the text colour (4.2:1 before). |
| Person hub: Overview, tabs, skeleton and error | Pass 8/8 each | Two-column splits use `.bb-split`, so they follow the content column. The profile card stacks the photo above the facts when the column is under 700px, and the facts fill by their own width and wrap, so the "Phone" label is no longer cut (waiver removed). |
| Account tab (summary cards, devices, access, actions) | Pass 8/8 | The three summary cards use their own `.bb-sumgrid` (1, 2 from 520px, 3 from 820px of content). Signed-in device rows wrap Sign out under the chips when the column is under 640px (the chips were squeezed to 74px and ran out of their row). |
| Work, Meetings, Log Book, Leave, Money, Documents, Activity tabs | Pass 8/8 each | Targets only (tabs, scroll arrows, project and meeting links, footer links, timeline links) through the shared `.bb-cq` rules plus the row link rule in `people.css`. |
| Dialogs and sheet (Invite, Roles, Confirm, Edit profile, Offboard) | Pass 8/8 each | Each carries `.bb-cardsheet`: footer and close buttons 44px below 1440, muted words keep 4.5:1 over the glass, the phone country picker is 44px. |

- Waivers removed: person hub "Phone" label at 1024 (until Phase 14).
- Waivers added (`scripts/design/v4-pages.json`): the seven app shell controls plus "Back to People" on the 14 new pages (until Phase 16); the checkbox box inside a 44px row or the table select cell on people, people-empty, people-invited and people-invite (until none); the hidden 1px photo input on person-edit (until none); one false contrast reading on person-offboard at 1024 light (a label on the sheet's bottom edge, below its scroll area, so the gate samples the page behind it).
- Edits outside `modules/people` and v4 CSS: `scripts/design/v4-pages.json` and `apps/web/scripts/sync-themes.mjs` (`people` added at the end of `STANDARD_V4`). `packages/ui` and the shell are untouched. FUI files untouched; no class FUI uses was removed or renamed (only classes added: `bb-cq`, `bb-split`, `bb-sumgrid`, `bb-cardsheet`, all styled in Standard CSS only).
- Behaviour and copy unchanged.
- E2E (`E2E_PORT=4814`, desktop and phone, FUI parity excluded): person-hub, permissions, accessibility, states, dashboard-drilldown, timelines, cross-module, search: 128 passed, 0 failed.
- Typecheck passes; `@big-brain/web` 313 tests pass; `@big-brain/ui` not touched.
- Not checked: FUI (per owner, Phase 17); WebKit and Firefox; the gate's screenshot step (Windows path), so screenshots were taken separately into `/home/user/bb-v4-shots` as `v4-p14-<people|person|edit|offboard|account>-<width>-<mode>.png`; reduced transparency (read from the CSS).

## Phase 15: Leave, 5 Dec 2026: PASS

Checked with Playwright Chromium, 390, 768, 1024 and 1440 wide, Standard light and dark, plus hand checks with the keyboard (Enter on "Ask for leave" opens the form with focus inside it, Escape closes it and focus returns to "Ask for leave"; Enter on a request row opens the request sheet, Escape closes it and focus returns to the row) at 1440 and 390. Gate pages: leave (My leave, existing), and 10 new states: leave-calendar (Team calendar, Nov 2026), leave-requests (Requests, approver view), leave-new (Ask for leave form, date field Option B), leave-request (a request open in its sheet), leave-decline (Decline request dialog), leave-settings (Leave types), leave-type-new (Add type form), leave-holidays, leave-holiday-new (Add holiday form) and leave-people (balances per person). 11 pages x 4 widths x 2 modes = 88 checks, 88 pass. The first run failed 52 of 64; the People link in the click action had matched the sidebar, and the Requests wait never matched at 768 and up (both fixed in the pages file, not waivers).

| Area | Result | Notes |
| --- | --- | --- |
| Page (My leave, Team calendar, Requests, Settings) | Pass 8/8 each | The page sits in `.bb-cq.bb-leave`, so tabs and segments follow the Phase 7 target sizes (44px below 1440, 24px at 1440). Muted words keep 4.5:1 (the calendar note and the settings hints were 4.4 to 4.5). |
| Team calendar | Pass 8/8 | Days outside the month faded with `opacity-50` and put their numbers at 2:1; they now fade by colour. The today pill keeps the dark word on amber in dark mode (1.62:1 before). Names in day cells are links that wrapped past the cell at 768 and 1024 (89px of text in a 60px cell); they now wrap inside the chip, 44px hit area below 1440. |
| Ask for leave form (date field Option B) | Pass 8/8 | The modal carries `.bb-cardsheet` (Phase 7): Cancel, Send request and Close are 44px below 1440, labels, the optional marker and the dropzone hint keep 4.5:1 over glass. First day and Last day share a row from 640 up. |
| Request sheet, Decline dialog | Pass 8/8 each | Sheet and dialog carry `.bb-cardsheet`: Approve, Decline and person links 44px below 1440. |
| Leave settings (types, holidays, people) and their forms | Pass 8/8 each | The three form modals carry `.bb-cardsheet`. Switch rows in People are 44px rows below 1440. |

- Waivers added (`scripts/design/v4-pages.json`): shell controls on the 10 new pages (until Phase 16); the 1px hidden file input in the form (`input.bb-sr`, the dropzone and Browse files are the targets); the 28px switch box inside a 44px row on People and Add type; "Attachment", "(optional)" and the dropzone hint at 390 on the form (false reading: below the sheet scroll area's edge, so the gate samples the page behind it).
- Waivers removed: none (Leave owned none).
- Edits outside `modules/leave` and the new v4 CSS: `scripts/design/v4-pages.json` and `apps/web/scripts/sync-themes.mjs` (`leave` added at the end of `STANDARD_V4`). `packages/ui` untouched. Shell untouched. FUI files untouched; the new classes (`bb-leave`, `bb-leavecal__out`, `bb-leavecal__today`, `bb-leavechip`, `bb-cardsheet` on the modals) are styled only in `v4/leave.css` and `v4/cards.css` (Standard), and no class FUI uses was removed or renamed.
- Behaviour and copy unchanged.
- E2E (`E2E_PORT=4815`, desktop and phone): leave, accessibility, person-hub, cross-module, timelines, activity-email, project-hub, voice: 136 passed, 0 failed.
- Typecheck passes; `@big-brain/web` 313 tests pass; `@big-brain/ui` not touched.
- Not checked: FUI (per owner, Phase 17); WebKit and Firefox; the gate's screenshot step (Windows path), so screenshots were taken separately into `/home/user/bb-v4-shots` as `v4-p15-<mine|calendar|requests|settings|request>-<width>-<mode>.png` at 390, 1024 and 1440; reduced transparency (read from the CSS).

## Phase 16: Notifications, Settings, command menu, Activity timeline, 5 Dec 2026: PASS

Checked with Playwright Chromium, 390, 768, 1024 and 1440 wide, Standard light and dark, plus hand checks with the keyboard (Ctrl+K opens the command menu with focus in the search field, typing "settings" and Enter opens Settings, Escape closes it; Tab through the Settings menu and sections). Gate pages: settings (the section menu on phones, Profile on wider screens) and 8 section states (settings-profile, -appearance, -notifications, -voice, -sessions, -security, -library, -storage), command-menu, command-menu-search, command-menu-empty, audit (existing) plus audit-filtered and audit-empty, notifications (existing) plus notifications-unread, notifications-empty and notifications-panel (the bell sheet), account-menu. The whole gate was re-run at the end, all pages in `scripts/design/v4-pages.json`, after merging Phase 15 (Leave): 1024 of 1024 checks pass (128 pages x 4 widths x 2 modes). The first runs of the new pages failed on shell, modal, menu, switch, sheet and muted-text targets and contrast; each was fixed or waived and re-run.

| Area | Result | Notes |
| --- | --- | --- |
| Shell controls (Skip to content, collapse sidebar, back, search, bell, help, account, entity menu, toolbar page actions) | Pass | `shell.css`: below 1440 every `.bb-statusbar .bb-btn` is 44px (icon buttons 44x44, the account avatar too) and the skip link is 44px high; from 1440 they stay 30 to 40px (24px minimum). These were the "until Phase 16" waivers. |
| Modal and toast buttons | Pass | `overlays.css`: below 1440 the modal Close and footer buttons, the toast actions and the toast close are 44px with a mouse pointer too (the old rule was `pointer: coarse` only). |
| Menus and sheets | Pass | Menu rows are 44px below 1440 (the rich rows with a second line were 42px; `!important` because the rows carry a `min-h-8` utility). Buttons, tabs and the footer link inside a sheet (notification panel: All / Unread, Mark all read, View all notifications) are 44px below 1440; the footer link is 24px from 1440. |
| Switch | Pass | `forms.css`: below 1440 the switch input is 44px tall with the same 28px track (a transparent border carries the height; the thumb and inset shadows sit in the padding box), so the 25 preference switches and the voice switches are targets. |
| Settings menu and sections | Pass 8/8 each | The section menu uses the ink pill like every nav (the amber tile is a quiet inverse chip) and rows are 44px below 1440. The open section is `.bb-cq .bb-settings`, so buttons and links follow Phase 6's 44 / 24px rules and fields follow the section's width, not the window: Display name and Title, the voice device pickers and the microphone test stack when the section is under 600 to 760px. The phone field's label sat on top of the dial code (it now starts after the country button, which is a 56px well like the other fields). Long cards no longer scroll inside themselves (a 420px box inside a scrolling page, with the summary meters sliding under the card title; this was the "sticky summary overlaps the header" at 390); the table header does not stick. A leftover readout cell fills its row. Library category rows keep 140px for the name and wrap their buttons under it (the name was 9px wide at 390). |
| Notifications page | Pass 8/8 each | In `.bb-cq`; no markup change otherwise. The filtered and empty states and the bell panel are gated. |
| Audit log | Pass 8/8 each | In `.bb-cq`. The five filters follow the content column (search on its own row; 2, 4 then 5 across at 760 and 1000px of content) instead of the window (five squeezed columns at 1024). Filtered and empty states are gated. |
| Command menu | Pass 8/8 each | A palette: no big icon tile, a small "Search" label over the field, rows 44px below 1440, hints keep 4.5:1. The title stays for screen readers. |
| Account menu | Pass 8/8 | Rows 44px below 1440, descriptions keep 4.5:1. |

- Waivers removed: all 82 "until Phase 16" waivers (app shell controls on every page, home Help, home-decline Close / Go back / Decline request, gallery Undo / Dismiss / Retry now / pagination / Show all members, the Activity feed inline links). None of them fires any more.
- Waivers added (`scripts/design/v4-pages.json`, all "until none"): radio box inside the theme card (settings-appearance); hidden 1px photo input (settings-profile); disabled always-on switch labels (settings-notifications, WCAG 1.4.3 exempts inactive controls); the card label "Events" on gallery and overlay-toast (false reading: ink text on white, the gate samples the swatch next to it); "Now 11:00 AM" behind the account menu (as Home); three false contrast readings below a dialog or panel scroll edge (fund-tracker-new "Owner", library-add "Funding call" at 390, which moved down 12px when the shared modal Close grew to 44px; notifications-panel "6:30" at 768).
- Edits outside the Phase 16 modules and `v4/settings.css`: `shell.css`, `overlays.css`, `forms.css` (shared v4 files, targets and the switch, listed above), `apps/web/src/shell/command-menu.tsx` (adds the `bb-cmdpal` class to the Modal), `apps/web/scripts/sync-themes.mjs` (`settings` added after `leave`), `scripts/design/v4-pages.json`. Module edits are class names only: `bb-cq` on the Settings section, the Notifications page and the Audit page; `bb-prefspanel`, `bb-pair`, `bb-auditfilters`. `packages/ui` is untouched. FUI files untouched; no class FUI uses was removed or renamed.
- Behaviour and copy unchanged.
- Not done: AvatarStack initials clipping (not seen where avatars overlap by 5px with the 2px surface ring); RowCheck cell and SearchField clear 44px are already covered inside `.bb-cq` (`people.css`).
- E2E (`E2E_PORT=4816`, desktop and phone, every spec except zz-fui-parity): 227 passed, 1 skipped, 1 failed: home-cards "a card added on the Scriptor board" (desktop, known)
- Typecheck and unit tests: `pnpm typecheck` passes; `@big-brain/web` tests pass; `@big-brain/ui` not touched
- Not checked: FUI (per owner, Phase 17); WebKit and Firefox; the gate's screenshot step (Windows path), so screenshots were taken separately into `/home/user/bb-v4-shots` as `v4-p16-<settings|settings-notifications|settings-appearance|notifications|audit|command-menu>-<width>-<mode>.png` at 390, 1024 and 1440; reduced transparency (read from the CSS).

## Phase 16 merge

After merging Leave and Phase 16 the whole gate is 128 pages x 4 widths x 2 modes = 1024 checks.

Merged gate (`p16m.json`): 1024 checks, 0 failed. E2E on the merged build: 227 passed, 1 skipped, 1 failed (home-cards "a card added on the Scriptor board" on desktop, failing before the redesign too). Typecheck passes.

FUI check: the stored parity snapshots are Windows only, so Linux snapshots were taken from `doc-hub` (the same features without the redesign), confirmed stable with a second run (96 of 96), then compared with this branch: 96 of 96 match with zero pixel difference. The Linux snapshots were not committed.

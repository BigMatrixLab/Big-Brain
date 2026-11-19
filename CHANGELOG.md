# Changelog

All notable changes to Big Brain are recorded here, newest first.

## Unreleased
- FUI Log Book grid redesigned as a quiet status field: a week logged on time is a small glowing diamond, late is an amber clock on an amber haze, missing a red cross on a red glow, this week a hollow accent diamond that breathes. A thin meter under each week head shows how many logged; the current week is lit.
- Tooltips (the Tooltip component, charts, the Log Book grid and the time rail) are drawn on the page's top layer, so no card clips them. They stay inside the screen, flip above when there is no room below, and follow the page when it scrolls.
- Fixed: FUI's panel row style had taken over the generic `bb-row` flex class (radio groups, chips, role badges, date quick picks). Panel rows are now `bb-listrow`.
- Dates and times show in the person's own time zone, taken from their device (`setDisplayTimeZone`, `displayDayKey`, `displayToUtc`, `timeZoneLabel` in `@big-brain/shared`). The sidebar clock names the zone ("Dhaka", or "GMT-5" elsewhere). Log Book weeks, deadlines, reminders and form values stay in Dhaka time; calendar days (due dates, paid dates) never shift (`formatDayKey`).
- FUI cards use one tight inset (6px) for bodies, rows, lists, tables and feet.
- Home's time rail covers the whole day (12 AM to 12 AM) and scrolls sideways; it opens at Now. `TimeRail` takes `hourWidth` for this.
- Times are shown in 12-hour form everywhere ("2:05 PM", "11:00 AM to 12:30 PM", "Due Thu 11:59 PM"), in Dhaka time. `formatTime` now returns 12-hour time; `formatTime24` keeps "14:05" for form fields and comparisons. New `formatHour`, `formatClock` and `formatTimeRange` in `@big-brain/shared`.
- Time rail redesigned: an hour grid with a mark every hour, time already gone shaded, meetings as blocks with their start time over the title (next and on-now meetings in the accent, ended ones dimmed), and Now as a line with the current time on a chip.
- FUI notifications use the same row fill as other panel rows; unread ones carry a bar in their tone on the left.
- FUI panel rows (My cards, Meetings, Approvals): HUD list buttons with a status bar on the left (red overdue, amber due soon, accent on hover), white titles, uppercase meta with the reference in the accent, meeting times as large readouts, ended meetings dimmed, day headings as info bars with a count, and the approvals total as a readout bar.
- Meetings on Home: a day before today no longer takes today's place on the time rail.
- FUI status colours are traffic lights: green (#3ed46e) for done and on track, amber (#f5b81c) for at risk, late and pending, red (#f04545) for behind, missing and overdue. New HUD kit tokens `--hud-go`, `--hud-wait`, `--hud-stop`.
- FUI Log Book week rail redesigned as readout tiles (weekday label, state icon, large date, a status light along the bottom; today bracketed in the accent). Home's "This week's log" shows days logged in the top bar and a status readout beside the rail.
- FUI colour now works as HUD markers: avatars are grey tiles with light initials and a short bar in the role colour, names are plain text, role badges keep a coloured bar, icon tiles are bracketed squares with a lit corner square in their tone, and status tags are grey chips with a coloured bar and icon. Chart status parts are a shade deeper. Cards are filled with #0c0e11 at 70%.
- FUI: table cards now have the same header as other cards (code and title on the hatched band, then an info bar with the row count or a page-given line). Long cards (panels, tables, notification and document lists) stop at about 640px and scroll, with the concept's arrow bar under them: press it to scroll down a page, and at the end to go back to the top. Standard is unchanged.
- New charts: a donut for how a total splits into parts and a stacked bar for status breakdowns. Finance now shows the share of spending by budget head and a gauge per fund; the dashboard shows projects by status and Log Book submissions this week against last week. In FUI every chart gets HUD styling: corner brackets, a plot grid with a scan line, segmented bars and rings, glowing lines and a pulse on the latest point.

- Choose a primary colour in Settings > Appearance: six for Standard, nine for FUI. Each theme keeps its own, it is saved to your profile, and the logo takes the colour too.
- FUI redesigned from scratch on the HUD concept: broken chamfered frames, hatched header bands with card codes, info-bar sub headers, list buttons, vertical tabs, bar graphs and the R4 table, in the concept's colours and the Saira and Rubik fonts. It comes from the new HUD kit (`packages/hud-kit`), a reusable template library of tokens, fonts and `hud-` classes with a gallery in `templates/index.html`.
- Real backend: sign-in with two-step verification, recovery codes, invites and password resets now run against an API with a database. Every module (projects, chat, meetings, Log Book, finance, documents, notifications, audit log) is saved, not mock data.
- Scheduled reminders: the Friday 10:00 (Dhaka) Log Book email, meeting reminders 15 minutes before the start, and card due and overdue notices.
- Web Push notifications and email, sent from a queue that retries failures.
- Local setup: `pnpm dev` runs the API and the web app together with demo data (see `HANDOFF.md`).
- Files now upload and download for card attachments, chat, expense receipts, fund receipts and My documents. Names open the file in a new tab.
- Feature plan agreed (`docs/01-product/feature-plan.md`).
- Repository structure created.
- Tech stack chosen: TypeScript on Cloudflare's free plan (decisions 0001 to 0007).
- Documentation written: overview, architecture, database, API, security, engineering, testing, DevOps, deployment, operations, research.
- Design systems added: Standard (default, light and dark, amber accent) and FUI (optional), sharing one component library (decision 0008).
- Lucide chosen as the icon set (decision 0009).
- People can choose their theme, light or dark mode and interface sounds in their profile.
- Hand-off for building the pages: `HANDOFF.md`.
- Web app scaffolded: static Next.js export with Standard (light, dark, auto) and FUI themes applied before first paint, self-hosted fonts, and a mock API mode with normal, empty and error states.
- Shared component library (`packages/ui`): buttons, links, tooltips, text fields, money and date fields, checkboxes, radios and choice cards, switches and setting rows, sliders, one-time code input, file drop, panels, dialogs, toasts with Undo, alerts and banners, menus, tabs, segmented controls, breadcrumbs, pagination, steppers, avatars, role badges, status tags, chips, empty states, loaders, tables with sorting and bulk actions, stat cards, budget bars, gauges, line and bar charts, the Log Book grid, the meeting time rail, Kanban cards and lanes with keyboard moves, chat messages and composer, notification feed, Log Book week rail and entry, fund summary, expense request and document list.
- Developer page `/dev/components` shows every component in every state, with a mock panel to switch theme, mode, data scenario and who is signed in.
- FUI theme gained the newer interface classes Standard already had (spinner, icon tiles, trends, choice cards, setting rows and more).
- The app can be installed on phones and desktops, works offline with an offline page, and is ready for Web Push.
- Dates use three-letter months everywhere ("Thu 10 Sep 2026").
- App shell: sidebar that folds to a rail, bottom tab bar on phones, toolbar with Dhaka time and entity filter, command menu (Ctrl K), notification panel, keyboard shortcuts, and the 2FA reminder and missing Log Book weeks prompts after sign-in.
- Sign in with two-step verification and recovery codes, forgot and reset password, accept an invite, set up 2FA, plus 404, offline and install pages.
- Home and the entity dashboard, and the Notifications page.
- Projects: list, project page, Kanban board with keyboard moves and card detail.
- Chat: channels, direct messages, threads, reactions, mentions, search, pins and Clear clutter.
- Meetings: list, today's timeline, repeating meetings, notes and action items, calendar download.
- Log Book: weekly entry with auto-save, late weeks and edit history, and the team grid.
- Finance: overview, fund sheets with closed months, expense requests from submit to paid, and salary slips.
- Documents: my documents, the Document Hub, issuing documents with a printable letterhead and a QR code, and public verification.
- Settings (profile, appearance, notifications, sessions, security), People, Roles and the Audit log.
- Role names stay readable in dark mode.
- Toasts appear below the toolbar on desktop and above the tab bar on phones; screen readers hear only an error's message, not its buttons.
- End-to-end tests cover the critical flows (`pnpm e2e`).

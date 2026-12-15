# Mobile polish plan

Audited at 390 px wide (phone) on all 24 signed-in pages. No page scrolls sideways, so the problems are density and layout, not breakage. Desktop stays as it is.

## Patterns that repeat

1. **Filter rows eat the first screen.** Search, three dropdowns and a view switch wrap into three or four rows before any content. Seen on Tasks, Audit log, People, Documents, Projects.
   Fix: one shared `FilterBar` that shows search plus a single "Filters" button on phones. The button opens a bottom sheet with the dropdowns and shows a count badge ("Filters 2").
2. **Clipped tab strips.** Project tabs (Files cut off), Leave (Requests), Expense requests (Approvals), Notifications.
   Fix: shared `TabStrip` with an edge fade and auto-scroll of the active tab into view; shorten labels on phones; icons only for the least used tabs.
3. **Action buttons wrapping inside rows.** Approvals (Approve, Decline, Approve and pay in two rows), Documents requests (Issue and Decline beside a one-word-wide text column), Notifications (Mark read overlapping the text).
   Fix: on phones, text takes the full width and actions drop below as a full-width row, or collapse to one primary button plus a "More" menu. Never put buttons beside text narrower than 200 px.
4. **Page title shown twice.** The top bar and the big page heading both say "Documents". Costs about 90 px.
   Fix: on phones keep the top-bar title and shrink the heading to the subtitle only, or hide the top-bar title where the heading is visible.
5. **Crowded top bar.** Title, "All" scope, search, bell and avatar. Long titles truncate ("Expense r...", "Fund track...").
   Fix: move the scope picker under the title or into the search sheet; keep back, title, bell, avatar.
6. **Wide boards and grids.** Kanban columns are about 270 px so the next column peeks in and cards are cut; the Log Book grid and Finance tables need sideways scroll.
   Fix: one column at a time with snap scrolling and a lane switcher chip row; tables become stacked cards under 640 px.
7. **Tall single-column stat cards.** Dashboard cards each fill a screen.
   Fix: two-up compact tiles for numbers, full width only for charts.

## Per-page list (worst first)

| Page | Problems | Fix |
|---|---|---|
| Project Tasks (board) | Header, tab strip clipped, 3-row filters, cut-off columns | Patterns 1, 2, 6 |
| Documents | Requests card squeezes text; two toolbars | Patterns 3, 1, 4 |
| Approvals | Buttons wrap to two rows per item; checkbox plus three actions | Pattern 3, bulk bar sticky at bottom |
| Audit log | Filters fill the screen; long entries | Pattern 1; compact entry rows |
| People and Roles | Three stacked dropdown rows | Pattern 1; role row actions in a menu |
| Leave | Tab strip clipped; empty state tall | Pattern 2; smaller empty state |
| Notifications | Mark read overlaps; row too tall | Pattern 3; tap row to mark read |
| Expense requests and My salary | Tab strip clipped; month rows cramped (amount, status, note on one line) | Pattern 2; stack the month row |
| Dashboard | One tile per screen | Pattern 7 |
| Meetings | Guest meeting buttons form a four-row cluster | Group into one "Share" menu |
| Fund tracker, Finance | Fine; titles truncate in the top bar | Pattern 5 |
| Chat, Settings, Log Book, Projects list | Good | No change |

## Progress

- Done: shared `FilterSheet` in `packages/ui`, used on the Tasks board; phone lanes fill the screen.
- Done: top bar, Approvals, Document Hub, Audit log, People, Notifications, guest meetings.
- Done: Dashboard tiles swipe on phones; tighter tabs on small phones.
- Left: table-to-card mode for the widest tables, My salary month rows, 360 and 430 px checks in all themes, an e2e check for sideways scroll.

## Build order

1. Shared pieces in `packages/ui`: `FilterBar` plus sheet, `TabStrip`, `RowActions` (stacked on phone). One pull request.
2. Apply to Tasks board, then Documents and Approvals (the busiest screens).
3. Audit, People, Roles, Leave, Notifications, Expense requests, My salary.
4. Kanban single-column mode and table-to-card mode.
5. Dashboard tiles and top bar cleanup.
6. Playwright check at 360, 390 and 430 px in Standard light, dark and FUI; add a `tests/e2e` smoke that fails on sideways scroll.

Rules: tokens only, targets 44 px on touch, no em dashes, desktop layout unchanged above 768 px.

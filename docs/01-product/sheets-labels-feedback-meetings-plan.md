# Plan: sheet buttons, card labels, feedback, meeting presence, movable meeting card

Written 16 Dec 2026. Built the same day. Five issues from the owner, planned together, built in this order.

## 1. Buttons in side sheets are all right aligned

**Problem.** Sheets have a footer slot (`SheetActions`, `footer`) that right aligns its buttons in Standard and FUI, but some sheets put buttons in the body or in rows with `justify-between` or no alignment, so they sit on the left.

**Plan.**
- Survey every `Sheet` and `Modal` sheet (card, expense request, leave request, payslip, fund, funding call, meeting form, Log Book history, documents, offboarding, file preview) at 1440 px and 390 px and list each button row that is left aligned.
- Rule: a row whose job is to finish or decide something (Save, Cancel, Approve, Reject, Issue, Send, Done) is right aligned, primary action last. A row of small tools (formatting, add item) stays with its field.
- Add one `SheetButtons` helper (`flex flex-wrap justify-end gap-2`) and a CSS safety net in the sheet theme (`.bb-sheet__body .bb-sheet-actions`). Move each left aligned row onto it. No per-sheet one-off classes.
- On phones the bottom sheet keeps full-width stacked buttons, as now.
- Tests: a unit test for the helper; screenshots at both widths in Standard light, dark and FUI.

## 2. Bring labels back on cards

**Problem.** Priority replaced labels in the UI (commit `c4ff008`), but the owner wants both. The API, database and types still have labels (`card.labels`, `labelIds`, `board.labels`), so this is web only.

**Plan.**
- Card sheet: restore the Labels field (chips, Add label menu with swatches) beside the Priority field.
- Board card: show label chips again under the priority top bar (priority stays as the tinted bar).
- List view: add a Labels column back beside Priority, editable from a menu.
- Board filters: restore the Label filter beside Priority (desktop menu and phone Filters sheet), with chips and Clear all.
- Mock data, filter logic (`matchesFilters`, `NO_FILTERS.labels`) and the board test come back with it.
- Tests: label filter test, card sheet render test. No API or migration change.

## 3. Feedback form that creates a card

**Goal.** "Send feedback" in the Help menu and the tab bar opens a small form. Sending it adds a card to the **To do** lane of the project **Big-Matrix OPS Development**.

**Plan.**
- API: `POST /api/v1/feedback`, any signed-in user (not only project members). Body validated by a Zod schema in `packages/validation` (kind: Bug, Idea or Other; title 3 to 120 characters; details up to 4,000; the page the person was on).
- Server finds the project by name (case-insensitive, setting `FEEDBACK_PROJECT_NAME`, default "Big-Matrix OPS Development"), picks its "To do" lane (else the first open lane), and creates the card with `newCardItems` in one `db.batch()`. The card title is the title, the description holds the details, the sender, role, page, browser and time, and the card is labelled from the kind when the project has that label. The sender is the card creator, so history shows who sent it.
- If the project does not exist the API answers 409 with "Feedback is not set up yet. Ask a Superadmin to create the project Big-Matrix OPS Development." The form shows that text.
- Limits: at most 5 feedback cards per person per hour (rate check on card history, 1 query), one batch, no new tables, so it fits the Worker limits. Writes an audit-free card history row only (feedback is not a sensitive action).
- Web: a `FeedbackDialog` (title, kind, details, "Include the page I am on" checked), opened from the Help menu and the phone More sheet in place of the `mailto:` link. After sending: toast "Thanks. Your feedback is in the development to-do list." Errors keep the text.
- Docs: feature plan, `docs/07-api`, CHANGELOG. Tests: API permission tests (Member, Admin, Superadmin, member outside the project), missing project, rate limit, lane choice.

## 4. Leaving a meeting shows you as still inside

**Cause (read from code).** `engine.leave()` closes the socket first, so the server marks the device "disconnected" and keeps it for a 30 second reconnect grace, then the HTTP leave removes it. If that request is slow, fails silently (`.catch(() => undefined)`), or the tab closes or loses the network, the person stays listed until the sweep alarm runs.

**Plan.**
- Client: close the socket with a deliberate code (4000 "left") and send the leave request first, with `keepalive`, one quick retry on failure. On `pagehide` send the same leave with `keepalive` so closing the tab leaves at once.
- Server (`voice-room.ts`): a socket closed with 4000 (or 1000 from a client that said it was leaving) removes the device at once, with no grace. Real drops (1006, 1001 without a leave) keep the 30 second grace so flaky connections still rejoin.
- Presence: after a leave the sidebar, chat list and meeting page drop the person immediately from local state (optimistic), and the server push confirms. The directory push already runs on every commit.
- Tests: state tests for "intentional close removes at once, a drop keeps the grace", and an api-client test for leave then presence. Manual check with two browsers.

## 5. Movable meeting card, with a bubble

**Today.** The meeting card (voice dock) is fixed at the sidebar foot, or when the sidebar is collapsed a fixed floating card at the bottom left. Phones get a capsule above the tab bar.

**Plan.**
- When the dock is not in the sidebar (collapsed sidebar, or the floating card), the card is **draggable** by its head: pointer and touch drag, clamped inside the window, the position saved per device (localStorage) and re-clamped on resize. Keyboard: focus the grip, arrow keys move by 16 px (Shift 64 px), Home resets. A visible grip handle and an accessible name.
- **Minimize to a bubble** (like a Messenger chat head): a Minimize button on the card turns it into a small round bubble (room icon, speaking ring, mute state dot) that is also draggable and snaps to the nearest screen edge when released. Click or Enter restores the card. Tooltip "Expand meeting".
- **Hidden while you are in the meeting view.** On the meeting page, and in Chat when the call is shown inline, the card and bubble are not rendered at all (nothing to minimize, the call is on screen). Leaving that page shows the card again in its last state.
- The sidebar dock when expanded stays as it is (docked, not movable). The phone capsule stays as it is.
- Reduced motion: no snap animation. Works in Standard light, dark and FUI through tokens.
- Tests: position clamp and snap functions (pure, unit tested), reducer test for card/bubble state, screenshot check on desktop.

## Build order and checks

1. Labels (web only, quick).
2. Sheet buttons (survey, helper, moves).
3. Meeting leave fix (client, server, tests).
4. Movable card and bubble.
5. Feedback (API, validation, dialog, tests, docs).

Each step: typecheck, tests, screenshots where visual, CHANGELOG line, commit, push to `main`.

## Open choices (defaults used unless the owner says otherwise)

- Feedback kinds: Bug, Idea, Other.
- The feedback card goes to the lane named "To do".
- The bubble position is remembered per device, not per account.

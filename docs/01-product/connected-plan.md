# Connected Big Brain: plan

Status: draft for the owner, 30 Nov 2026. Nothing built yet.

## The problem, measured

A survey of the code on 30 Nov 2026 found:

- **People is a dead end.** A profile shows the account (role, level, entities, sessions, 2FA, last 8 audit lines, a Log Book count) and nothing about the person's work: no projects, cards, meetings, leave, money, documents or fund calls. Members cannot open any profile, not even a colleague's.
- **Names are not links.** Only the people list, the dashboard team list, the audit log and the search menu link to a person. In cards, chat, project teams, meeting invitees, finance and leave, names are plain text.
- **Deactivating someone orphans their work.** Deactivation ends sessions and nothing else: their open cards stay assigned, they stay Lead or Overseer of projects, their meetings keep them as organiser, their pending expense and leave requests wait forever, money owed to them stays unpaid, their fund calls keep them as owner. There is no "fire" flow, only a switch.
- **No admin edit of a profile.** Name, phone and title can only be changed by the person.
- **Projects show only their own work.** A project page has its board, chat, files and meetings, but not its money (fund, expenses), who on the team is on leave, or its voice channel. Nothing links from a project to Finance.
- **Search finds pages and people only.** Not projects, cards, meetings, channels, documents or funds.

## Principle

Every thing in Big Brain (a person, a project, a card, a meeting, a request, a fund) has **one home page**, and **everywhere it is mentioned it is a link to that home**. Each home shows **everything connected to it**, pulled from the other modules through their service functions (module rule in `.claude/rules/architecture.md`). Actions that affect several modules (offboarding, role change) are **one guided flow, one `db.batch()`, one audit line**.

## Phase 1: the person is a hub (highest value)

### 1.1 Profile with tabs (`/people/view/?id=`)

| Tab | Shows | Who sees it |
| --- | --- | --- |
| Overview | Role, level, entities, status, On leave tag, local time, contact; "Message" and "Call" buttons (DM, voice call) | Everyone (Members see colleagues' Overview only) |
| Work | Projects with their role in each (Lead, Overseer, Member) and links; open cards assigned to them by project (overdue first); fund calls they own | Everyone sees shared projects; Admins and Superadmins see all |
| Meetings | Upcoming and recent meetings they organise or attend | Admins, Superadmins, the person |
| Log Book | Last 10 weeks with status, link to each week | Admins, Superadmins, the person |
| Leave | Balances, upcoming and past leave | Superadmins, the person (others see only "On leave") |
| Money | Expense requests, member account total, paid and due, by project; salary stays in Finance | Superadmins, the person |
| Documents | Their issued documents | Superadmins, the person (views audited, as today) |
| Account | Role and level, entities, sessions, password and 2FA resets, activity (today's page) | Superadmins (Admins read-only) |

- One API call per tab, built from each module's service functions, well under 50 queries.
- The person's own Settings links to their profile, so everyone has one "My profile" page.

### 1.2 Names are links everywhere

- One `PersonLink` component (avatar, coloured name, opens the profile) replaces plain names in: card assignees and comments, chat messages and member lists, project team, meeting organiser and invitees, finance requests and register, leave requests and calendar, fund tracker owner and team, Log Book team, notifications.
- **Hover card** (focus or long press on phones): photo, role, On leave until, current project count, local time, Message and Call buttons. Same for projects (`ProjectLink` with a hover card: status, lead, open cards, next meeting).

### 1.3 Superadmin actions in one place

- **Edit profile** (name, title, phone, photo) for any person, audited.
- **Change role or level:** stays on the Account tab; the person is notified (the `role_changed` kind exists), and the change shows on their activity.
- **Offboard (replaces the bare Deactivate):** a guided sheet that lists everything the person holds and asks what to do with each, then does it all in one batch and writes one audit line:
  1. Open cards: reassign to someone in the same project, or unassign.
  2. Projects where they are Lead or Overseer: pick the replacement (a project must keep one).
  3. Meetings they organise in the future: hand over to someone, or cancel (invitees notified).
  4. Pending expense and leave requests: decide or cancel now.
  5. Money owed to them (member account due): shown as a warning with a link to pay it in Finance.
  6. Fund calls they own: reassign.
  7. Private channels and DMs: kept as history (nothing deleted); they leave channels.
  8. Last working day (optional): deactivation can be scheduled for that day at 18:00 Dhaka (cron job).
- **Reactivate** restores the account only; it does not undo the handovers.
- **Onboarding (invite):** pick projects and channels to add them to when they accept.

## Phase 2: the project is a hub

- Project page gains: **Money** tab (linked fund, spent and remaining, expense requests for the project, from Finance services; Superadmins and project Leads), **Team availability** on Overview ("2 of 6 off this week", from Leave), **Join voice** for its voice channel, a **Log Book** tab with members' lines that mention the project's card references (`SCR-46`), and "Started from funding call X" when it came from the Fund tracker.
- Finance fund pages link back to their project; the Fund tracker card links to both.

## Phase 3: actions cross modules

- **Warnings where they matter:** inviting someone on leave to a meeting, assigning a card due on a day they are off, or picking a deactivated person, shows a clear note before saving.
- **From chat:** "Create card from message", "Schedule a meeting with these people", "Start a call" on a channel.
- **From meetings:** action items become cards on the project board (with assignee and due date) in one step.
- **From cards:** "Discuss" opens the project channel with the card quoted; the card shows its chat mentions.
- **Approvals in one inbox:** Home's Approvals lists every waiting decision (expenses, leave, fund deadlines, role requests later) with Approve and Decline inline.

## Phase 4: find and follow

- **Search menu** finds projects, cards (by reference and title), meetings, channels, documents, funds and people, each opening its home page.
- **Activity timeline** on each person and project, merged from the history tables that already exist (cards, finance, fund tracker, leave, documents, audit).
- **Dashboard drill-down:** every number on the dashboard opens the filtered list behind it.

## Detailed build plan, end to end

Status on 30 Nov 2026: Phase 1 API done and tested; Phase 1 web part-built and unreviewed (see `HANDOFF.md`, "Current hand-off"). Every phase below follows the same loop: confirm the detail with the owner, a Sonnet agent builds the API side (types, Zod, service functions, routes, api-client http and mock, tests for Member, Admin, Superadmin, project Lead and an outsider), Opus reviews, a Sonnet agent builds the web side (existing components and tokens only), Opus reviews screenshots in Standard light, dark and FUI at 1440x900 and 390x844, then docs (`docs/07-api`, `docs/08-database`, feature plan, CHANGELOG).

### Phase 1 finish (person hub web)

- Review and fix the part-built web screens: profile tabs from `profile.tabs`, Edit profile modal, Offboard sheet (every item skippable, "When" now or a day, result summary, "Deactivates on" banner with Cancel), `PersonLink` with hover card (names only) loaded from `api.people.openableProfiles()`.
- Finish the name sweep: leave requests and calendar, fund tracker owner and team, notifications actor, project team panel, card assignees and comments, meeting organiser and invitees, chat authors and member lists, finance requesters, Log Book team.
- Acceptance: `tests/e2e/specs/person-hub.spec.ts` all green; no visual change to any existing screen apart from names becoming links.

### Phase 2: the project is a hub

API (`apps/api/src/modules/projects`, calling other modules through their service functions):
- `GET /v1/projects/:id/money` (Superadmin only): linked funds (from the Fund tracker approval or Finance `projectId`), award, received, spent, remaining, expense requests for the project with status. Finance adds `fundsForProject(projectId)` and `expenseRequestsForProject(projectId)` to `finance/service.ts`.
- `GET /v1/projects/:id/availability?from&to`: per member, leave days in range (redacted to "On leave" for non-Superadmins), from Leave's service `leaveForPeople(userIds, from, to)`.
- `GET /v1/projects/:id/logbook-mentions?weeks=4`: Log Book lines that contain the project's card references (`KEY-123`), from Log Book's service; readable by project members, Admins and Superadmins.
- Project summary gains `voiceChannelId` (Voice service `channelsForProject`) and `origin: { fundCallId, title } | null` (Fund tracker service).

Web (`apps/web/src/modules/projects`):
- New tabs: Money (Superadmin only), Log Book. Overview gains a "Team this week" strip (who is off, from availability) and a Join voice button for the project's voice channel. Header shows "Started from funding call X" linking to `/fund-tracker/?card=`.
- Finance fund page and the Fund tracker detail panel link back to the project.
- Tests: Superadmin sees Money, Lead does not; availability redaction; mentions only for members.

### Phase 3: actions across modules

**Status: built** (leave warnings, approvals inbox, chat to card, chat to meeting, meeting action items to cards, card to chat).

- **Warnings:** meetings form and card assignee picker call `GET /v1/leave/availability?userIds&from&to` (new, any signed-in user, redacted) and show "Nadia Karim is on leave on Thu 3 Dec" before saving; pickers never offer deactivated people.
- **Chat to card:** message menu "Create card" opens the card form prefilled (title from the first line, description with a link back to the message) for the channel's project; the card stores `sourceMessageId` (migration) and shows "From a message in #channel".
- **Chat to meeting:** channel menu "Schedule a meeting" opens the meeting form with the channel's members and project.
- **Meeting action items to cards:** on a meeting page, each action item has "Make a card" (project board, assignee, due date); bulk "Make cards from all". Items store `cardId` once converted.
- **Card to chat:** "Discuss" posts a card quote to the project channel and opens it; cards list their chat mentions (Chat service `mentionsOfReference(ref)` within the 40-conversation search limit).
- **One approvals inbox:** Home's Approvals panel lists expense requests, leave requests and fund calls closing within 7 days, each with inline Approve and Decline (opening the existing note modals where a note is required).

### Phase 4: find and follow

**Status: built** (search, timelines and Dashboard drill-down). Search and timelines: API, api-client, mock, command menu, Activity tabs on the person and the project; no meeting events yet because meetings have no history table. Drill-down: web, plus `show=all` on `GET /v1/me/meetings` (Admins only); the mapping is in `apps/web/src/modules/dashboards/README.md`.

- **Search:** `GET /v1/search?q=` fan-out to module services (projects, cards by reference and title, meetings, channels the viewer can read, documents, funds for Superadmins, people the viewer can open), at most 8 results per kind, within 50 queries; the command menu groups results by kind with keyboard navigation.
- **Timelines:** `GET /v1/people/:id/timeline` and `GET /v1/projects/:id/timeline` merge existing history tables (card history, finance history, fund tracker history, leave history, documents, audit) into one paged list (cursor by time); shown as an Activity tab.
- **Dashboard drill-down:** every number on `/dashboard/` links to the filtered list behind it (Overdue cards to the board filtered by overdue, Log Book missing to the team Log Book filtered, and so on); add query-parameter filters where a list lacks them.

### Phase 5: polish and tidy

- Split files over 500 lines (`api-client` `meetings.ts`, `people.ts`; `meeting-form-sheet.tsx`).
- Leave restore endpoint so Undo on withdraw keeps the same request.
- Notification kind for fund call handovers.
- Full e2e run; fix only what this plan broke; screenshots of every changed screen.

## Rules kept

Server checks every permission (a link a person cannot open is shown as plain text); nothing is hard-deleted; multi-module writes use one `db.batch()`; sensitive actions audited; files under 500 lines; both themes; no em dashes.

## Build order

Opus plans and reviews; Sonnet writes code, one module at a time, with tests for Member, Admin, Superadmin and an outsider for every new endpoint.

1. Person hub: tabs and the per-tab endpoints (1.1), `PersonLink` and hover card swept across modules (1.2).
2. Superadmin edit profile, notified role change, Offboard flow with scheduled deactivation (1.3).
3. Project hub (Phase 2).
4. Cross-module actions and warnings (Phase 3).
5. Search and timelines (Phase 4).

Each step ships on its own, with screenshots in Standard light, dark and FUI at desktop and phone width.

## Decisions (owner, 30 Nov 2026)

1. **Who opens a profile:** Superadmins, Admins, and the person's project managers (the Leads of any project the person is a member of). Members cannot open colleagues' profiles; a name a viewer cannot open stays plain text. Everyone can open their own.
2. **Offboarding:** every item can be skipped. Skipped cards are left unassigned, skipped requests stay pending for another Superadmin, and the summary lists what was skipped.
3. **Hover cards on names only.** `PersonLink` shows the hover card; projects are plain links (`ProjectLink` without a hover card).
4. **Project Money tab: Superadmins only.**

# API

`apps/api` is a Hono app on Cloudflare Workers, served from the same domain as the web app. This page sets the conventions and lists the planned endpoints per module. Request and response shapes are Zod schemas in `packages/validation`, shared with the web app.

## Conventions

- **Base paths:** `/api/v1/*` for Big Brain, `/api/auth/*` for Better Auth (sign-in, 2FA, sessions), `/ws/*` for WebSockets.
- **Format:** JSON in and out. Field names in `camelCase`. Money as integer poisha (`amountPoisha`), timestamps as Unix milliseconds, calendar dates as `YYYY-MM-DD`.
- **Auth:** session cookie (`HttpOnly`, `Secure`, `SameSite=Lax`). State-changing requests must come from the app's own origin (checked with the `Origin` header).
- **Permissions:** checked on the server for every request. A route lists its minimum level (Member, Admin, Superadmin) and whether project membership is required.
- **Lists:** cursor pagination with `?cursor=` and `?limit=` (default 50, max 100). Responses return `{ items, nextCursor }`.
- **Soft delete:** `DELETE` sets `deletedAt`. Restoring is `POST .../restore`.
- **Files:** `POST /api/v1/files/upload-url` returns a signed R2 upload URL; `POST /api/v1/files/:id/confirm` records it; `GET /api/v1/files/:id/url` returns a short-lived download URL after an access check.

### Errors

```json
{ "error": { "code": "forbidden", "message": "Only Superadmins can change roles.", "details": {} } }
```

| HTTP | `code` | When |
| --- | --- | --- |
| 400 | `invalid_input` | Validation failed; `details` lists the fields |
| 401 | `unauthenticated` | No valid session |
| 403 | `forbidden` | Signed in but not allowed |
| 403 | `two_factor_required` | Admin or Superadmin without 2FA set up |
| 403 | `password_change_required` | Signed in with a temporary password |
| 404 | `not_found` | Missing, or exists but the user may not know it does |
| 409 | `conflict` | For example a closed month or a duplicate Log Book entry |
| 429 | `rate_limited` | Too many attempts |

## Endpoints

Levels: **M** Member, **A** Admin, **S** Superadmin. **P** = project member (Admins and Superadmins always pass).

### Accounts & Security

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/me` | M | Current user, role, level, 2FA status, pending prompts (2FA reminder, missing Log Book weeks) |
| PATCH | `/api/v1/me` | M | Update own profile |
| GET | `/api/v1/me/sessions` | M | Active sessions |
| DELETE | `/api/v1/me/sessions/:id` | M | Log out a device |
| POST | `/api/v1/invites` | S | Invite a person |
| GET | `/api/v1/invites` | S | Pending invites |
| DELETE | `/api/v1/invites/:id` | S | Revoke an invite |
| POST | `/api/v1/invites/accept` | public | Finish setup from the email link |
| POST | `/api/v1/password-reset-requests` | public | Ask a Superadmin for a reset |
| POST | `/api/v1/password-reset-requests/:id/issue` | S | Generate and email a temporary password |
| POST | `/api/v1/users/:id/reset-2fa` | S | Clear someone's 2FA |
| POST | `/api/v1/users/:id/deactivate` | S | Deactivate and revoke all sessions |
| POST | `/api/v1/users/:id/sessions/revoke` | S | Force logout |

Sign-in, sign-out, forgot-password email, TOTP and email-code 2FA, and recovery codes use Better Auth's routes under `/api/auth/*`.

### Roles & People

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/users` | M | People directory (name, role, colour) |
| GET | `/api/v1/users/:id` | M | Profile |
| PATCH | `/api/v1/users/:id/role` | S | Change role and permission level |
| GET | `/api/v1/roles` | M | Roles with colours |
| POST | `/api/v1/roles` | S | Create a role |
| PATCH | `/api/v1/roles/:id` | S | Rename or recolour |

### Projects

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/projects?entity=&status=&q=` | M | Projects the user can see (Members: their own). `status` is `active` (default), `archived` or `all` |
| POST | `/api/v1/projects` | A | Create (also creates its chat channel and first board). The creator becomes Overseer unless they are the Lead |
| GET / PATCH | `/api/v1/projects/:id` | P / Lead, Overseer, A | Read / edit name, description, entities. A Member outside the project gets `forbidden` |
| POST | `/api/v1/projects/:id/archive`, `/restore` | Lead, Overseer, A | Archive (board becomes read-only) and restore |
| GET / POST | `/api/v1/projects/:id/members` | P / Lead, Overseer, A | Members and project roles (`lead`, `member`, `overseer`) |
| PATCH / DELETE | `/api/v1/projects/:id/members/:personId` | Lead, Overseer, A | Change project role or remove. Exactly one Overseer and at least one Lead |
| GET | `/api/v1/projects/:id/activity` | P | Project activity feed, newest first |
| GET / POST | `/api/v1/projects/:id/boards` | P | Boards |
| GET | `/api/v1/boards/:id` | P | Board with lists (lanes), open cards and labels |
| POST / PATCH | `/api/v1/boards/:id/lists`, `/api/v1/lists/:id` | P | Add a list; rename or set its card limit (`wipLimit`) |
| POST | `/api/v1/lists/:id/move` | P | Reorder lists (`index`) |
| POST | `/api/v1/lists/:id/cards` | P | Add a card (gets the next reference, such as `SCR-46`) |
| GET / PATCH / DELETE | `/api/v1/cards/:idOrRef` | P | Card detail (id or reference); edit title, description, dates, labels, assignees; archive |
| POST | `/api/v1/cards/:id/move`, `/restore` | P | Move (`listId`, `position` counted without the card) and restore |
| POST / DELETE | `/api/v1/cards/:id/watchers`, `/attachments` | P | Watch and unwatch; record an uploaded file |
| POST | `/api/v1/cards/:id/checklists` | P | Add a checklist item |
| PATCH / DELETE | `/api/v1/checklist-items/:id` | P | Edit, tick, reorder (`position`) or remove a checklist item |
| GET / POST | `/api/v1/cards/:id/comments` | P | Comments; mentions are `@FirstName` of project members |
| PATCH | `/api/v1/cards/:id/comments/:commentId` | Author | Edit own comment |
| GET | `/api/v1/cards/:id/activity` | P | Card history (also returned inside the card detail) |
| GET | `/api/v1/projects/:id/files` | P | Everything shared on cards and in the project channel |

### Meetings

No RSVP (feature plan): invitees are told by email and a message from the organizer, and the organizer records attendance. Repeating meetings store a rule (`frequency` daily, weekly or monthly, `interval`, and `until` or `count`); lists expand it into occurrences for up to 8 weeks either side of now. An occurrence id is `<series id>__YYYY-MM-DD` (Dhaka day); it is stored as its own meeting the first time it is changed or gets notes. `scope` is `this` (default) or `following`.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/me/meetings?range=&from=&to=&entity=` | M | Meetings I am invited to or organize. `range` is `upcoming` (default), `past` or `week`; `from` and `to` (ISO) override it |
| GET | `/api/v1/projects/:id/meetings?range=&from=&to=` | P | Every meeting of the project, invited or not |
| GET | `/api/v1/meetings/:id` | Invitee, P, A | One meeting or occurrence, with notes, action items and the viewer's permissions. A series id opens its next occurrence |
| POST | `/api/v1/projects/:id/meetings` | Lead, Overseer, A | Create, with optional `recurrence` (notifies invitees) |
| POST | `/api/v1/meetings` | A | Create a meeting outside any project (a town hall) |
| PATCH | `/api/v1/meetings/:id?scope=` | Organizer, Lead, Overseer, A | Change this meeting, or this and following occurrences; a new `recurrence` (or `null` to stop repeating) applies with `following` (notifies invitees) |
| POST | `/api/v1/meetings/:id/cancel` | Organizer, Lead, Overseer, A | Body `{ reason?, scope? }`. Cancel this meeting, or this and following (notifies invitees) |
| PUT | `/api/v1/meetings/:id/notes` | Organizer, Lead, Overseer, A | Meeting notes; invitees and project members read them |
| POST | `/api/v1/meetings/:id/action-items` | Organizer, Lead, Overseer, A | Add an action item (text, assignee from the invitees, due date) |
| PATCH | `/api/v1/meetings/:id/action-items/:itemId` | Organizer, Lead, Overseer, A; assignee for `done` only | Change or check off an action item |
| DELETE / POST | `/api/v1/meetings/:id/action-items/:itemId`, `.../restore` | Organizer, Lead, Overseer, A | Remove (soft delete) and restore |
| PUT | `/api/v1/meetings/:id/attendance` | Organizer, Lead, Overseer, A | Body `{ attendedIds }`, once the meeting has started; others are marked absent |
| GET | `/api/v1/me/meetings/options` | M | For the create form: projects the user may call meetings for, whether they may create outside a project, people who can be invited |
| POST | `/api/v1/meetings/busy` | Lead, Overseer, A | Body `{ personIds, start, end, excludeMeetingId? }`. Invitees with a clashing meeting; the other meeting's title only when the caller may see it |

### Chat

"Member of conversation" includes Admins and Superadmins for project channels and public channels. Private channels and DMs are open only to their members; Superadmins reach them only through the audited export.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/conversations` | M | Sidebar: channels and DMs with unread counts |
| GET | `/api/v1/conversations/unread-count` | M | `{ count }`: unread messages across all conversations, for the nav badge |
| POST | `/api/v1/conversations` | M (DM), A (channel) | Start a DM or create a channel |
| PATCH | `/api/v1/conversations/:id` | A | Rename, change visibility, archive |
| POST / DELETE | `/api/v1/conversations/:id/members` | A, or self for public channels | Join, leave, add |
| GET | `/api/v1/conversations/:id/messages` | Member of conversation | History (paged), threads |
| GET | `/api/v1/conversations/:id/search?q=` | Member of conversation | Search within a conversation |
| POST | `/api/v1/conversations/:id/read` | Member of conversation | Mark read |
| GET / POST / DELETE | `/api/v1/me/saved-messages` | M | Saved messages |
| POST | `/api/v1/conversations/:id/export` | S | Audited export |
| GET (upgrade) | `/ws/conversations/:id` | Member of conversation | Live send, edit, delete, react, pin, typing |

### Log Book

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/me/logbook` | M | My weeks with status |
| GET | `/api/v1/me/logbook/missing` | M | Past weeks not logged, oldest first (`{ weekId, start, end }[]`); empty for the CEO. Drives the sign-in modal |
| GET | `/api/v1/me/logbook/:weekStartOn` | M | One week of my log: lines, status, submitted time, edit count |
| PUT | `/api/v1/me/logbook/:weekStartOn` | M | Save draft or submit (a submission after Thursday 23:59 Dhaka is Late) |
| GET | `/api/v1/me/logbook/:weekStartOn/suggestions` | M | Bullets from cards moved to Done that week |
| GET | `/api/v1/me/logbook/:weekStartOn/history` | M | Versions of my entry for that week |
| GET | `/api/v1/logbook/grid?entity=&weeks=` | A | People by weeks (6 or 10): submitted, late, missing, exempt |
| POST | `/api/v1/logbook/reminders` | S | Email everyone in an entity who has missing weeks; returns the count |
| GET | `/api/v1/users/:id/logbook` | A, or self | A person's Log Book |
| GET | `/api/v1/users/:id/logbook/:weekStartOn` | A, or self | One week of a person's log |
| GET | `/api/v1/users/:id/logbook/:weekStartOn/history` | A, or writer | Edit history for that week |

### Finance

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/finance/overview` | S | All funds combined, by month, by fund, by budget head |
| GET / POST | `/api/v1/funds` | S | List and create funds |
| GET / PATCH | `/api/v1/funds/:id` | S | Fund sheet and settings |
| POST / PATCH | `/api/v1/funds/:id/budget-heads`, `/api/v1/budget-heads/:id` | S | Budget heads |
| POST / PATCH / DELETE | `/api/v1/funds/:id/transactions`, `/api/v1/transactions/:id` | S | Income and expenses |
| GET | `/api/v1/transactions/:id/history` | S | Change history |
| POST | `/api/v1/finance/months/:month/close`, `/reopen` | S | Close or reopen a month |
| GET | `/api/v1/funds/:id/export?format=xlsx` | S | Data for Excel or PDF export (file built in the browser) |
| GET / POST | `/api/v1/me/expense-requests` | M | My requests |
| GET | `/api/v1/expense-requests?status=` | S | All requests |
| POST | `/api/v1/expense-requests/:id/approve`, `/reject`, `/mark-paid` | S | Decide and pay |
| GET | `/api/v1/me/salary` | M | My salary history and payment status |
| GET / POST | `/api/v1/users/:id/salaries` | S | Set salary |
| POST | `/api/v1/salary-payments` | S | Record payments (creates payslip drafts) |

### Document Hub

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/document-types` | A | Types and templates |
| POST | `/api/v1/documents` | A | Create a draft with prefilled data |
| GET | `/api/v1/documents?userId=&type=` | A | All documents |
| GET | `/api/v1/me/documents` | M | My documents |
| POST | `/api/v1/documents/:id/issue` | A | Confirm uploaded PDF, store hash, assign reference number, lock |
| POST | `/api/v1/documents/:id/revise` | A | Start a corrected revision |
| GET | `/api/v1/verify/:token` | public | Verification page data for the QR code |
| GET / POST | `/api/v1/users/:id/files` | A, or self to read | Uploaded personal files |

### Dashboards

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/me/home` | M | Home for the signed-in person (`HomeSummary`): my cards overdue or due within 7 days, this week's Log Book state and missing weeks (null for the CEO), my meetings today and in the next 7 days, unread notification count; approvals waiting (count, total, oldest three) for Superadmins, null for others |
| GET | `/api/v1/dashboard?entity=` (`all`, `solutions` or `lab`) | A | `EntityDashboard`: stats, active projects with status, Lead and Overseer, overdue cards, Log Book grid for the last 6 weeks (CEO never listed), meetings in the next 7 days, team; `finance` (funds with budget heads), `approvals` and `recentDocuments` are filled for Superadmins and null for Admins. Unknown `entity` is `invalid_input` |

### Notifications

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/me/notifications?filter=&cursor=&limit=` | M | Notification center, newest first, as `{ items, nextCursor, total }`. `filter`: `unread`, `mentions` (@mentions), `approvals` (expense request submitted, approved, rejected, paid), `logbook` (missing-week reminders); none means all. `limit` 1 to 100, default 20 |
| GET | `/api/v1/me/notifications/unread-count` | M | `{ count }` for the bell badge |
| POST | `/api/v1/me/notifications/read` | M | Mark read: `{ ids: [...] }` or `{ all: true }` |
| POST | `/api/v1/me/notifications/unread` | M | Mark unread again (Undo after Mark all read): `{ ids: [...] }` |
| POST / DELETE | `/api/v1/me/push-subscriptions` | M | Register or remove a browser |
| PUT | `/api/v1/me/notification-settings` | M | Quiet hours |
| GET | `/api/v1/push/public-key` | M | VAPID public key |

### Shared

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| POST | `/api/v1/files/upload-url` | M | Signed upload URL |
| POST | `/api/v1/files/:id/confirm` | M | Record an uploaded file |
| GET | `/api/v1/files/:id/url` | Depends on what the file is attached to | Signed download URL |
| GET | `/api/v1/trash` | A | Soft-deleted items |
| POST | `/api/v1/trash/:type/:id/restore` | A | Restore |
| GET | `/api/v1/audit-log` | S | Audit log |

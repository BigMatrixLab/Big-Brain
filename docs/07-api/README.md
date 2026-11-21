# API

`apps/api` is a Hono app on Cloudflare Workers, served from the same domain as the web app. **The API is implemented**: every route below not marked *Planned* exists in `apps/api/src/modules/*` and has tests in `apps/api/test`. This page sets the conventions and lists the endpoints per module, and it matches what `packages/api-client` calls (one file per module in `src/modules/*.ts`; each `http*Api` sets the method and path). Request and response shapes are the types in `packages/types`, validated with Zod schemas in `packages/validation` that the API and the web app share.

## Conventions

- **Base paths:** `/api/v1/*` for Big Brain, `/api/auth/*` for sign-in, 2FA and password routes (built in-house, decision 0011), `/ws/*` for WebSockets. Two groups are not for the web app: `/api/internal/jobs/:name` (cron only) and `/api/dev/mail` (development only), listed under Shared.
- **Client base URL:** `NEXT_PUBLIC_API_URL` is the app origin plus `/api`, for example `https://brain.example.com/api`. The client writes paths relative to it: `/v1/me` is `/api/v1/me` and `/auth/sign-in` is `/api/auth/sign-in`. WebSockets open at the origin, so `/ws/conversations/:id` stays `/ws/conversations/:id`. Paths in the tables below are full paths.
- **Format:** JSON in and out. Field names in `camelCase`. Money as integer poisha (`amountPoisha`). Timestamps as UTC ISO 8601 strings (`2026-11-20T04:00:00.000Z`); the database stores Unix milliseconds. Calendar dates as `YYYY-MM-DD` (Dhaka day), months as `YYYY-MM`.
- **Auth:** session cookie (`HttpOnly`, `Secure`, `SameSite=Lax`). State-changing requests must come from the app's own origin (checked with the `Origin` header).
- **Permissions:** checked on the server for every request. A route lists its minimum level (Member, Admin, Superadmin) and whether project membership is required.
- **Lists:** routes marked *paged* take `?cursor=` and `?limit=` (default 50, max 100) and return `{ items, nextCursor }`. Other lists are short and bounded (roles, a person's sessions, a project's lanes) and return a plain JSON array.
- **Soft delete:** nothing is hard-deleted. `DELETE` sets `deletedAt` and `deletedBy`. Restoring is `POST .../restore`. Finance records are voided instead (`POST .../void`), and issued documents are revoked (`POST .../revoke`).
- **Audit:** rows marked *audited* write to `audit_log` in the same `db.batch()` as the change. Audited reads (finance records, someone else's documents) write one row per request.
- **Tokens stay out of paths:** invite and reset tokens travel in the JSON body, never in the URL, so they never reach request logs.
- **Files:** `POST /api/v1/files/upload-url` creates a file row and returns a signed upload URL on the Worker itself (valid 10 minutes); the client `PUT`s the bytes to it, and `POST /api/v1/files/:id/confirm` checks they arrived. `GET /api/v1/files/:id/url` returns a download URL (valid 5 minutes) after an access check by the module that owns the file. The signature is HMAC-SHA256 with `AUTH_SECRET` (decision 0012). Card attachments and expense and fund receipts take a `fileId` from this flow (or only a name, size and type, which records a file row with no bytes). Chat and My documents return the upload URL from their own route; see the notes on those routes.
- **Planned:** rows marked *planned* are part of the design but are not built and not called by `packages/api-client` yet.

### Errors

```json
{ "error": { "code": "forbidden", "message": "Only Superadmins can change roles.", "details": {} } }
```

| HTTP | `code` | When |
| --- | --- | --- |
| 400 | `invalid_input` | Validation failed; `details` maps each field to its message, for example `{ "next": "Use at least 12 characters." }` |
| 401 | `unauthenticated` | No valid session |
| 403 | `forbidden` | Signed in but not allowed |
| 403 | `two_factor_required` | Admin or Superadmin without 2FA set up |
| 403 | `password_change_required` | Signed in with a temporary password |
| 404 | `not_found` | Missing, or exists but the user may not know it does |
| 409 | `conflict` | For example a closed month or a duplicate Log Book entry |
| 429 | `rate_limited` | Too many attempts |

## Endpoints

Levels: **M** Member, **A** Admin, **S** Superadmin. **P** = project member (Admins and Superadmins always pass). **public** = no session needed.

### Sign-in, password and 2FA

Client module: `auth`. These routes own every password and 2FA write. The Worker implements them itself with Web Crypto (PBKDF2 hasher, decision 0003; sessions, TOTP and recovery codes, decision 0011) and answers in the shapes of `packages/types/src/auth.ts`. Sign-in is rate limited per account and per IP.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/auth/session` | public | `{ signedIn }` for this browser |
| POST | `/api/auth/sign-in` | public | Body `{ email, password }`. Returns `{ next, methods? }`: `done`, `two_factor` (with the person's methods, authenticator first) or `change_password` (temporary password). Wrong passwords give `invalid_input` with `details.attemptsLeft`; five in a row lock the account for 15 minutes (`rate_limited`) |
| POST | `/api/auth/two-factor/verify` | Pending sign-in | Body `{ code, method, rememberDevice? }`; `method` is `app`, `email` or `recovery`. Finishes the sign-in. Wrong codes give `details.attemptsLeft` |
| POST | `/api/auth/two-factor/send-email-code` | Pending sign-in | Emails a code. Returns `{ sentTo, resendInSeconds }` (masked address) |
| POST | `/api/auth/sign-out` | M | Ends this session |
| POST | `/api/auth/forgot-password` | public | Body `{ email }`. Same answer whether or not the account exists |
| POST | `/api/auth/reset-password/check` | public | Body `{ token }`. `{ email }` (masked) when the link still works, `not_found` otherwise |
| POST | `/api/auth/reset-password` | public | Body `{ token, password }`. Sets the new password and ends every session. *Audited* |
| POST | `/api/auth/change-password` | M, or pending temporary-password sign-in | Body `{ current?, next }`. Without `current`: finishes a temporary-password sign-in. With it: changes your own password from Settings. Field problems come back in `details.current` or `details.next`. *Audited* |
| POST | `/api/auth/two-factor/setup` | M | Starts authenticator setup: `{ secret, otpauthUrl }` |
| POST | `/api/auth/two-factor/confirm` | M | Body `{ code }`. Turns 2FA on and returns `{ recoveryCodes }` (ten, shown once) |
| POST | `/api/auth/two-factor/recovery-codes` | M, 2FA on | Ten new recovery codes as `{ codes }`; the old ones stop working. `conflict` without 2FA. *Audited* |

### Accounts & Security

Client module: `people` (own profile, settings and sessions; Superadmin account work) and `auth` (invites). The app's own settings live under `/api/v1/me/*`. They never change a password or 2FA; `GET /api/v1/me/security` only reads the summary.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/me` | M | Current user, role, level, 2FA status, pending prompts (2FA reminder, missing Log Book weeks) |
| PATCH | `/api/v1/me` | M | Update own profile: `name`, `phone`, `title`. Email, role and level are not editable here |
| POST | `/api/v1/me/avatar/upload-url` | M | Body `{ type, size }` (PNG, JPG or WebP up to 2 MB). Returns `{ uploadUrl, fileId }`, a short-lived signed R2 URL |
| PUT / DELETE | `/api/v1/me/avatar` | M | Body `{ fileId }` points the profile at the uploaded photo; `DELETE` removes the photo from the profile (the file row is kept) |
| GET / PUT | `/api/v1/me/appearance` | M | `{ theme, mode, sounds }` (decision 0008) |
| GET | `/api/v1/me/security` | M | Read only: `{ twoFactorEnabled, twoFactorRequired, methods, recoveryCodesLeft, passwordChangedAt }` for Settings |
| GET | `/api/v1/me/sessions` | M | Own active sessions, this one first |
| POST | `/api/v1/me/sessions/revoke-others` | M | Signs out every own session except this one. Returns `{ ended }` |
| DELETE | `/api/v1/sessions/:id` | M (own), S (anyone's) | Signs out one session. *Audited* when it is someone else's |
| GET | `/api/v1/users/:id/sessions` | S | Someone's active sessions |
| POST | `/api/v1/users/:id/sessions/revoke` | S | Force logout: ends every session of that person. Returns `{ ended }`. *Audited* |
| POST | `/api/v1/invites` | S | Body `{ name, email, roleId, level, entityIds, sendEmail? }`. Creates the account as Invited and emails a one-time setup link. `sendEmail: false` holds the email so an offer or appointment letter can be issued first; the resend then sends it. Returns the account. *Audited* |
| GET | `/api/v1/invites` | S | Pending invites. *Planned*: the client lists them with `GET /api/v1/users?status=invited` |
| POST | `/api/v1/invites/:id/resend` | S | Sends a fresh link; the old one stops working. The email names each issued offer or appointment letter with its reference and links to Settings, Documents. *Audited* |
| DELETE | `/api/v1/invites/:id` | S | Withdraws an invite that was not accepted yet (Undo after inviting). Soft: sets `revokedAt`. *Audited* |
| POST | `/api/v1/invites/check` | public | Body `{ token }`. The invite (name, email, role, entities, level, expiry), or `not_found` with `details.reason` `unknown`, `expired` or `used` |
| POST | `/api/v1/invites/accept` | public | Body `{ token, password, profile }`. Sets the password and profile and signs the person in |
| POST | `/api/v1/password-reset-requests` | public | Ask a Superadmin for a reset. *Planned* |
| POST | `/api/v1/password-reset-requests/:id/issue` | S | Generate and email a temporary password for a request. *Planned*; the client uses `POST /api/v1/users/:id/reset-password`. *Audited* |
| POST | `/api/v1/users/:id/reset-password` | S | Emails a one-time temporary password that works once and expires after 24 hours. The Superadmin never sees it. Returns `{ emailedTo }`. *Audited* |
| POST | `/api/v1/users/:id/reset-2fa` | S | Clears someone's 2FA and recovery codes. *Audited* |
| POST | `/api/v1/users/:id/deactivate` | S | Deactivates (never deletes) and revokes all sessions. The last active Superadmin cannot be deactivated. *Audited* |
| POST | `/api/v1/users/:id/reactivate` | S | Reactivates; the person returns to Active, or to Invited if they never signed in. *Audited* |

### Roles & People

Client module: `people`. `/api/v1/people` is the directory every signed-in person reads; `/api/v1/users` is the account view with email, status and sessions.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/people` | M | People directory (name, role, colour, entities) for pickers and profiles |
| GET | `/api/v1/people/:id` | M | One person's profile |
| GET | `/api/v1/entities` | M | Solutions and Lab |
| GET | `/api/v1/users?q=&roleId=&level=&entityId=&status=` | A | Accounts with email, level, status and 2FA state |
| GET | `/api/v1/users/:id` | A | One account |
| PATCH | `/api/v1/users/:id/role` | S | Body `{ roleId }` or `{ level }`. Change role or permission level. The last active Superadmin cannot lose that level. *Audited* |
| PATCH | `/api/v1/users/:id/entities` | S | Body `{ entityIds }`. Which entities the person belongs to. *Audited* |
| GET | `/api/v1/roles` | M | Roles with colours and how many people hold each |
| POST | `/api/v1/roles` | S | Body `{ name, color, defaultLevel }`. Create a role. *Audited* |
| PATCH | `/api/v1/roles/:id` | S | Rename, recolour or change the default level. *Audited* |

### Projects

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/projects?entity=&status=&q=` | M | *Paged.* Projects the user can see (Members: their own). `status` is `active` (default), `archived` or `all` |
| POST | `/api/v1/projects` | A | Create (also creates its chat channel and first board). The creator becomes Overseer unless they are the Lead |
| GET / PATCH | `/api/v1/projects/:id` | P / Lead, Overseer, A | Read / edit name, description, entities. A Member outside the project gets `forbidden` |
| POST | `/api/v1/projects/:id/archive`, `/restore` | Lead, Overseer, A | Archive (board becomes read-only) and restore |
| GET / POST | `/api/v1/projects/:id/members` | P / Lead, Overseer, A | Members and project roles (`lead`, `member`, `overseer`). `POST` body `{ personId, role }` |
| PATCH / DELETE | `/api/v1/projects/:id/members/:personId` | Lead, Overseer, A | Change project role or remove. Exactly one Overseer and at least one Lead |
| GET | `/api/v1/projects/:id/activity` | P | *Paged.* Project activity feed, newest first |
| GET / POST | `/api/v1/projects/:id/boards` | P | Boards. *Planned* |
| GET | `/api/v1/boards/:id` | P | Board with lists (lanes), open cards and labels |
| POST / PATCH | `/api/v1/boards/:id/lists`, `/api/v1/lists/:id` | P | Add a list; rename or set its card limit (`wipLimit`) |
| POST | `/api/v1/lists/:id/move` | P | Reorder lists (`index`). Returns the board's lists in order as `{ items }` |
| POST | `/api/v1/lists/:id/cards` | P | Body `{ boardId, title }`. Add a card (gets the next reference, such as `SCR-46`) |
| GET / PATCH / DELETE | `/api/v1/cards/:idOrRef` | P | Card detail (id or reference); edit title, description, dates, labels, assignees; archive (soft) |
| POST | `/api/v1/cards/:id/move`, `/restore` | P | Move (`listId`, `position` counted without the card) and restore |
| POST / DELETE | `/api/v1/cards/:id/watchers` | P | Watch and unwatch |
| POST | `/api/v1/cards/:id/attachments` | P | Body `{ fileId }` of a file uploaded with `ownerModule` `card` (name, size and type come from the stored record), or `{ name, sizeBytes, mimeType }` alone. Returns the card detail |
| POST | `/api/v1/cards/:id/checklists` | P | Add a checklist item |
| PATCH / DELETE | `/api/v1/checklist-items/:id` | P | Edit, tick, reorder (`position`) or remove (soft) a checklist item |
| GET / POST | `/api/v1/cards/:id/comments` | P | Comments; mentions are `@FirstName` of project members. `GET` is *planned*: comments come inside the card detail |
| PATCH | `/api/v1/cards/:id/comments/:commentId` | Author | Edit own comment |
| GET | `/api/v1/cards/:id/activity` | P | Card history. *Planned*: also returned inside the card detail |
| GET | `/api/v1/projects/:id/files` | P | *Paged.* Everything shared on cards and in the project channel |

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
| POST | `/api/v1/meetings/:id/cancel` | Organizer, Lead, Overseer, A | Body `{ reason?, scope? }`. Cancel this meeting, or this and following (notifies invitees). It stays on record |
| PUT | `/api/v1/meetings/:id/notes` | Organizer, Lead, Overseer, A | Body `{ text }`. Meeting notes; invitees and project members read them |
| POST | `/api/v1/meetings/:id/action-items` | Organizer, Lead, Overseer, A | Add an action item (text, assignee from the invitees, due date) |
| PATCH | `/api/v1/meetings/:id/action-items/:itemId` | Organizer, Lead, Overseer, A; assignee for `done` only | Change or check off an action item |
| DELETE / POST | `/api/v1/meetings/:id/action-items/:itemId`, `.../restore` | Organizer, Lead, Overseer, A | Remove (soft delete) and restore |
| PUT | `/api/v1/meetings/:id/attendance` | Organizer, Lead, Overseer, A | Body `{ attendedIds }`, once the meeting has started; others are marked absent |
| GET | `/api/v1/me/meetings/options` | M | For the create form: projects the user may call meetings for, whether they may create outside a project, people who can be invited |
| POST | `/api/v1/meetings/busy` | Lead, Overseer, A | Body `{ personIds, start, end, excludeMeetingId? }`. Invitees with a clashing meeting; the other meeting's title only when the caller may see it |

### Chat

Client module: `chat`. "Member of conversation" includes Admins and Superadmins for project channels and company (public) channels. Private channels and DMs are open only to their members; Superadmins reach them only through the audited export. Conversation kinds are `project`, `company`, `private` and `dm` (a DM has 2 to 9 people).

Messages live in each conversation's Durable Object (decision 0006). Writes go through the REST routes below; the Worker checks access in D1, forwards the write to the conversation's Durable Object, and the Durable Object broadcasts the change to open sockets. A message id starts with its conversation id (`<conversationId>.<ulid>`), so the `/api/v1/messages/:id` routes reach the right Durable Object without a lookup.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/conversations` | M | Sidebar: conversations grouped as projects, company, private and direct, with unread counts, and whether the viewer may create channels |
| GET | `/api/v1/conversations/unread-count` | M | `{ count }`: unread messages across all conversations, for the nav badge. Muted ones do not count |
| GET | `/api/v1/conversations/people` | M | People the viewer can start a DM with, with presence |
| GET | `/api/v1/conversations/search?q=` | M | Search every conversation the viewer may read, newest first, up to 50 hits. At least 2 characters. The Worker asks each conversation's Durable Object, so it searches the 40 most recently active conversations to stay under 50 subrequests |
| POST | `/api/v1/conversations` | M (DM), A (channel) | Body `{ kind: "dm", personIds }` opens the DM with these people, creating it when it does not exist. Body `{ kind: "channel", name, topic?, private, memberIds }` creates a channel |
| GET | `/api/v1/conversations/:id` | Member of conversation | One conversation with its members, pinned count, last-read time and the viewer's settings |
| PATCH | `/api/v1/conversations/:id` | A | Rename, change topic. *Planned* |
| POST | `/api/v1/conversations/:id/archive`, `.../restore` | S, who can read it | Company and private channels only: archived ones are read-only (no posts, reactions or pins) and stay readable and searchable; nothing is deleted. Project channels follow their project (400); DMs never archive (400). Audited (`chat.channel_archived`, `chat.channel_restored`) and leaves a system line. Repeating it returns the channel unchanged. `ChannelSummary.canArchive` says whether the viewer may |
| PATCH | `/api/v1/conversations/:id/me` | Member of conversation | The viewer's own settings: `{ muted }` or `{ clearClutter }` |
| POST / DELETE | `/api/v1/conversations/:id/members` | A, or self for company channels | Join, leave, add. *Planned* |
| GET | `/api/v1/conversations/:id/messages?before=` | Member of conversation | *Paged* backwards: the newest page first; pass the page's `nextCursor` as `before` for older ones. Items are oldest first |
| POST | `/api/v1/conversations/:id/messages` | Member of conversation, may post | Body `{ text, attachments?, threadRootId?, alsoInChannel?, clientId? }`. Up to 4,000 characters. A repeated `clientId` returns the first message instead of posting twice. When the message has attachments the response also carries `uploads`: `{ fileId, uploadUrl }[]` in the order sent, one signed URL per attachment to `PUT` the bytes to |
| GET | `/api/v1/conversations/:id/search?q=` | Member of conversation | Search within one conversation |
| GET | `/api/v1/conversations/:id/pins` | Member of conversation | Pinned messages, newest first |
| POST | `/api/v1/conversations/:id/read` | Member of conversation | Mark read |
| PATCH | `/api/v1/messages/:id` | Author | Body `{ text }`. Edit own message; the old text goes to `message_edits` |
| DELETE / POST | `/api/v1/messages/:id`, `.../restore` | Author | Soft delete (shows as "Message deleted", kept in history) and Undo |
| POST | `/api/v1/messages/:id/reactions` | Member of conversation | Body `{ emoji }`. Adds the viewer's reaction, or removes it when it is already there |
| GET | `/api/v1/messages/:id/thread` | Member of conversation | Thread root, replies and the conversation summary |
| POST / DELETE | `/api/v1/messages/:id/pin` | Member of conversation, may post | Pin and unpin |
| GET / POST / DELETE | `/api/v1/me/saved-messages` | M | Saved messages. *Planned* |
| POST | `/api/v1/conversations/:id/export` | S | Export of any conversation, private ones included. *Audited*. *Planned* |
| GET (upgrade) | `/ws/conversations/:id` | Member of conversation | Live events: `message`, `message_updated` (edit, delete, reaction, pin) and `typing`. The client reconnects with backoff from 1 to 30 seconds |

### Log Book

`:weekStartOn` is the week's Sunday (Dhaka) as `YYYY-MM-DD`, or `current` for this week.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/me/logbook?count=` | M | My weeks with status, newest first, this week included; `count` weeks back |
| GET | `/api/v1/me/logbook/missing` | M | Past weeks not logged, oldest first (`{ weekId, start, end }[]`); empty for the CEO. Drives the sign-in modal |
| GET | `/api/v1/me/logbook/:weekStartOn` | M | One week of my log: lines, status, submitted time, edit count |
| PUT | `/api/v1/me/logbook/:weekStartOn` | M | Body `{ lines, submit }`. Save draft (`submit: false`) or submit (a submission after Thursday 23:59 Dhaka is Late). After submission a save is kept as an edit in the history |
| GET | `/api/v1/me/logbook/:weekStartOn/suggestions` | M | Bullets from cards moved to Done that week |
| GET | `/api/v1/me/logbook/:weekStartOn/history` | M | Versions of my entry for that week |
| GET | `/api/v1/logbook/grid?entity=&weeks=` | A | People by weeks (6 or 10): submitted, late, missing, exempt |
| POST | `/api/v1/logbook/reminders` | S | Body `{ entity? }`. Email everyone in an entity who has missing weeks; returns `{ sent }` |
| GET | `/api/v1/users/:id/logbook?count=` | A, or self | A person's Log Book |
| GET | `/api/v1/users/:id/logbook/:weekStartOn` | A, or self | One week of a person's log |
| GET | `/api/v1/users/:id/logbook/:weekStartOn/history` | A, or writer | Edit history for that week |

### Finance

Client module: `finance`. Finance records are never deleted or silently overwritten: an edit keeps the old and new values in `transaction_history`, and a mistaken transaction is voided. Every Superadmin read of fund or request data is *audited* (`finance.record_viewed`). Salaries are never written to logs.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/finance/overview?entity=&tag=&status=` | S | The funding portfolio (the owner's Overview sheet). Filters: `entity` (`all`, `solutions`, `lab`), `tag` (`all`, `lab_grant`, `company_fund`; a fund with both tags matches either) and `status` (`all`, `active`, `planned`, `closed`, the shown status); `funds`, `months`, `byHead` and the portfolio follow all three. `keyFigures`: total award, total spent (approved expenses only), remaining (award minus spent), `burnRateBasisPoints`, `activeProjects`, and `pendingApprovals` = pending expense rows in the listed funds plus pending expense requests (requests have no fund until paid, so they follow `entity` only). `portfolio.rows`: one per fund with PI, RAs, start and end, award, spent, pending, remaining and `burnedBasisPoints`, plus `portfolio.total`. `categories`: categories as rows (RA salary, Equipment, Data collection, Transportation, Others first, then others in use, matched by name), `byFund` amounts in the order of `categories.funds`, `totalPoisha`, `shareBasisPoints` of all spending, and `totalsByFund`. Also received, balance, this and last month and the last six months with their status. Integer poisha, shares in basis points. At most 14 D1 queries. `invalid_input` on an unknown filter. *Audited* |
| GET | `/api/v1/funds?entity=` | S | Funds with their header (`code`, `tags`, `status`, `effectiveStatus`, `pi`, `piName`, `ras`, `awardId`, `project`), categories and totals. *Audited* |
| POST | `/api/v1/funds` | S | Body `{ name, code, tags, entityId, type, source, totalPoisha, startsOn, endsOn, status, projectId?, piUserId?, piName?, raIds?, awardId?, categories? }`. Creates a fund (201). A Lab grant without `categories` gets RA salary, Equipment, Data collection, Transportation and Others. `conflict` when the code is taken. History and audit (`finance.fund_created`) in the same batch |
| GET | `/api/v1/funds/:id` | S | Fund sheet: `fund`, `summary` (award, spent, remaining, `utilisationBasisPoints`, planned and pending, and one row per category with `shareBasisPoints` of total spent) and every transaction, voided ones included. Spent counts approved expenses only. *Audited* |
| PATCH | `/api/v1/funds/:id` | S | Same body as create, without `categories`. Replaces tags and RAs. When the code changes, expenses without a number get one. History and audit (`finance.fund_edited`) |
| POST | `/api/v1/funds/:id/categories` | S | Body `{ name, allocatedPoisha? }` (null: no limit). Adds a category (201). `conflict` on a duplicate name. Audited (`finance.category_changed`) |
| PATCH | `/api/v1/funds/:id/categories/:categoryId` | S | Same body. Renames a category or changes its limit. Audited |
| DELETE | `/api/v1/funds/:id/categories/:categoryId` | S | Soft-removes a category: filed expenses keep it, new ones cannot pick it. Audited. Category calls return the `Fund` |
| POST | `/api/v1/funds/:id/transactions` | S | Add income or an expense (expenses need a category). Register fields: `status` (`planned`, `pending`, `approved`, default approved; only planned may be dated ahead), `payeeUserId?` (fills the payee name when `counterparty` is empty), `receiptRef?` (typed; generated as `RCP-NNNN` when a receipt is attached and none is typed). Expenses get `expenseNo` `EXP-<CODE>-NNN` per fund. `conflict` in a closed month. *Audited* |
| PATCH | `/api/v1/transactions/:id` | S | Change a transaction; history keeps the old values. `conflict` when the old or new date is in a closed month. *Audited* |
| POST | `/api/v1/transactions/:id/void` | S | Body `{ reason }`. Voids a transaction (status `void`): it stays on the sheet and counts for nothing. `conflict` in a closed month. *Audited* |
| GET | `/api/v1/transactions/:id/history` | S | Change history. *Audited*. *Planned* |
| GET | `/api/v1/finance/months` | S | The last six months, oldest first, with income, expense and status |
| POST | `/api/v1/finance/months/:month/close` | S | Close an ended month (`YYYY-MM`). Earlier months must be closed first. *Audited* |
| POST | `/api/v1/finance/months/:month/reopen` | S | Body `{ reason }`. Reopen a closed month; the reason is kept. *Audited* |
| GET | `/api/v1/funds/:id/export?format=csv` | S | `{ fileName, csv }`: the fund sheet as CSV for funders, amounts in taka with two decimals. The page downloads it; Excel and PDF are built in the browser. *Audited* |
| POST | `/api/v1/finance/exports` | S | Body `{ kind: "fund" \| "overview", format: "xlsx" \| "pdf", fundId?, entity?, tag?, status? }` (`fundId` required for a fund). Records an Excel or PDF export the browser built from `GET /api/v1/funds/:id` or `GET /api/v1/finance/overview` (decision 0005): one `finance.record_viewed` row, "Exported the fund sheet for <fund name> as Excel." or "Exported the finance overview as PDF (all, lab_grant).". No file reaches the server. `204`; `not_found` for an unknown fund. *Audited* |
| GET | `/api/v1/me/expense-requests` | M | My requests, newest first |
| GET | `/api/v1/me/expense-requests/options` | M | Projects and budget heads the request form may offer me |
| POST | `/api/v1/me/expense-requests` | M | Body `{ purpose, amountPoisha, expenseDate, projectId?, suggestedHead?, receipt }`. Submit a request (notifies Superadmins) |
| DELETE / POST | `/api/v1/me/expense-requests/:id`, `.../restore` | M (requester) | Withdraw a pending request (soft delete) and Undo |
| GET | `/api/v1/expense-requests?status=&entity=&project=` | S | All requests, pending first, then newest. *Audited* |
| GET | `/api/v1/expense-requests/:id` | M (own), S (any) | One request. Others get `not_found`. *Audited* when a Superadmin opens someone else's |
| POST | `/api/v1/expense-requests/:id/approve` | S, not the requester | Approve a pending request. *Audited* |
| POST | `/api/v1/expense-requests/:id/reject` | S | Body `{ reason }`, shown to the requester. Pending only. *Audited* |
| POST | `/api/v1/expense-requests/:id/mark-paid` | S | Body `{ fundId, budgetHeadId }`. Approved only. Records the expense in that fund and head, dated today (Dhaka), in the same batch. *Audited* |
| GET | `/api/v1/me/salary` | M | My salary months, newest first, with payment status |
| GET | `/api/v1/me/salary/:id` | M | One of my payslips with its lines, `method`, and `documentId` and `documentReference` once payroll issued the payslip (the web opens its print view) |
| GET | `/api/v1/people/:id/salary` | M | `{ current, history }`: the fixed monthly salary in force today and every change, newest first (`effectiveFrom` as a month, `setBy`, `setAt`). Your own, or anyone's for a Superadmin (`forbidden` otherwise). A Superadmin reading someone else's is *audited* (`finance.record_viewed`) |
| PUT | `/api/v1/people/:id/salary` | S | Body `{ monthlyPoisha, effectiveFrom: "2026-12" }`. Adds a salary row from the first of that month; a second change for the same month soft-deletes the first. `conflict` when the month is closed. *Audited* (`finance.salary_changed`, never the amount) |
| GET | `/api/v1/finance/payroll?month=2026-11` | S | One month's payroll (default the current Dhaka month): `rows` (person, work email, title, entity for the letterhead, `monthlyPoisha` or null, `status` `paid` or `not_paid`, `payment` with date, method, note, fund, category and expense number, `payslip` with document id and reference, `suggestedFundId` for an assigned RA), `totals` (`payrollPoisha`, `paidPoisha`, `unpaidPoisha`, `people`, `paidCount`), `funds` (open funds with an RA salary or Salary category and their RAs), `locked` and `lockReason` for a closed month. About 10 D1 queries |
| POST | `/api/v1/finance/payroll/:userId/pay` | S | Body `{ month, paidOn, method, note?, fundId? }`. Records the payment; with `fundId`, also an approved expense in that fund under RA salary (else Salary) with the person as payee and the fund's next expense number. All in one batch with history and audit (`finance.salary_paid`). `conflict` when already paid or the month (or the payment day's month) is closed; `invalid_input` for a future date, no salary set or a fund without a salary category. Returns the month's payroll |
| POST | `/api/v1/finance/payroll/pay` | S | Bulk Mark paid: `{ month, paidOn, method, note?, items: [{ userId, fundId? }] }`, at most 10 items (the web sends larger selections in chunks). One batch; returns `{ done, skipped: [{ userId, reason }] }`. People already paid or without a salary are skipped |
| POST | `/api/v1/finance/payroll/:userId/payslip` | S | Body `{ month }`. Issues the payslip for a paid month through the Document Hub flow (letterhead from the person's entity, Lab when both, reference number, QR verification, fields from the payment) and links it from `salary_payments.payslip_document_id` in the issue batch. `conflict` when not paid, already issued or the month is closed. Returns the month's payroll |
| POST | `/api/v1/finance/payroll/payslips` | S | Bulk payslips: `{ month, userIds }`, at most 3 per call (each issue is about 15 queries). Returns `{ done, skipped }` |

### Document Hub

Client module: `documents`. Members see only their own issued documents and uploads; Admins and Superadmins see everyone's. An Admin or Superadmin opening someone else's document is *audited* (`document.viewed`), and the response says so with `viewAudited: true`. PDFs are rendered in the browser from the issued data (decision 0005).

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/document-types` | A | Types with their fields and which entity templates exist |
| GET | `/api/v1/me/documents` | M | `{ documents, uploads }`: my issued and revoked documents and my uploaded files. Never drafts |
| POST | `/api/v1/me/documents/uploads` | M | Body `{ title, kind, fileName, size, mimeType }`. Adds a file to my own folder (CV, NID scan, signed contract). Private. The response also carries `fileId`, `uploadUrl` and `expiresAt`: `PUT` the bytes to `uploadUrl`, then `POST /api/v1/files/:fileId/confirm` |
| GET | `/api/v1/documents/uploads/:id/url` | M (own), A (any) | Download URL for an uploaded file. *Audited* (`document.viewed`) when it is someone else's |
| GET | `/api/v1/documents?entity=&type=&personId=&status=&q=` | A | Every document, drafts included, newest first |
| GET | `/api/v1/documents/:id` | M (own issued), A (any) | One document. *Audited* when it is someone else's |
| POST | `/api/v1/documents/prefill` | A | Body `{ typeId, entityId, personId }`. Field values from the person's profile and Finance records, the next reference number and the signatory. *Audited* (reads the person's records) |
| POST | `/api/v1/documents` | A | Body `{ typeId, entityId?, personId?, fields }`. Create a draft |
| PATCH | `/api/v1/documents/:id` | A | Update a draft. `conflict` once issued |
| DELETE / POST | `/api/v1/documents/:id`, `.../restore` | A | Discard a draft (soft delete) and Undo. Issued documents cannot be discarded |
| POST | `/api/v1/documents/:id/issue` | A | Body `{ fields }`. Assigns the next reference number for the entity and year (counter and document in one batch), stores a SHA-256 hash of the issued data, locks it and notifies the person (link `/settings/?tab=documents`, or `/finance/salary/` for a payslip; email only to people who have joined). *Audited* |
| POST | `/api/v1/documents/:id/revoke` | A | Body `{ reason }`. Revokes an issued document; it stays on record and the verify page shows it as revoked. Cannot be undone. *Audited* |
| POST | `/api/v1/documents/:id/revise` | A | Start a corrected revision; the old one stays on record. *Audited*. *Planned* |
| GET | `/api/v1/verify/:referenceNumber` | public | Data for the QR verify page: type, entity, issue date, holder initials, status. Never the content. The reference is URL-encoded, so `BMS/HR/2026/0142` arrives as one segment (`BMS%2FHR%2F2026%2F0142`). `not_found` for an unknown reference. Rate limited per IP |
| GET / POST | `/api/v1/users/:id/files` | A, or self to read | Someone's uploaded personal files. *Planned* |

### Dashboards

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/me/home` | M | Home for the signed-in person (`HomeSummary`): my cards overdue or due within 7 days, this week's Log Book state and missing weeks (null for the CEO), my meetings today and in the next 7 days, unread notification count; approvals waiting (count, total, oldest three) for Superadmins, null for others |
| GET | `/api/v1/dashboard?entity=` (`all`, `solutions` or `lab`) | A | `EntityDashboard`: stats, active projects with status, Lead and Overseer, overdue cards, Log Book grid for the last 6 weeks (CEO never listed), meetings in the next 7 days, team; `finance` (funds with budget heads), `approvals` and `recentDocuments` are filled for Superadmins and null for Admins. Unknown `entity` is `invalid_input` |

### Notifications

Client modules: `notifications` (the notification center) and `people` (preferences and push).

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/me/notifications?filter=&cursor=&limit=` | M | Notification center, newest first, as `{ items, nextCursor, total }`. `filter`: `unread`, `mentions` (@mentions), `approvals` (expense request submitted, approved, rejected, paid), `logbook` (missing-week reminders); none means all. `limit` 1 to 100, default 20 |
| GET | `/api/v1/me/notifications/unread-count` | M | `{ count }` for the bell badge |
| POST | `/api/v1/me/notifications/read` | M | Mark read: `{ ids: [...] }` or `{ all: true }` |
| POST | `/api/v1/me/notifications/unread` | M | Mark unread again (Undo after Mark all read): `{ ids: [...] }` |
| GET | `/api/v1/me/notification-preferences` | M | One row per event with an `inApp`, `email` and `push` cell: `on`, `off`, `always` (sent by rule) or `unavailable` |
| PATCH | `/api/v1/me/notification-preferences` | M | Body `{ changes: [{ event, channel, enabled }] }`. Returns all rows. Changing an `always` or `unavailable` cell is `invalid_input` |
| POST | `/api/v1/me/push-subscriptions` | M | Register this browser (`PushSubscription.toJSON()`) |
| DELETE | `/api/v1/me/push-subscriptions/:id` | M | Remove a browser (soft delete). *Planned* |
| PUT | `/api/v1/me/notification-settings` | M | Quiet hours for push. *Planned* |
| GET | `/api/v1/push/public-key` | M | VAPID public key. *Planned*: the web app reads it from `NEXT_PUBLIC_VAPID_PUBLIC_KEY` |

### Calendar

Client module: `calendar`. Plan: `docs/01-product/google-calendar-sync-plan.md`; decision [0015](../17-decisions/0015-calendar-sync.md).

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/me/calendar` | M | `CalendarSettings`: item switches (`meetings`, `cardDeadlines`, `logbook` on by default; `ledProjects` off), the link's state (`active`, `createdAt`, `lastFetchedAt`; never the address) and Google sync (`available`, `status`: `not_connected`, `connected`, `needs_reconnect` or `disconnecting`, `email`, `connectedAt`, `lastSyncedAt`, `problem`) |
| PATCH | `/api/v1/me/calendar` | M | Body: any of the four switches as booleans. Returns `CalendarSettings`. Queues a Google sync when connected |
| POST | `/api/v1/me/calendar/link` | M | Creates the calendar link (201) or replaces it (200; the old one stops working at once). Returns `CalendarLink` `{ url, webcalUrl, googleUrl, createdAt }`, the only time the address is shown. *Audited* (`account.calendar_link_created`, `account.calendar_link_reset`) |
| GET | `/api/v1/calendar/:secret.ics` | Public (the secret is the bearer) | The calendar link: `text/calendar`, built from D1, cached 10 minutes. Meetings the owner organises or is invited to (from 30 days ago to 8 weeks ahead; cancelled ones as `STATUS:CANCELLED`), all-day deadlines of open cards assigned to them in projects they still belong to ("Due: SCR-42 Export to PDF" with a link to the card), the weekly Log Book deadline (Thursday 11:59 PM, `TZID=Asia/Dhaka` with a VTIMEZONE; never for people exempt from the Log Book) and, when switched on, open card deadlines in projects they lead. Stable `UID`s. `not_found` for an unknown, reset or deactivated link. `rate_limited` past 120 requests per IP in 10 minutes. No finance, salary or document data |
| POST | `/api/v1/me/calendar/google/connect` | M | `{ url }` of Google's consent screen (OAuth code flow with PKCE S256 and state; scope `calendar.events`, offline access). Sets a 10-minute encrypted `bb_gcal` cookie for the callback. `conflict` while Google sync is not set up, or while a disconnect is still removing events |
| GET | `/api/v1/calendar/google/callback?code=&state=` | M (session cookie) | Google redirects here. Checks state and the `bb_gcal` cookie, exchanges the code, stores the refresh token encrypted, queues the first sync, then redirects to `/settings/?tab=calendar&google=connected` (or `cancelled`, `error`). *Audited* (`account.google_calendar_connected`) |
| POST | `/api/v1/me/calendar/google/disconnect` | M | Marks the connection `disconnecting` and queues a job that deletes every event with the Big Brain tag from the person's Google calendar and revokes the token. Returns `CalendarSettings`. *Audited* (`account.google_calendar_disconnected`) |

Direct sync is off unless the `GOOGLE_CALENDAR_ENABLED` var is `true` and `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` and `CALENDAR_TOKEN_KEY` are set (`docs/12-deployment/google-calendar.md`). Request handlers only queue `calendar` rows in the outbox: after a meeting is created, changed or cancelled (organiser and invitees), after a card's due date, title, assignees, Done state or archive state changes (assignees, people just unassigned, and the project's Leads), after the switches change, and nightly (`calendar-resync`). The Dispatcher talks to Google. Deactivating an account clears its link and queues a disconnect.

### Voice

Voice rooms and DM calls (decision 0016). Every route needs a signed-in session. A room id is a conversation id (channel or DM room) or a lounge id (`lng_...`). Read and join follow the conversation: members of project channels plus Admins and Superadmins, everyone for company channels, members only for private channels and DMs (Superadmins included). Lounges are open to every active person. While voice is not set up (`VOICE_ENABLED` and the four Realtime and TURN values), join, track, call and socket routes answer `409 conflict` with `details.reason = "not_configured"`.

| Method and path | Who | What |
| --- | --- | --- |
| `GET /v1/voice` | Everyone | `{ configured, setupUrl, doNotDisturb }`; `setupUrl` only for Superadmins while not set up |
| `GET /v1/voice/rooms?conversationIds=a,b` | Everyone | Presence for up to 40 readable rooms (rooms the viewer cannot read are left out); one directory request |
| `GET /v1/voice/lounges` | Everyone | Lounges with presence |
| `POST /v1/voice/lounges` `{ name }` | Admin, Superadmin | Creates a lounge (audited) |
| `DELETE /v1/voice/lounges/:id` | Admin, Superadmin | Soft-deletes it and sends everyone out (audited) |
| `GET /v1/voice/rooms/:id` | Readers | `{ summary, room, joinProblem }` |
| `PATCH /v1/voice/rooms/:id` `{ enabled?, mode?, name? }` | Admin, Superadmin (not DMs) | Switch on or off, voice or music; lounges can be renamed (audited) |
| `POST /v1/voice/rooms/:id/join` `{ deviceId, kind, muted, status }` | Readers who can post | `{ room, deviceId, sessionId, iceServers, socketToken, handedOff }`; 409 when the room is off |
| `POST /v1/voice/rooms/:id/leave` `{ deviceId, everywhere }` | The device's person | Leaves one device, or every device |
| `POST /v1/voice/rooms/:id/tracks/publish` `{ deviceId, sessionId, offer, tracks: [{ mid, name }] }` | The device's person | `{ answer }`; names are `mic`, `camera`, `screen`, `screen_audio` |
| `POST /v1/voice/rooms/:id/tracks/pull` `{ deviceId, sessionId, tracks: [{ deviceId, name, rid? }] }` | The device's person | `{ offer, tracks: [{ deviceId, name, mid, problem }] }`; only tracks in the same room |
| `POST /v1/voice/rooms/:id/tracks/renegotiate` `{ deviceId, sessionId, answer }` | The device's person | Completes a pull |
| `POST /v1/voice/rooms/:id/tracks/close` `{ deviceId, sessionId, mids, unpublish, offer? }` | The device's person | `{ answer }` |
| `POST /v1/voice/rooms/:id/tracks/layer` `{ deviceId, sessionId, mid, rid }` | The device's person | Switches a pulled simulcast layer (`f`, `h`, `q`, `p` preview) |
| `POST /v1/voice/rooms/:id/moderation` `{ action: mute or move or disconnect, userId, toRoomId? }` | Admin, Superadmin, the project's lead (not DMs) | Audited; 404 when the person is not in the room |
| `POST /v1/voice/calls` `{ conversationId, video }` | DM members | Rings the others (line sockets and Web Push) unless they have Do not disturb on; `{ room, ringing, doNotDisturb }` |
| `POST /v1/voice/calls/:id/answer`, `.../decline` | Someone being rung | Stops the ring on their other devices; 409 when it is no longer ringing |
| `POST /v1/voice/calls/:id/cancel` | The caller | Stops the ring |
| `PUT /v1/voice/me` `{ doNotDisturb }` | Everyone | Do not disturb for DM calls |
| `GET /ws/voice/rooms/:id?device=&token=` | The device's person | Room socket: server sends `room`, `speaking`, `sound`, `moderated`, `closed`; the browser sends `state`, `speaking`, `take_sound`, `sound`, and `ping` every 15 seconds |
| `GET /ws/voice/line` | Everyone | The person's line: `ring` and `ring_ended` events |

Each handler stays well inside 50 D1 queries and 50 subrequests: join makes 3 subrequests, track calls 2, presence 1.

### Audit log

Client module: `audit`. Append-only.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/audit-log?actorId=&action=&from=&to=&q=&personId=&cursor=&limit=` | S | *Paged.* The audit log, newest first. `from` and `to` are Dhaka days, inclusive; `personId` matches the actor or the target |
| GET | `/api/v1/audit-log/export?actorId=&action=&from=&to=&q=&personId=` | S | `{ csv }`: every matching entry, no paging. The export itself is *audited* |

### Shared

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| POST | `/api/v1/files/upload-url` | M | Body `{ fileName, contentType?, size, ownerModule }`; `ownerModule` is `card`, `chat`, `expense`, `fund`, `document` or `person_file`. Returns the file id and a signed upload URL (10 minutes) |
| PUT | `/api/v1/files/:id/blob?exp=&sig=` | Signed URL | Upload target: streams the body into R2 and marks the file confirmed. The signature is the permission; no session needed |
| POST | `/api/v1/files/:id/confirm` | M (uploader) | Checks the bytes are in R2 and records the size |
| GET | `/api/v1/files/:id/url` | Depends on what the file is attached to | Signed download URL (5 minutes) after the owning module's access check; `not_found` otherwise |
| GET | `/api/v1/files/:id/blob?exp=&sig=` | Signed URL | Download target: streams the file from R2 |
| GET | `/api/v1/people/:id/avatar` | M | The person's profile photo (any signed-in person may read it) |
| POST | `/api/internal/jobs/:name` | Cron only | Runs a scheduled job: `logbook-reminder`, `meeting-reminders`, `card-due`, `housekeeping` or `calendar-resync` (nightly full Google Calendar re-sync for everyone connected; does nothing while sync is off). Needs the `x-cron-secret` header (`CRON_SECRET`); `not_found` without it. Called by `apps/worker`, never by the web app |
| GET | `/api/dev/mail` | Development only | HTML list of the emails waiting in the outbox (invite links, reset links, sign-in codes). `not_found` unless `ENVIRONMENT` is `development` or `test` |
| GET | `/api/v1/trash` | A | Soft-deleted items. *Planned* |
| POST | `/api/v1/trash/:type/:id/restore` | A | Restore. *Audited*. *Planned* |

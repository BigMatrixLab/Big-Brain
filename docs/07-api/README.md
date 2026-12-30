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
- **Files:** `POST /api/v1/files/upload-url` creates a file row and returns a signed upload URL on the Worker itself (valid 10 minutes); the client `PUT`s the bytes to it, and `POST /api/v1/files/:id/confirm` checks they arrived. `GET /api/v1/files/:id/url` returns a download URL (valid 5 minutes) after an access check by the module that owns the file. Every file URL endpoint (`/api/v1/files/:id/url`, `/api/v1/documents/uploads/:id/url`, `/api/v1/library/files/:fileId/url`, `/api/v1/storage/files/:id/url`) takes an optional `?download=1`: the returned link then answers with `Content-Disposition: attachment` so the browser saves the file under its name instead of showing it. Without it the link answers `inline`. The access check and any audit row are the same either way. The signature is HMAC-SHA256 with `AUTH_SECRET` (decision 0012). Card attachments and expense and fund receipts take a `fileId` from this flow (or only a name, size and type, which records a file row with no bytes). Chat and My documents return the upload URL from their own route; see the notes on those routes.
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

### Passkeys

Client module: `passkeys`. Decision [0023](../17-decisions/0023-passkeys.md). Binary fields are base64url. A challenge works once, for 10 minutes, and only for what it was made for.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| POST | `/api/auth/passkey/options` | public | `{ challenge, rpId }` for signing in. Writes nothing |
| POST | `/api/auth/passkey/sign-in` | public | Body `{ id, authenticatorData, clientDataJSON, signature, userHandle }`. Signs in with no second step: `{ next: "done" }`, or `change_password` after a Superadmin reset the password. 30 failures from one IP pause it for 15 minutes |
| GET | `/api/v1/me/passkeys` | M | Own passkeys, newest first: `{ id, name, createdAt, lastUsedAt, synced }` |
| POST | `/api/v1/me/passkeys/options` | M | Body `{ password }`. What the browser needs to make one. A wrong password is `invalid_input` with `details.password` and counts with the change-password attempts. `conflict` at 10 passkeys |
| POST | `/api/v1/me/passkeys` | M | Body `{ id, publicKey, algorithm, authenticatorData, clientDataJSON, transports }`. Saves it (201) and emails the person. *Audited* |
| PATCH | `/api/v1/me/passkeys/:id` | M | Body `{ name }` |
| DELETE | `/api/v1/me/passkeys/:id` | M | Removes it (204) and emails the person. *Audited* |

### Accounts & Security

Client module: `people` (own profile, settings and sessions; Superadmin account work) and `auth` (invites). The app's own settings live under `/api/v1/me/*`. They never change a password or 2FA; `GET /api/v1/me/security` only reads the summary.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/me` | M | Current user, role, level, 2FA status, pending prompts (2FA reminder, missing Log Book weeks) |
| PATCH | `/api/v1/me` | M | Update own profile: `name`, `phone`, `title`. Email, role and level are not editable here |
| PATCH | `/api/v1/me/email` | S | Body `{ email }`. A Superadmin changes their own sign-in email; everyone else gets 403 (the Settings field is view only for them). 400 for a bad address, 409 when another account uses it, no change when it is the same. Queues a notice to the old address. *Audited* (`person.email_changed`) |
| POST | `/api/v1/me/avatar/upload-url` | M | Body `{ type, size }` (PNG, JPG or WebP up to 2 MB). Returns `{ uploadUrl, fileId }`, a short-lived signed R2 URL |
| GET | `/api/v1/me/signature` | S | The Superadmin's own signature: `{ fileId: string \| null }`. Others get 403 |
| POST | `/api/v1/me/signature/upload-url` | S | Body `{ type, size }` (PNG, JPG or WebP up to 1 MB; "Choose a PNG, JPG or WebP signature under 1 MB."). Same ticket as the photo: `{ fileId, uploadUrl, expiresAt }`, owner module `signature`. PUT the bytes, then confirm |
| PUT / DELETE | `/api/v1/me/signature` | S | Body `{ fileId }` points the signature at the caller's own confirmed `signature` upload and returns `{ fileId }`; `DELETE` clears it and returns `{ fileId: null }` (the file row is kept). Signature files are readable by every signed-in person, because they print on documents. *Audited* (`person.profile_edited`, metadata `event` `people.signature_set` or `people.signature_removed`) |
| PUT / DELETE | `/api/v1/me/avatar` | M | Body `{ fileId }` points the profile at the uploaded photo; `DELETE` removes the photo from the profile (the file row is kept) |
| GET / PUT | `/api/v1/me/appearance` | M | `{ theme, mode, sounds }` (decision 0008) |
| GET | `/api/v1/me/security` | M | Read only: `{ twoFactorEnabled, twoFactorRequired, methods, recoveryCodesLeft, passwordChangedAt }` for Settings |
| GET | `/api/v1/me/sessions` | M | Own active sessions, this one first |
| POST | `/api/v1/me/sessions/revoke-others` | M | Signs out every own session except this one. Returns `{ ended }` |
| DELETE | `/api/v1/sessions/:id` | M (own), S (anyone's) | Signs out one session. *Audited* when it is someone else's |
| GET | `/api/v1/users/:id/sessions` | S | Someone's active sessions |
| POST | `/api/v1/users/:id/sessions/revoke` | S | Force logout: ends every session of that person. Returns `{ ended }`. *Audited* |
| POST | `/api/v1/invites` | S | Body `{ name, email, roleId, level, entityIds }`. Creates the account as Invited and emails a one-time setup link. Returns the account. *Audited* |
| GET | `/api/v1/invites` | S | Pending invites. *Planned*: the client lists them with `GET /api/v1/users?status=invited` |
| POST | `/api/v1/invites/:id/resend` | S | Sends a fresh link; the old one stops working. *Audited* |
| DELETE | `/api/v1/invites/:id` | S | Withdraws an invite that was not accepted yet (Undo after inviting). Soft: sets `revokedAt`. *Audited* |
| POST | `/api/v1/invites/check` | public | Body `{ token }`. The invite (name, email, role, entities, level, expiry), or `not_found` with `details.reason` `unknown`, `expired` or `used` |
| POST | `/api/v1/invites/accept` | public | Body `{ token, password, profile }`. Sets the password and profile and signs the person in |
| POST | `/api/v1/password-reset-requests` | public | Ask a Superadmin for a reset. *Planned* |
| POST | `/api/v1/password-reset-requests/:id/issue` | S | Generate and email a temporary password for a request. *Planned*; the client uses `POST /api/v1/users/:id/reset-password`. *Audited* |
| POST | `/api/v1/users/:id/reset-password` | S | Emails a one-time temporary password that works once and expires after 24 hours. The Superadmin never sees it. Returns `{ emailedTo }`. *Audited* |
| POST | `/api/v1/users/:id/reset-2fa` | S | Clears someone's 2FA and recovery codes. *Audited* |
| DELETE | `/api/v1/users/:id/passkeys` | S | Removes every passkey of that person and emails them. `conflict` when there are none. Returns the account (`passkeyCount` is on every account). *Audited* |
| POST | `/api/v1/users/:id/deactivate` | S | Deactivates (never deletes) and revokes all sessions. The last active Superadmin cannot be deactivated. *Audited* |
| POST | `/api/v1/users/:id/reactivate` | S | Reactivates; the person returns to Active, or to Invited if they never signed in. *Audited* |

### Roles & People

Client module: `people`. `/api/v1/people` is the directory every signed-in person reads; `/api/v1/users` is the account view with email, status and sessions.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/people` | M | People directory (name, role, colour, entities) for pickers and profiles |
| GET | `/api/v1/people/:id` | M | One person's profile |
| GET | `/api/v1/entities` | M | Company and Lab |
| GET | `/api/v1/users?q=&roleId=&level=&entityId=&status=` | A | Accounts with email, level, status and 2FA state |
| GET | `/api/v1/users/:id` | A | One account |
| PATCH | `/api/v1/users/:id/role` | S | Body `{ roleId }` or `{ level }`. Change role or permission level. The last active Superadmin cannot lose that level. *Audited* |
| PATCH | `/api/v1/users/:id/entities` | S | Body `{ entityIds }`. Which entities the person belongs to. *Audited* |
| GET | `/api/v1/roles` | M | Roles with colours and how many people hold each |
| POST | `/api/v1/roles` | S | Body `{ name, color, defaultLevel }`. Create a role. *Audited* |
| PATCH | `/api/v1/roles/:id` | S | Rename, recolour or change the default level. *Audited* |

#### Person hub: profile, tabs and offboarding

Client module: `people` (`openableProfiles`, `profile`, `profileWork`, `profileMeetings`, `profileLogBook`, `profileLeave`, `profileMoney`, `profileDocuments`, `editProfile`, `setPersonAvatar`, `offboarding`, `offboard`, `cancelScheduledDeactivation`). See `docs/01-product/connected-plan.md`, sections 1.1 and 1.3.

**Profile access rule.** A viewer may open person X's profile when they are a Superadmin, an Admin, X themselves, or a Lead of any project X is a member of. Everyone else gets `not_found` (404) on the profile and on every tab, so a profile's existence is not revealed. Each tab then has its own audience; outside it the answer is `forbidden` (403). `GET /api/v1/people/:id` stays the open directory lookup. A role or level change (`PATCH /api/v1/users/:id/role`) now sends the person a `role_changed` notification in the same batch as the audit row.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/people/openable` | M | `{ ids }`: people whose profile the viewer may open (everyone for Admins; the person plus members of projects they lead, for others). Names elsewhere link only for these ids |
| GET | `/api/v1/people/:id/profile` | Access rule | Overview: `{ person, isSelf, onLeaveUntil, projectCount, tabs, scheduledDeactivation }`. `tabs` (now ending in `activity`) lists the tabs the viewer may open; `scheduledDeactivation` is set only for Superadmins |
| GET | `/api/v1/people/:id/work` | Access rule | `{ sharedOnly, projects, cardsByProject, fundCalls }`: projects with the person's role, open cards by project (overdue first), fund calls they own or are on (Superadmin only, else `null`). A Lead sees only projects they share |
| GET | `/api/v1/people/:id/meetings` | A or self | `{ upcoming, recent }`: meetings they organise or are invited to, upcoming and the last 30 days, that the viewer may see |
| GET | `/api/v1/people/:id/logbook` | A or self | `{ exempt, weeks }`: the last 10 weeks with status |
| GET | `/api/v1/people/:id/leave` | S or self | `{ balances, upcoming, past }` |
| GET | `/api/v1/people/:id/money` | S or self | `{ requests, account }`: expense requests and the member account by project. Salary is never included |
| GET | `/api/v1/people/:id/documents` | S or self | `{ documents, uploads }`. Opening a document is audited by the documents module as before (`document.viewed`) |
| GET | `/api/v1/people/:id/timeline?before=&limit=30` | Access rule | Activity tab: `{ events, nextCursor }`, newest first. Each event is `{ id, at, kind, summary, actor, href? }` (`kind`: card, finance, fund_tracker, leave, document, audit; `summary` is the sentence after the actor's name and never holds amounts, salaries or file contents). `limit` 1 to 100 (default 30); `before` is the previous page's opaque `nextCursor` (time and id of the last event; a bad one is 400 `invalid_input`). Each source keeps its tab's audience: card events for anyone who may open the profile (a project Lead only in projects they share with the person); expense request, leave and document (issued, revoked) events for Superadmins and the person; funding call events and audit lines for Superadmins. Soft-deleted rows are left out. About 8 queries |
| PATCH | `/api/v1/users/:id/profile` | S | Body `{ name?, title?, phone?, avatarFileId? }`, validated like `PATCH /api/v1/me`. `avatarFileId` is a confirmed avatar upload made by the Superadmin, or `null` to remove the photo. *Audited* (`person.profile_edited`) |
| GET | `/api/v1/users/:id/offboarding` | S | What the person holds: open cards, projects they lead or oversee (`replacementRequired`), future meetings they organise (a series counts once), pending expense and leave requests, money due (read only), funding calls they own, channel count, active members of the projects involved |
| POST | `/api/v1/users/:id/offboard` | S | Body `{ cards?, leads?, meetings?, requests?, fundCalls?, deactivateOn? }` (shapes in `OffboardInput`). Every item is optional and an item left out is skipped, left as it is; a card is unassigned only when `assignTo` is null. A project keeps at least one Lead and exactly one Overseer: removal without a replacement is `conflict`. Everything runs in one `db.batch()` with one audit line (`person.offboarded`, or `person.deactivation_scheduled`), then deactivates now (sessions ended, channels left, DMs kept) or at 18:00 Dhaka on `deactivateOn`. People who receive cards, a project role or a meeting are notified. Limits per call: 100 cards, 6 project roles, 10 meetings, 30 requests, 20 funding calls (the 50-query budget). Returns `{ person, handedOver, skipped, deactivatedNow, scheduledFor }` |
| DELETE | `/api/v1/users/:id/offboard-schedule` | S | Cancels a scheduled deactivation; handovers stay. *Audited* (`person.deactivation_cancelled`) |

Job `scheduled-deactivations` (`POST /api/internal/jobs/scheduled-deactivations`, every 5 minutes with the other jobs; `?force=1` ignores the time) deactivates accounts from 18:00 Dhaka on their last working day, or on any later run if one was missed. The last active Superadmin is skipped and stays scheduled. `PersonAccount.deactivateOn` shows the day while one is scheduled.

### Projects

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/projects?entity=&status=&q=` | M | *Paged.* Projects the user can see (Members: their own). `status` is `active` (default), `archived` or `all` |
| PUT | `/api/v1/projects/order` | M | Body `{ ids }`: the viewer's own order of these projects. Projects left out (a filter hides them) keep their places, ids the viewer cannot see are ignored. 204 |
| POST | `/api/v1/projects` | A | Create (also creates its chat channel and first board). The creator becomes Overseer unless they are the Lead |
| GET / PATCH | `/api/v1/projects/:id` | P / Lead, Overseer, A | Read / edit name, description, entities. A Member outside the project gets `forbidden` |
| POST | `/api/v1/projects/:id/archive`, `/restore` | Lead, Overseer, A | Archive (board becomes read-only) and restore |
| GET / POST | `/api/v1/projects/:id/members` | P / Lead, Overseer, A | Members and project roles (`lead`, `member`, `overseer`). `POST` body `{ personId, role }` |
| PATCH / DELETE | `/api/v1/projects/:id/members/:personId` | Lead, Overseer, A | Change project role or remove. Exactly one Overseer and at least one Lead |
| GET | `/api/v1/projects/:id/activity` | P | *Paged.* Project activity feed, newest first |
| GET / POST | `/api/v1/projects/:id/boards` | P | Boards. *Planned* |
| GET | `/api/v1/boards/:id` | P | Board with lists (lanes), open cards, `laneTotals` and labels. `?perLane=N` (1 to 50) sends only the first N cards of each lane |
| GET | `/api/v1/lists/:id/cards` | P | A lane's next page of open cards: `?offset=` (default 0) and `?limit=` (default 20, at most 50). Returns `{ items, total }` |
| POST / PATCH | `/api/v1/boards/:id/lists`, `/api/v1/lists/:id` | P | Add a list; rename or set its card limit (`wipLimit`) |
| POST | `/api/v1/lists/:id/move` | P | Reorder lists (`index`). Returns the board's lists in order as `{ items }` |
| POST | `/api/v1/lists/:id/cards` | P | Body `{ boardId?, title, description?, source? }`. Add a card (gets the next reference, such as `SCR-46`). `source` is `{ conversationId, messageId }`, set when the card is made from a chat message: the conversation must be one the viewer can read and the channel of the same project (`forbidden` if unreadable, `invalid_input` if it is another project's channel or the message id does not start with the conversation id); only the ids are stored and the message is not looked up. The card detail returns `source: { conversationId, conversationName, messageId } | null`, with `conversationName` null once the viewer can no longer read that conversation (show no link) |
| GET / PATCH / DELETE | `/api/v1/cards/:idOrRef` | P | Card detail (id or reference); edit title, description, dates, `priority` (`low`, `medium`, `high`; history line "set the priority to High"), labels (kept for old data, no longer shown), assignees; archive (soft). Every card summary carries `priority` |
| POST | `/api/v1/cards/:id/move`, `/restore` | P | Move (`listId`, `position` counted without the card) and restore |
| POST / DELETE | `/api/v1/cards/:id/relief` | Assignee | Ask to be relieved: `{ reason }` (10 to 1,000 characters), 201, or withdraw. `conflict` when the viewer assigned themselves or manages the project, already asked, the card is finished, or its Point of No Return (24 hours before 18:00 Dhaka on the due day) has passed. Both return the card detail, whose `relief` is `{ noReturnAt, applies, requests }`; `requests` holds only the viewer's own and those they may answer. Notification `relief_requested` |
| POST | `/api/v1/cards/:id/relief/:requestId/answer` | Who assigned them, or a Lead, Overseer or Admin | `{ relieve, assignTo }`: true takes the person off the card and assigns `assignTo` (an active project member, or null for nobody); false declines. Returns the card detail. Notifications `relief_answered` and `card_assigned`. `PATCH /api/v1/cards/:id` refuses (`conflict`) when such an assignee takes themselves off |
| POST / DELETE | `/api/v1/cards/:id/watchers` | P | Watch and unwatch |
| POST | `/api/v1/cards/:id/attachments` | P | A new file on the card. Body `{ fileId }` of a confirmed file the viewer uploaded with `ownerModule` `card` (name, size and type come from the stored record), or `{ name, sizeBytes, mimeType }` alone. It becomes a project file too (in the Files tab); the same upload sent again reuses that project file. Returns the card detail |
| POST | `/api/v1/cards/:id/attachments/from-files` | P | Puts project files on the card. Body `{ projectFileIds }` (1 to 20, all live files of the card's project, else `not_found`). Files already on the card stay as they are; one removed before comes back. Returns the card detail |
| DELETE | `/api/v1/cards/:id/attachments/:attachmentId` | P | Takes a file off the card (soft). It stays in the Files tab and on other cards. Returns the card detail |
| POST | `/api/v1/cards/:id/checklists` | P | Add a checklist item |
| PATCH / DELETE | `/api/v1/checklist-items/:id` | P | Edit, tick, reorder (`position`) or remove (soft) a checklist item |
| GET / POST | `/api/v1/cards/:id/comments` | P | Comments; mentions are `@FirstName` of project members. `GET` is *planned*: comments come inside the card detail |
| PATCH | `/api/v1/cards/:id/comments/:commentId` | Author | Edit own comment |
| GET | `/api/v1/cards/:id/activity` | P | Card history. *Planned*: also returned inside the card detail |
| GET | `/api/v1/projects/:id/files` | P | Every live project file, newest first: uploaded in the Files tab or on a card. Each has `cards` (the open cards it sits on, by number; archived cards left out) and `canDelete`. Returns `{ items, nextCursor: null }` (not paged yet). Archived projects too |
| POST | `/api/v1/projects/:id/files` | P, project not archived | Uploads to the Files tab, on no card. Body `{ fileId, folderId? }`: a confirmed file the viewer uploaded with `ownerModule` `card` (25 MB), and the project folder to put it in (top level when left out; `not_found` for another project's folder). The same upload sent again returns the same project file. Returns the project file (`201`) |
| DELETE | `/api/v1/projects/:id/files/:fileId` | The uploader, Admin, Superadmin; project not archived | Deletes a project file (soft), takes it out of its folder and off every card it sat on; each card's history says so. The bytes stay in R2. *Audited* (`project.file_deleted`). Returns `204` |
| GET | `/api/v1/projects/:id/explorer` | P | The Files tab as an explorer. Query `folder` (a folder id; the top level when left out). Returns `ProjectExplorerView`: `folders` (the project's whole tree, by name, each with `itemCount`, `folderCount`, `fileCount`, `documentCount` for what sits directly in it), `folderId`, `entries` (by name, at most 300: `{ kind: "file", file: ProjectFile }` or `{ kind: "document", document: HubItem }`) and `total`. Documents are the organisation files linked to the project on the Documents page, never archived ones; confidential ones for Superadmins only, as in the Hub. `not_found` for a folder of another project. Archived projects too |
| GET | `/api/v1/projects/:id/documents` | P | The project's documents (same rule as the explorer), newest first, for the Files tab's table. Returns `{ items: HubItem[], nextCursor: null }` |
| POST | `/api/v1/projects/:id/folders` | P, project not archived | Makes a folder. Body `{ name, parentId? }` (80 characters). `conflict` for a name already used at that level (any case), more than 500 folders or more than 8 levels. Returns the `ProjectFolder` (`201`) |
| PATCH | `/api/v1/projects/:id/folders/:folderId` | P, project not archived | Renames or moves a folder with what is in it. Body `{ name?, parentId? }` (`parentId: null` is the top level). `validation_failed` when a folder would go inside itself. Returns the `ProjectFolder` |
| DELETE | `/api/v1/projects/:id/folders/:folderId` | P, project not archived | Deletes the folder and the folders inside it. Project files in them are deleted too (soft, off their cards), only with `?files=delete`: without it a folder holding files gets `conflict`. `forbidden` when one of those files was uploaded by somebody else and the viewer is not an Admin or Superadmin. Documents are never deleted: they go back to the top level. Deleting files is *Audited* (`project.folder_deleted`). Returns `{ folders, files, documents }` |
| POST | `/api/v1/projects/:id/explorer/place` | P, project not archived | Files things into a folder. Body `{ items: [{ kind: "file" \| "document", id }] (1 to 200), folderId }` (`null`: back to the top level). Each sits in one folder; `not_found` for a file or document that is not this project's. Returns `{ moved }` |
| GET | `/api/v1/projects/:id/notes` | P | The Notes tab: `ProjectNoteSummary[]`, pinned first then newest edit, soft-deleted left out. No body; `preview` is the first 160 characters with Markdown marks removed. Each has `editableByOthers`, `canEdit`, `canManage`. Archived projects too |
| GET | `/api/v1/projects/:id/notes/:noteId` | P | One note: `ProjectNote` (summary plus raw Markdown `body` and `version`). `not_found` when deleted |
| POST | `/api/v1/projects/:id/notes` | P, project not archived | Body `{ title (max 120), body (max 100,000 characters), pinned?, editableByOthers? }`. The caller is the author. Writes version 1 to history (kind `created`) and a project activity entry in one batch. Returns the note (`201`) |
| PATCH | `/api/v1/projects/:id/notes/:noteId` | `canEdit` for title, body, pinned; `canManage` for `editableByOthers`; project not archived | Body `{ title?, body?, pinned?, editableByOthers?, autosave?, expectedVersion }`. A non-manager sending `editableByOthers` gets `forbidden`; a view-only note refuses other members with `forbidden`. `expectedVersion` different from the note's version gives `409 conflict` ("This note changed since you opened it. Reload to see it.") and changes nothing. A change to title or body bumps `version` and writes a history row (kind `edited`) in the same batch. With `autosave: true`, if the newest history row was written by the same person less than 10 minutes ago (`NOTE_MERGE_WINDOW_MS`), that row is updated in place (title, body, `edited_at`, and `version` set to the note's new version; its `kind` stays) instead of adding one. `version` still goes up by one on every content save and `expectedVersion` is checked as before. A merged autosave writes no activity entry; the save that starts a new history row does. Of two saves from the same base version, one wins and the other gets `409`. Restoring a version never merges. Pin or `editableByOthers` alone does not bump the version or history; it writes an activity entry, and an audit row (`project.note_changed`) when someone other than the author does it. Returns the note |
| PATCH | `/api/v1/projects/:id/notes/:noteId` with `visibleTo` | author only | Locks a note (`visibleTo: string[]`, project members) or unlocks it (`null`). A locked note is for its author and the people listed: for anyone else, Admins and Superadmins included, every notes route (list, read, edit, history, delete, restore) answers as if it does not exist (`not_found`). `forbidden` when a non-author sends `visibleTo`; `invalid_input` for an empty list or someone who is not a project member. The list of people is sent back to the author only. Writes an activity entry |
| POST | `/api/v1/files/upload-url` with `ownerModule: "note"` | M | A picture for a note: PNG, JPG, WebP or GIF up to 10 MB. Name it in the body as `![name](bb-file:<fileId>)`. The save that first names it ties it to the note, only when the saver uploaded it. `GET /api/v1/files/:id/url` then follows the note: project members and Admins, or for a locked note its author and the people listed. Before that only the uploader opens it. Pictures of locked notes are not in `/api/v1/storage/files` or its links |
| DELETE | `/api/v1/projects/:id/notes/:noteId` | `canManage` | Soft delete (`deleted_at`, `deleted_by`). *Audited* (`project.note_deleted`) when the deleter is not the author. Returns `204` |
| POST | `/api/v1/projects/:id/notes/:noteId/restore` | `canManage` | Undo for delete. Returns the note |
| GET | `/api/v1/projects/:id/notes/:noteId/history` | P | `ProjectNoteVersion[]`, newest first (last 200): `{ version, title, body, editedBy, editedAt, kind }` with `kind` `created`, `edited` or `restored`. Any project member, Admin or Superadmin |
| POST | `/api/v1/projects/:id/notes/:noteId/restore-version` | `canEdit`; project not archived | Body `{ version, expectedVersion }`. Writes that old title and text as a new version (kind `restored`); older versions stay. `404` for an unknown version, `409` when stale. Returns the note |

Notes rules: `canManage` = the author, Admins and Superadmins; `canEdit` = `canManage`, or any member when the author set `editableByOthers`; both are false while the project is archived. The server never parses Markdown (only the list preview is stripped). Activity entries use the existing `project_updated` kind until a notes kind is added to `ActivityKind`.
| GET | `/api/v1/projects/:id/money` | S | The project hub's Money tab: linked funds (`funds.project_id`) with `awardPoisha`, `receivedPoisha`, `spentPoisha`, `remainingPoisha` (award minus spent) and `balancePoisha` (received minus spent), totals across them, `pendingPoisha` and `approvedUnpaidPoisha`, and the project's expense requests with status (newest first, at most 200). Everyone else gets `forbidden`, a missing project `not_found`. *Audited* (`finance.record_viewed`) |
| GET | `/api/v1/projects/:id/availability?from=&to=` | P | Team availability: per member, leave blocks and `leaveDays` (approved working days, Sunday to Thursday, not holidays) between two days, at most 62 days counting both ends (else `invalid_input`). Redacted like the leave calendar: Superadmins and the person see `type` and `reason`, everyone else `redacted: true` ("On leave"); pending blocks show to Superadmins only and never count as off. `offCount` is members with at least one approved leave day |
| GET | `/api/v1/projects/:id/logbook-mentions?weeks=4` | P | Submitted Log Book lines of the last `weeks` weeks (default 4, 1 to 12, this week included) that contain a card reference of the project (`SCR-42` for key `SCR`, any case, not inside a longer word): `person`, `weekId`, `lineId`, `line`, `references`, `submittedAt`, newest week first, at most 200. Drafts are never listed |
| GET | `/api/v1/projects/:id/timeline?before=&limit=30` | P | Activity tab, same shape and paging as the person timeline. Card history for members, Admins and Superadmins; the project's expense requests, its funds' history and its funding call only for Superadmins (the Money tab rule). An outsider gets 403. About 7 queries |
| POST | `/api/v1/projects/:id/cards/:cardId/discuss` | P | Cards and chat. Posts `SCR-46 Card title` and a link to the card (`/projects/board/?id=&card=`) to the project's channel as the viewer. `:cardId` is an id or a reference and must belong to the project (else `not_found`). Project members, Admins and Superadmins; an outsider gets `forbidden` like every project endpoint. Returns `{ conversationId, messageId }`; `forbidden` if the channel is archived |
| GET | `/api/v1/projects/:id/cards/:cardId/mentions` | P | Messages in the project's channel that name the card's reference as a whole (`SCR-4` does not match `SCR-46`; any case), newest first, at most 10: `{ conversationId, conversationName, messageId, author, excerpt, at }`. One search call to the channel (the chat search, not the 40-conversation search), so it costs one subrequest. Same access as Discuss |

`Project` (summary and detail) also carries `voiceChannelId` (the project's voice channel from the Voice module, `null` when it has none or it is turned off) and `origin: { fundCallId, title } | null`, the approved Fund tracker call that opened the project's fund (the call's own project, or the call whose fund has this `project_id`). `origin` is filled for Superadmins only, like the Fund tracker itself; it is `null` for everyone else. The project module reads Finance, Leave, Log Book, Fund tracker and Voice only through their exported service functions (`fundsForProject`, `expenseRequestsForProject`, `leaveForPeople`, `linesWithReferences`, `approvedCallsForProjects`, `channelsForProject`).

### Meetings

No RSVP (feature plan): invitees are told by email and a message from the organizer, and the organizer records attendance. Repeating meetings store a rule (`frequency` daily, weekly or monthly, `interval`, and `until` or `count`); lists expand it into occurrences for up to 8 weeks either side of now. An occurrence id is `<series id>__YYYY-MM-DD` (Dhaka day); it is stored as its own meeting the first time it is changed or gets notes. `scope` is `this` (default) or `following`.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/me/meetings?range=&from=&to=&entity=&show=` | M | Meetings I am invited to or organize. `range` is `upcoming` (default), `past` or `week`; `from` and `to` (ISO) override it. `show=all` (Admins and Superadmins only, ignored for others) lists every meeting in the window, as the Dashboard's Meetings number counts them |
| GET | `/api/v1/projects/:id/meetings?range=&from=&to=` | P | Every meeting of the project, invited or not |
| GET | `/api/v1/meetings/:id` | Invitee, P, A | One meeting or occurrence, with notes, action items and the viewer's permissions. A series id opens its next occurrence |
| POST | `/api/v1/projects/:id/meetings` | A | Create, with optional `recurrence` (notifies invitees) |
| POST | `/api/v1/meetings` | A | Create a meeting outside any project (a town hall) |
| PATCH | `/api/v1/meetings/:id?scope=` | Organizer, Lead, Overseer, A | Change this meeting, or this and following occurrences; a new `recurrence` (or `null` to stop repeating) applies with `following` (notifies invitees) |
| POST | `/api/v1/meetings/:id/cancel` | Organizer, Lead, Overseer, A | Body `{ reason?, scope? }`. Cancel this meeting, or this and following (notifies invitees). It stays on record |
| PUT | `/api/v1/meetings/:id/notes` | Organizer, Lead, Overseer, A | Body `{ text }`. Meeting notes; invitees and project members read them |
| GET / PUT / DELETE | `/api/v1/meetings/:id/poster` | Meeting visible to the caller; PUT and DELETE need the organizer, a project Lead or an Admin | The meeting's waiting-room poster. GET returns `{ html, updatedAt }` (`html` null when none). PUT body `{ html }` (20 to 400,000 characters). A repeating meeting shares one poster across its occurrences. The browser shows it in a sandboxed frame; the server only stores the text |
| POST | `/api/v1/meetings/:id/action-items` | Organizer, Lead, Overseer, A | Add an action item (text, assignee from the invitees, due date) |
| PATCH | `/api/v1/meetings/:id/action-items/:itemId` | Organizer, Lead, Overseer, A; assignee for `done` only | Change or check off an action item |
| DELETE / POST | `/api/v1/meetings/:id/action-items/:itemId`, `.../restore` | Organizer, Lead, Overseer, A | Remove (soft delete) and restore |
| POST | `/api/v1/meetings/:id/action-items/:itemId/card` | Invitee or P, and a member of the meeting's project, A | Action items to cards. Body `{ listId? }` (optional; default is the first open lane of the project's first board, and a given lane must belong to that project, else `invalid_input`). Makes a card titled with the item text (cut to 200 characters; the full text then goes in the description), due date from the item, the item's assignee only if they are a project member, and a description naming the meeting with a link (`/meetings/view/?id=`). One `db.batch()`: card insert (next reference from the project counter), counter bump, watchers, assignee, `card_created` history, `meeting_action_items.card_id` and `updated_at`. Returns 201 `{ itemId, cardId, reference, projectId }`. `invalid_input` when the meeting has no project ("This meeting has no project, so there is no board to add a card to."), `forbidden` for someone who can see the meeting but is not in the project, `conflict` (409, details `{ cardId, reference, projectId }`) when the item already has a card, `not_found` for a removed item |
| POST | `/api/v1/meetings/:id/action-items/cards` | Same as above | Makes a card from the first 8 action items that are not removed and have no card yet, in list order (call again for the rest), in one `db.batch()` (about 5 statements per card). The references run on in order because each card reads the counter the one before left. Returns 201 `[{ itemId, cardId, reference, projectId }]`, empty when nothing was left. Same errors as the single call |

In the meeting's responses each action item carries `card: { id, reference, projectId } | null` (`null` for people who cannot open the project), and `permissions.canMakeCards` says whether the viewer may use the two calls above (the meeting has a project that is not archived, and the viewer is a member, an Admin or a Superadmin).
| PUT | `/api/v1/meetings/:id/attendance` | Organizer, Lead, Overseer, A | Body `{ attendedIds }`, once the meeting has started; others are marked absent |
| GET | `/api/v1/me/meetings/options` | M | For the create form: projects the user may call meetings for, whether they may create outside a project, people who can be invited |
| POST | `/api/v1/meetings/busy` | Lead, Overseer, A | Body `{ personIds, start, end, excludeMeetingId? }`. Invitees with a clashing meeting; the other meeting's title only when the caller may see it |

### Chat

Client module: `chat`. Project activity shows in the project's channel as system lines with `systemEvent: "activity"` (author null): after a card is created, moved, archived or restored or its details change, a project file is uploaded (Files or a card) or deleted, a folder with files is deleted, a note everyone can see is added, a meeting is scheduled for the project, or cards are made from a meeting's action items. The text names the person and the card reference ("Misbah Khan updated SCR-42: set the due date to Tue 20 Jan 2099"). One person's edits to one card join the line they made last while it is the newest in the channel and under 5 minutes old; the line is rewritten in place (`message_updated`, `editedAt` stays null). System lines never notify, never count as unread and do not move `lastMessageAt`. Posting the line never fails the project change (chat/project-activity.ts). "Member of conversation" includes Admins and Superadmins for project channels and company (public) channels. Private channels and DMs are open only to their members; Superadmins reach them only through the audited export. Conversation kinds are `project`, `company`, `private` and `dm` (a DM has 2 to 9 people).

Messages live in each conversation's Durable Object (decision 0006). Writes go through the REST routes below; the Worker checks access in D1, forwards the write to the conversation's Durable Object, and the Durable Object broadcasts the change to open sockets. A message id starts with its conversation id (`<conversationId>.<ulid>`), so the `/api/v1/messages/:id` routes reach the right Durable Object without a lookup.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/conversations` | M | Sidebar: conversations grouped as projects, company, private and direct, with unread counts, and whether the viewer may create channels |
| GET | `/api/v1/conversations/unread-count` | M | `{ count }`: unread messages across all conversations, for the nav badge. Muted ones do not count |
| GET | `/api/v1/conversations/people` | M | People the viewer can start a DM with, with presence |
| GET | `/api/v1/conversations/search?q=` | M | Search every conversation the viewer may read, newest first, up to 50 hits. At least 2 characters of text, or at least one filter typed inside `q`: `from:name` (a word of the name, or the handle), `in:channel` (name or start of it, not DMs), `has:file|image|link|poll|gif|clip|pinned`, `is:urgent`, `before:YYYY-MM-DD` and `after:YYYY-MM-DD` (Dhaka days, the day itself left out). A filter it does not understand stays in the text. Filters run in SQL inside each conversation, so secret messages stay hidden from people outside their audience. The Worker asks each conversation's Durable Object, so it searches the 40 most recently active conversations to stay under 50 subrequests |
| POST | `/api/v1/conversations` | M (DM), A (channel) | Body `{ kind: "dm", personIds }` opens the DM with these people, creating it when it does not exist. Body `{ kind: "channel", name, topic?, private, memberIds }` creates a channel |
| GET | `/api/v1/conversations/:id` | Member of conversation | One conversation with its members, pinned count, last-read time and the viewer's settings |
| PATCH | `/api/v1/conversations/:id` | A | Rename, change topic. *Planned* |
| POST | `/api/v1/conversations/:id/archive`, `.../restore` | S, who can read it | Company and private channels only: archived ones are read-only (no posts, reactions or pins) and stay readable and searchable; nothing is deleted. Project channels follow their project (400); DMs never archive (400). Audited (`chat.channel_archived`, `chat.channel_restored`) and leaves a system line. Repeating it returns the channel unchanged. `ChannelSummary.canArchive` says whether the viewer may |
| PATCH | `/api/v1/conversations/:id/me` | Member of conversation | The viewer's own settings: `{ notifyLevel }` (`all`, `mentions` or `nothing`), `{ muted }` or `{ clearClutter }`. Muted and the level are one setting: `muted: true` means `nothing`, `muted: false` means `all`, and `muted` in the answer is true exactly when the level is `nothing`. `all` also sends a `channel_message` notification for every message in the channel (not thread-only replies), except to people already told about it as a mention or thread reply |
| POST / DELETE | `/api/v1/conversations/:id/members` | A, or self for company channels | Join, leave, add. *Planned* |
| GET | `/api/v1/conversations/:id/messages?before=` | Member of conversation | *Paged* backwards: the newest page first; pass the page's `nextCursor` as `before` for older ones. Items are oldest first |
| POST | `/api/v1/conversations/:id/messages` | Member of conversation, may post | Body `{ text, attachments?, threadRootId?, alsoInChannel?, clientId?, clipId? }`. `clipId` sends a clip: the clip must exist and not be deleted (else `invalid_input` "That clip was removed."), `text` may then be empty, and the message carries `media { kind: "clip", title, clipId, durationMs }` taken from the clips row, never from the client. `GET .../messages` sets `media.removed` on clip messages whose clip was deleted later. `replyToId` answers a message in the channel itself (not together with `threadRootId`, and not a thread-only reply or a system line, else `invalid_input`); records then carry `replyTo { id, authorId, authorName, text, deleted }`, read from the original each time. A reply to a secret message gets the same audience. The author of the original gets a `thread_reply` notification ("... replied to you"). Up to 4,000 characters. A repeated `clientId` returns the first message instead of posting twice. When the message has attachments the response also carries `uploads`: `{ fileId, uploadUrl }[]` in the order sent, one signed URL per attachment to `PUT` the bytes to |
| GET | `/api/v1/conversations/:id/search?q=` | Member of conversation | Search within one conversation |
| GET | `/api/v1/conversations/:id/files?type=&before=` | Member of conversation | The channel Files tab. `type` is `images`, `documents` or `links` (else 400). Returns `{ items, nextBefore }`: the messages that carry that kind, newest first, 50 a page; pass `nextBefore` as `before` for the next page (null on the last). Runs in SQL inside the conversation, so secret messages stay hidden from people outside their audience. One Durable Object call. 400 when `before` is not a date |
| POST | `/api/v1/conversations/:id/export-audit` `{ format, count }` | Member of conversation | A member saved the conversation from their browser (Export this channel). Writes `chat.exported` to the audit log with the format and message count; 204. `format` is `text`, `csv` or `json` (else 400). The file itself is built in the browser. A thread's reply count and last reply time leave out secret and deleted replies |
| GET | `/api/v1/chat/link-preview?url=` | M | Title, description and site name of a web link, as `{ url, title, description, siteName }`. The server reads the page, the browser never contacts the other site. https only, a real host name (no IP addresses, `localhost`, `.local`, `.internal` and similar, no port, no sign-in details; each redirect is checked again, 3 at most), 3 second limit, no cookies, only the first 64 KB of an HTML page is read. No image is fetched. Answers kept in `link_previews` for 7 days (1 day when the page has no preview). 404 `not_found` when the link is not allowed or has no preview (also when `LINK_PREVIEWS=off`, with `details.disabled`), 429 after 30 fresh lookups a minute per person (counted per Worker instance; cached answers are free). Links to our own site get no preview |
| GET | `/api/v1/conversations/:id/pins` | Member of conversation | Pinned messages, newest first |
| POST | `/api/v1/conversations/:id/read` | Member of conversation | Mark read, up to the newest message. Also marks the viewer's notifications about this conversation read. When something new was read, everyone else who has it open gets a `read` event; an Admin or Superadmin who is not a member is not shown as a reader. `GET /api/v1/conversations/:id` carries `reads: [{ personId, at }]`, how far each other member has read |
| PATCH | `/api/v1/messages/:id` | Author | Body `{ text }`. Edit own message; the old text goes to `message_edits` |
| DELETE / POST | `/api/v1/messages/:id`, `.../restore` | Author | Soft delete (shows as "Message deleted", kept in history) and Undo |
| POST | `/api/v1/messages/:id/reactions` | Member of conversation | Body `{ emoji }`. Adds the viewer's reaction, or removes it when it is already there |
| GET | `/api/v1/messages/:id/thread` | Member of conversation | Thread root, replies, the conversation summary, and `reads`: how far each other person has read this thread |
| POST | `/api/v1/messages/:id/thread/read` | Member of conversation | The viewer read this thread to its end. `:id` is the root (a reply's id is `not_found`). 204 |
| POST / DELETE | `/api/v1/messages/:id/pin` | Member of conversation, may post | Pin and unpin |
| POST | `/api/v1/messages/:id/unread` | Member who can see the message | "Mark as unread". Sets your read position just before the message and your unread count to the messages from other people at or after it. Returns `{ unreadCount }`. Channel messages only; a thread reply that was not also sent to the channel gives `invalid_input`. A secret message you cannot see reads as `not_found` |
| (send) | `POST /api/v1/conversations/:id/messages` with `urgent: true` | Member who may post | Urgent message. Notifies everyone who can see it (company channels: all active people; others: members; secret messages: the audience) with one `urgent_message` notification each, whatever their notification level or mute. Five a day per person (Dhaka day); the sixth gives `429 rate_limited`. Records carry `urgent` |
| PUT / DELETE | `/api/v1/messages/:id/saved` | Member who can see the message | Saves or unsaves a message for the caller only. PUT stores an excerpt (first 200 characters, or "Attachment") and the author name; saving twice keeps one row. Deleted messages and system lines give `invalid_input`. Deleting a message later empties its excerpt in every saved list |
| GET | `/api/v1/chat/saved/ids` | Any signed-in person | Ids of the caller's saved messages, newest 500, so message menus can say "Remove from saved" |
| GET | `/api/v1/chat/saved?before=` | Any signed-in person | The caller's Saved list, newest first, 30 a page (`before` is the previous `nextCursor`). Only conversations they can still read: company channels, or channels, projects and DMs while they are a member |
| POST | `/api/v1/chat/reminders` | Any signed-in person | Sets a reminder: `{ messageId?, note?, remindAt }`. At least a minute ahead, at most 366 days, 100 open at a time. With `messageId` the caller must be able to read the message. The job `chat-reminders` (every 5 minutes) sends a `chat_reminder` notification linking to the message |
| GET | `/api/v1/chat/reminders` | Any signed-in person | The caller's reminders that have not gone off, soonest first |
| DELETE | `/api/v1/chat/reminders/:id` | Owner of the reminder | Cancels it (sets `canceled_at`) |
| POST | `/api/v1/conversations/:id/scheduled` | Anyone who may post in the conversation | Schedules a text message: `{ text, sendAt }`. At least a minute ahead, at most 366 days, 20 waiting at a time. Only its author sees it until it is sent |
| GET | `/api/v1/chat/scheduled` | Any signed-in person | The caller's scheduled messages that are not sent yet, soonest first |
| GET | `/api/v1/cards/lookup?refs=` | Any signed-in person | Title, project, lane and done state for card references ("SCR-42", comma separated, up to 20, any case) so chat can draw them as chips. Only cards the caller may open (a member of the project, or an Admin; archived cards left out). Others are simply missing from the answer, so it never confirms a card exists. 3 queries at most |
| GET | `/api/v1/chat/groups` | Any signed-in person | Live user groups with their active members: `{ id, name, handle, memberIds, createdBy }` |
| POST | `/api/v1/chat/groups` | Any signed-in person | Makes a group: `{ name, handle, memberIds }`. The handle is 2 to 30 lowercase letters, numbers, dashes or underscores, unique among live groups, and not `everyone`, `here`, `channel` or a person's first name (409). Up to 200 active people. Audited (`chat.group_created`) |
| PATCH | `/api/v1/chat/groups/:id` | Any signed-in person | Changes the name and or the members (the handle stays). Audited (`chat.group_changed`) |
| DELETE | `/api/v1/chat/groups/:id` | Any signed-in person | Soft-deletes the group, which frees its handle. Audited (`chat.group_deleted`) |

A group mention (`@leads`) is expanded to the members' ids by the conversation's Durable Object when the message is stored, so it notifies like a person mention: only members who can see the channel, and only the audience of a secret message.
| DELETE | `/api/v1/chat/scheduled/:id` | Author | Cancels it (sets `canceled_at`) |

The job `scheduled-messages` (every 5 minutes, 6 a run) posts due messages as their author through the normal posting path, after checking again that the author is active, can read the conversation and may post. If not, the message is marked failed and the author gets a notification.
| GET / POST / DELETE | `/api/v1/me/saved-messages` | M | Saved messages. *Planned* |
| POST | `/api/v1/conversations/:id/export` | S | Export of any conversation, private ones included. *Audited*. *Planned* |
| GET (upgrade) | `/ws/conversations/:id` | Member of conversation | Live events: `message`, `message_updated` (edit, delete, reaction, pin), `typing`, and `read` (`{ personId, at, threadRootId }`; null for the conversation itself). The client reconnects with backoff from 1 to 30 seconds |

### Log Book

`:weekStartOn` is the week's Sunday (Dhaka) as `YYYY-MM-DD`, or `current` for this week.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/me/logbook?count=` | M | My weeks with status, newest first, this week included; `count` weeks back |
| GET | `/api/v1/me/logbook/missing` | M | Past weeks not logged, oldest first (`{ weekId, start, end }[]`); empty for the CEO. Drives the sign-in modal |
| GET | `/api/v1/me/logbook/:weekStartOn` | M | One week of my log: lines, status, submitted time, edit count |
| PUT | `/api/v1/me/logbook/:weekStartOn` | M | Body `{ lines, submit }`. Save draft (`submit: false`) or submit (a submission after Thursday 23:59 Dhaka is Late). After submission a save is kept as an edit in the history |
| GET | `/api/v1/me/logbook/:weekStartOn/suggestions` | M | Lines from the cards the caller is assigned to, up to 20: Done and approved first (`Done and approved by <whoever moved it to Done>: REF title (Project)`, counted in the week it was approved), then in review (`Done, waiting for review: ...`), then in progress (`In progress: ...`). Each has `status` `done`, `review` or `progress`. Then To do cards (`To do: REF title (Project)`, `status` `todo`). A lane is review when its name contains "review", in progress when it contains "progress", "doing" or "working" |
| GET | `/api/v1/me/logbook/:weekStartOn/history` | M | Versions of my entry for that week |
| GET | `/api/v1/logbook/grid?entity=&weeks=` | A | People by weeks (6 or 10): submitted, late, missing, exempt |
| POST | `/api/v1/logbook/reminders` | S | Body `{ entity? }`. Email everyone in an entity who has missing weeks; returns `{ sent }` |
| GET | `/api/v1/users/:id/logbook?count=` | A, or self | A person's Log Book |
| GET | `/api/v1/users/:id/logbook/:weekStartOn` | A, or self | One week of a person's log |
| GET | `/api/v1/users/:id/logbook/:weekStartOn/history` | A, or writer | Edit history for that week |

### Leave

Days are Dhaka day keys (`YYYY-MM-DD`); amounts are integer half days (`halfDays`, 1 day = 2). Counting skips Friday, Saturday and company holidays (maternity counts every day). The Who column shows the least level that may call. Rules: [leave plan](../01-product/leave-plan.md), [decision 0017](../17-decisions/0017-leave-management.md).

| Method | Path | Who | What |
| --- | --- | --- | --- |
| GET | `/api/v1/leave/me?year=` | M | `{ year, balances, requests }`: my balance per type I can ask for (`yearlyHalfDays`, `adjustmentHalfDays`, `usedHalfDays`, `pendingHalfDays`, `leftHalfDays`; `null` days left for Unpaid) and my requests, newest first |
| GET | `/api/v1/leave/calendar?from=&to=&entity=` | M | `{ from, to, entries, holidays }` for at most 100 days. Members and Admins get approved leave as `redacted: true` (no `type`, no `reason`, no pending); Superadmins, and the person for their own, get both, and pending too. `entity`: `all`, `solutions`, `lab` |
| GET | `/api/v1/leave/availability?userIds=a,b,c&from=&to=` | M | Leave warnings for forms (`LeaveAvailability`): `{ from, to, onLeave: [{ userId, name, days }], inactive }`. `userIds` is 1 to 50 ids (blanks and repeats dropped, unknown ids ignored), at most 62 days counting both ends, `from` on or before `to` (else `invalid_input`). `onLeave` lists people with approved, full-day leave on a working day (Sunday to Thursday, not a holiday) in the range, as Dhaka day keys. Redacted the same for every viewer: name and days only, never the type, reason or request id; pending requests never count. `inactive` lists asked-about ids whose account is deactivated, who are left out of `onLeave` |
| GET | `/api/v1/leave/preview?typeId=&start=&end=&part=` | M | `{ halfDays, leftHalfDays, afterHalfDays, overBalance, overlap, problem }` for the form. A refusal comes back in `problem`, not as an error |
| POST | `/api/v1/leave/requests` | M | Body `{ typeId, start, end, part?, reason, attachmentFileId?, coverUserId? }`. `part`: `full` (default), `am`, `pm` (single day only). Reason 3 to 500 characters. Starts from today. Pending; Superadmins get a notification, email and push. `invalid_input` for an unknown, retired or not-enabled type, no working days, overlap with a pending or approved request, or going over the balance (not Unpaid), with the days left in the message |
| POST | `/api/v1/leave/requests/:id/withdraw` | M, owner | Pending only (`conflict` otherwise) |
| POST | `/api/v1/leave/requests/:id/restore` | M, owner | Undo on withdraw: the same request goes back to pending. Only the person (`not_found` for anyone else), only within 10 minutes of withdrawing, only a request they withdrew while pending (not declined, cancelled, or withdrawn by offboarding), and only while the days are still ahead (Dhaka), free of their other pending or approved leave and within the balance. Each failure is `conflict` with a message that says what to do. Writes a `restored` history row and notifies the Superadmins again, as asking does, in one batch |
| POST | `/api/v1/leave/requests/:id/cancel` | M, owner; S any | Body `{ note? }`. Approved only. The person before the first day; from the first day on, `forbidden` unless a Superadmin. *Audited* (`leave.cancelled`) when a Superadmin does it. Notifies the other side |
| GET | `/api/v1/leave/requests?status=` | S | Pending first (soonest start), then the rest newest first, 80 of each at most. `status`: one status or `decided` |
| GET | `/api/v1/leave/requests/:id` | M, owner; S any | `{ request, balances, overlapping, history }`. `overlapping` (other people's leave on those days) and every balance type are for Superadmins. Anyone else gets `not_found` |
| POST | `/api/v1/leave/requests/:id/approve` | S | Body `{ note? }`. Checks the balance again. Not your own request unless you are the only active Superadmin, then `selfApproved`. *Audited* (`leave.approved`). Notifies the person |
| POST | `/api/v1/leave/requests/:id/decline` | S | Body `{ note }` (3 to 300 characters, required). Not your own. *Audited* (`leave.declined`). Notifies the person |
| POST | `/api/v1/leave/records` | S | Leave taken without asking: same body plus `userId`, any date, approved at once, `recordedBy` set. Not for yourself. *Audited* (`leave.recorded`) |
| GET / POST / PATCH | `/api/v1/leave/types`, `/api/v1/leave/types/:id` | M read; S write | Members get the types they can ask for (maternity only when enabled for them); Superadmins get all, retired too. Create body `{ name, code, yearlyHalfDays (null = no limit), counts, needsEligibility, requiresNoteOverDays }`; patch also takes `retired` and `position`. Types are retired, never deleted; a taken code is `conflict`. *Audited* (`leave.type_changed`) |
| GET | `/api/v1/leave/holidays?year=` | M | Company holidays for a year: `{ id, day, name, entityId }` (`entityId` null = both) |
| POST / PATCH / DELETE | `/api/v1/leave/holidays`, `/api/v1/leave/holidays/:id` | S | Body `{ day, name, entityId? }`. Delete is soft (204). *Audited* (`leave.holiday_changed`) |
| GET | `/api/v1/leave/people/:id?year=` | S | `{ person, year, balances, eligibleTypeIds, adjustments }` for the Settings tab |
| POST | `/api/v1/leave/adjustments` | S | Body `{ userId, typeId, year, halfDays (+ or -, not 0), note }`. Append-only. Returns the person's settings. *Audited* (`leave.adjusted`) |
| PUT | `/api/v1/leave/eligibility` | S | Body `{ userId, typeId, eligible }`. Only for a type that needs it (maternity). *Audited* (`leave.eligibility_changed`) |

Attachments: upload with `POST /api/v1/files/upload-url` and `ownerModule: "leave"` (10 MB), then pass the id as `attachmentFileId`. The file must be the uploader's own and confirmed. Only the person and Superadmins can open it with `GET /api/v1/files/:id/url`; a Superadmin opening someone else's is audited (`leave.attachment_viewed`).

Notification kinds: `leave_requested` (to Superadmins), `leave_decided` (to the person, also when leave is recorded for them), `leave_cancelled`. Settings row `leave` (in-app, email and push on by default). Links: `/leave/?tab=requests&request=<id>` for Superadmins, `/leave/?request=<id>` for the person.

Log Book: a week whose Sunday to Thursday days are all approved full-day leave or holidays is not Late or Missing (it reads `exempt` when nothing was submitted) and gets no Friday reminder. The Log Book asks the leave module through `fullyOnLeaveWeeks()`.

### Finance

Client module: `finance`. Finance records are never deleted or silently overwritten: an edit keeps the old and new values in `transaction_history`, and a mistaken transaction is voided. Every Superadmin read of fund or request data is *audited* (`finance.record_viewed`). Salaries are never written to logs.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/finance/overview?entity=` | S | All funds combined for `all`, `solutions` or `lab`: received, spent, balance, this and last month, pending requests, funds, and the last six months with their status. *Audited* |
| GET | `/api/v1/funds?entity=` | S | Funds with their budget heads, totals and sheet details (`status`, `code`, `project`, `pi` or `piName`, `assistants`, `awardId`). *Audited* |
| POST | `/api/v1/funds` | S | Body `{ name, type, source, entityId, totalPoisha, startsOn, endsOn, status?, code?, projectId?, piUserId?, piName?, assistantIds?, awardId?, heads? }`. Create a fund (grant). Without `heads` it gets the finance sheet's five: RA salary, Equipment, Data collection, Transportation, Others. `code` (2 to 8 letters or digits, unique, else `conflict`) numbers expenses `EXP-<code>-001`. *Audited* (`finance.fund_created`) |
| GET | `/api/v1/funds/:id` | S | Fund sheet: totals, heads and every transaction, voided ones included. *Audited* |
| PATCH | `/api/v1/funds/:id` | S | Same body. Changes the details; `assistantIds` replaces the assigned RAs; `heads` with an `id` change that head, without one add a head (none are removed). Setting a code numbers every expense that has none, oldest first. Writes `fund_history`. *Audited* (`finance.fund_edited`) |
| POST / PATCH | `/api/v1/funds/:id/budget-heads`, `/api/v1/budget-heads/:id` | S | Budget heads on their own. *Planned* (heads are set through the fund body for now) |
| POST | `/api/v1/funds/:id/transactions` | S | Add income or an expense (expenses need a budget head). `conflict` in a closed month. *Audited* |
| PATCH | `/api/v1/transactions/:id` | S | Change a transaction; history keeps the old values. `conflict` when the old or new date is in a closed month. *Audited* |
| POST | `/api/v1/transactions/:id/void` | S | Body `{ reason }`. Voids a transaction: it stays on the sheet and counts for nothing. `conflict` in a closed month. *Audited* |
| GET | `/api/v1/transactions/:id/history` | S | Change history. *Audited*. *Planned* |
| GET | `/api/v1/finance/months` | S | The last six months, oldest first, with income, expense and status |
| POST | `/api/v1/finance/months/:month/close` | S | Close an ended month (`YYYY-MM`). Earlier months must be closed first. *Audited* |
| POST | `/api/v1/finance/months/:month/reopen` | S | Body `{ reason }`. Reopen a closed month; the reason is kept. *Audited* |
| GET | `/api/v1/funds/:id/export?format=csv` | S | `{ fileName, csv }`: the fund sheet as CSV for funders, amounts in taka with two decimals. The page downloads it; Excel and PDF are built in the browser. *Audited* |
| GET | `/api/v1/me/expense-requests` | M | My requests, newest first |
| GET | `/api/v1/me/expense-requests/options` | M | Projects, categories and budget heads the request form may offer me |
| POST | `/api/v1/me/expense-requests` | M | Body `{ purpose, amountPoisha, expenseDate, category, projectId?, projectOther?, receipt }`. `category` is `data_collection`, `transportation`, `equipment` or `other`. Exactly one of `projectId` (one of my projects) and `projectOther` (not blank, up to 120 characters). Submit a request (notifies Superadmins) |
| DELETE / POST | `/api/v1/me/expense-requests/:id`, `.../restore` | M (requester) | Withdraw a pending request (soft delete) and Undo |
| GET | `/api/v1/expense-requests?status=&entity=&project=` | S | All requests, pending first, then newest. *Audited* |
| GET | `/api/v1/expense-requests/:id` | M (own), S (any) | One request. Others get `not_found`. *Audited* when a Superadmin opens someone else's |
| POST | `/api/v1/expense-requests/:id/approve` | S, not the requester | Approve a pending request. *Audited* |
| POST | `/api/v1/expense-requests/:id/reject` | S | Body `{ reason }`, shown to the requester. Pending only. *Audited* |
| POST | `/api/v1/expense-requests/:id/mark-paid` | S | Body `{ fundId, budgetHeadId }`. Approved, or pending (Pay now: approves and pays in the same batch, never the requester's own). Records the expense in that fund and head, dated today (Dhaka), in the same batch. *Audited* |
| GET | `/api/v1/me/expense-account` | M | My expense account: `{ rows: [{ person, project, totalPoisha, paidPoisha, duePoisha, requests }], totalPoisha, paidPoisha, duePoisha }`. Approved and paid requests only, per project (`project: null` is Other). Separate from salary |
| GET | `/api/v1/expense-accounts?entity=&project=` | S | Every member's expense account, sorted by project (Other last), then member. `project=other` lists requests not for a project. *Audited* |
| GET | `/api/v1/me/salary` | M | My salary months, newest first, with payment status |
| GET | `/api/v1/me/salary/:id` | M | One of my payslips with its lines |
| GET / POST | `/api/v1/users/:id/salaries` | S | Set salary. *Audited*. *Planned* |
| POST | `/api/v1/salary-payments` | S | Record payments (creates payslip drafts). *Audited*. *Planned* |

### Fund tracker

**T** below means Superadmins and the people a Superadmin gave the Fund tracker to (`user.fund_tracker_access`, set with the access routes below); everyone else gets `forbidden`. Approving stays Superadmin only (**S**), because it opens a fund in Finance. Cards are archived, never deleted; every change writes `fund_opportunity_history`.

Notification kind `fund_call_assigned` (no settings row, always on): "Misbah Khan handed you the funding call ICT Innovation Fund", with an email and a push. It is sent when the owner changes (tracker edit) and when offboarding hands a call over. Nothing is sent when you give a call to yourself. The link is `/fund-tracker/?card=<id>`; a new owner who cannot open the tracker gets the news with no link. Deadline reminders (`fund_deadline`) follow the same rule.

| Method | Path | Who | What |
| --- | --- | --- | --- |
| GET | `/api/v1/fund-opportunities?entity=` | T | Every card not archived, by stage (`found`, `applying`, `applied`, `approved`, `rejected`) then position |
| POST | `/api/v1/fund-opportunities` | T | Body `{ title, funder, type, entityId, amountPoisha, closesOn?, link?, ownerId?, projectId?, notes?, stage? }`. `type`: `grant`, `fellowship`, `award`, `investment`, `contract`, `other`. Starts in Found |
| PATCH | `/api/v1/fund-opportunities/:id` | T | Same body, changes the details. A new `ownerId` (not yourself) notifies the new owner with `fund_call_assigned`, in the same batch |
| POST | `/api/v1/fund-opportunities/:id/move` | T | Body `{ stage, index?, reason? }`. Not to Approved; an approved card cannot move (`conflict`). Applied stamps `appliedOn`; Rejected keeps `reason` |
| POST | `/api/v1/fund-opportunities/:id/approve` | S | Body `{ name?, totalPoisha, startsOn, endsOn, code? }`. Opens the fund in Finance and approves the card in one batch. A taken code is `conflict` and nothing changes. *Audited* (`finance.opportunity_approved`) |
| DELETE / POST | `/api/v1/fund-opportunities/:id`, `.../restore` | T | Archive and Undo |
| GET | `/api/v1/fund-opportunities/:id` | T | The card with `files` (not removed, newest first) and `history` (last 50, newest first, each `{ action, summary, actor, at }` with the summary in words) |
| POST | `/api/v1/fund-opportunities/:id/files` | T | Body `{ kind, file: { name, sizeBytes, contentType, fileId? } }`. `kind`: `call`, `draft`, `submitted`, `other`. `fileId` is the viewer's own upload from `POST /api/v1/files/upload-url` with `ownerModule: "fund_call"` (25 MB), else `invalid`. Returns the detail |
| DELETE / POST | `/api/v1/fund-opportunities/:id/files/:fileId`, `.../restore` | T | Removes a file from the call (kept in storage) and Undo. `:fileId` is the attachment id from the detail. Returns the detail |
| GET | `/api/v1/fund-tracker/access` | S | `{ people, candidates }`: the Members and Admins who have the Fund tracker, and every active Member and Admin it can be given to, by name. Superadmins always have it and are not listed |
| PUT | `/api/v1/fund-tracker/access` | S | Body `{ userIds }` (up to 200) replaces the list. Takes effect on the next request. A Superadmin in the list is `invalid`; an unknown or inactive person is `not_found`. *Audited* (`finance.fund_tracker_access_changed`, who was added and removed). Returns the same as GET |

### Git Organizer

**G** below means people who may use the Git Organizer: Admins and Superadmins unless a Superadmin took it away, and Members a Superadmin gave it to (`user.git_organizer_access`). Everyone else gets `forbidden`. `GET /me` carries `gitOrganizerAccess` only when a Superadmin made a choice for the person.

| Method | Path | Who | What |
| --- | --- | --- | --- |
| GET | `/api/v1/git-organizer` | G | `{ organization, projects, repositories, sync: { configured, lastSyncedAt, problem } }`. A repository in no live git project has `gitProjectId: null`. `problem`: `rejected`, `no_organization`, `rate_limited`, `unreachable`, `too_many` or null |
| POST | `/api/v1/git-organizer/refresh` | G | Reads GitHub now, unless it was read in the last 30 seconds. Same answer as above; a failure is in `sync.problem` and the list stays. 503 with `notConfigured` when there is no `GITHUB_TOKEN` |
| PUT | `/api/v1/git-organizer/order` | G | Body `{ ids }`: the viewer's own order of the git projects. 204 |
| POST | `/api/v1/git-organizer/projects` | G | Body `{ name, description?, opsProjectId? }`. A name in use is `conflict`. Linking needs access to that project |
| PUT | `/api/v1/git-organizer/projects/:id` | G | Same body, replaces all three |
| DELETE / POST | `/api/v1/git-organizer/projects/:id`, `.../restore` | G | Archive (204) and Undo. Its repositories read as Unsorted meanwhile |
| POST | `/api/v1/git-organizer/place` | G | Body `{ repositoryIds, gitProjectId }`; null is Unsorted. 204 |
| PATCH | `/api/v1/git-organizer/repositories/:id` | G | Body `{ environment?, version?, note? }`. `environment` is `production` or `development` (shown as Dev). `version` is no longer used by the app. Left out stays, null clears |
| GET | `/api/v1/git-organizer/linked?projectId=` | G + P | The git projects linked to a project, each with its `repositories` |
| GET | `/api/v1/git-organizer/access` | S with G | `{ people, candidates }`, without the viewer |
| PUT | `/api/v1/git-organizer/access` | S with G | Body `{ userIds }` replaces the list, any level. The viewer's own access never changes. *Audited* (`git_organizer.access_changed`) |

The job `git-sync` (every 5 minutes) reads GitHub once an hour.

### Document Hub

Client module: `documents`. Members see only their own issued documents and uploads; Admins and Superadmins see everyone's. An Admin or Superadmin opening someone else's document is *audited* (`document.viewed`), and the response says so with `viewAudited: true`. PDFs are rendered in the browser from the issued data (decision 0005).

**Types and fields.** 26 types. `subject: "person"` types (HR letters, payslips, requisitions, advance settlements) are issued to someone in Big Brain, who finds them under My documents. `subject: "none"` types (office order, payment voucher, money receipt, work order, purchase order, quotation, invoice, certificate of participation) are not tied to a person; `partyField` names the field that says who they are for (payee, client, vendor, audience), and their title adds it: "Invoice, Delta Clinic Ltd". Field kinds are `text`, `longtext`, `date` (`YYYY-MM-DD`), `month` (`YYYY-MM`), `money` (integer poisha), `number` (0 or more, decimals allowed, such as a VAT rate), `choice` (one of the field's `options`) and `items` (a JSON string of up to 30 rows `{ description, unit, quantity, unitPrice }`, quantity with at most two decimals, price in poisha). Besides field ids, `fields` may hold `t:<key>` keys (the issuer's own wording for a piece of template text, at most 2,000 characters) and `o:<option>` keys (page options such as `o:vat` and `o:nsuSeal`: `0` is off, `1` or missing is on). Each value is at most 16,000 characters, with at most 200 keys and 64,000 characters of text in all. Reference departments are `HR`, `FIN`, `ADM` (orders, notices, participation certificates), `PRC` (procurement) and `SAL` (sales); every department shares one counter per entity per Dhaka year.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/document-types` | A | Types with their fields, `department`, `subject` (`person` or `none`), `partyField` for `none` types, and which entity templates exist |
| GET | `/api/v1/me/documents` | M | `{ documents, uploads }`: my issued and revoked documents and my uploaded files. Never drafts |
| POST | `/api/v1/me/documents/uploads` | M | Body `{ title, kind, fileName, size, mimeType }`. Adds a file to my own folder (CV, NID scan, signed contract). Private. The response also carries `fileId`, `uploadUrl` and `expiresAt`: `PUT` the bytes to `uploadUrl`, then `POST /api/v1/files/:fileId/confirm` |
| GET | `/api/v1/documents/uploads/:id/url` | M (own), A (any) | Download URL for an uploaded file (`?download=1` to save it). *Audited* (`document.viewed`) when it is someone else's |
| GET | `/api/v1/documents?entity=&type=&personId=&status=&q=` | A | Every document, drafts included, newest first. `q` matches title, reference, person and party |
| GET | `/api/v1/documents/:id` | M (own issued), A (any) | One document. *Audited* when it is someone else's (documents not tied to a person are nobody's, so they are not) |
| GET | `/api/v1/documents/signers` | A | `DocumentSignerOption[]`: active Superadmins, `{ userId, name, title (their role name), signatureFileId, avatarUrl? }`, sorted by name. One query |
| POST | `/api/v1/documents/prefill` | A | Body `{ typeId, entityId, personId? }`. Field values from the person's profile and Finance records, the next reference number and the signatory. `personId` is required for `person` types (else 400 `invalid_input`) and ignored for `none` types, which get empty `fields`. 400 when the entity has no template for the type. *Audited* (reads the person's records) for `person` types only |
| POST | `/api/v1/documents` | A | Body `{ typeId, entityId?, personId?, fields }`. Create a draft. For `none` types `personId` is ignored and the party value is stored for search |
| PATCH | `/api/v1/documents/:id` | A | Update a draft. `conflict` once issued |
| DELETE / POST | `/api/v1/documents/:id`, `.../restore` | A | Discard a draft (soft delete) and Undo. Issued documents cannot be discarded |
| POST | `/api/v1/documents/:id/issue` | A | Body `{ fields?, requestId?, signatoryUserId? }`. `signatoryUserId` (from `GET /api/v1/documents/signers`) must be an active Superadmin, else 400 `invalid_input`; their name, role name and signature file id are copied onto the document at issue time, so later changes never alter it. Left out: the entity's default signatory, as before. Assigns the next reference number for the entity and year (counter and document in one batch), stores a SHA-256 hash of the issued data, locks it and notifies the person. `person` types need a person on the draft; `none` types never have one and notify nobody. *Audited* |
| POST | `/api/v1/documents/:id/revoke` | A | Body `{ reason }`. Revokes an issued document; it stays on record and the verify page shows it as revoked. Cannot be undone. *Audited* |
| POST | `/api/v1/documents/:id/revise` | A | Start a corrected revision; the old one stays on record. *Audited*. *Planned* |
| GET | `/api/v1/verify/:referenceNumber` | public | Data for the QR verify page: type, entity, issue date, holder initials, status. Never the content. For documents not tied to a person the initials are the party's ("D. C. L." for Delta Clinic Ltd), or empty. The reference is URL-encoded, so `BMS/HR/2026/0142` arrives as one segment (`BMS%2FHR%2F2026%2F0142`). `not_found` for an unknown reference. Rate limited per IP |
| POST | `/api/v1/people/:id/files` | A | Body `{ title, kind, fileName, size, mimeType, categoryId?, entity?, projectId?, expiresOn?, notes?, tags? }`. An Admin or Superadmin adds a file to someone's folder (10 MB). The response carries `uploadUrl`: `PUT` the bytes to it |
| POST | `/api/v1/me/documents/uploads/:id/changes/dismiss` | M (own) | Hides the notice about a Superadmin renaming or moving my file. `uploads[].changes` in `GET /me/documents` lists undismissed changes from the last 30 days |

**The organised Hub.** One list over issued letters (`kind: "issued"`), people's files (`"upload"`) and organisation files (`"library"`: MoUs, NDAs, contracts, funding documents, invoices). Each item is filed under one category (admin-managed, one level of sub-categories) and carries any number of tags (lower case). Issued documents file themselves by type: HR letters (payslips to Payroll), Finance (payment vouchers, money receipts, cash advance requisitions, advance settlements), Procurement (purchase requisitions, work orders, purchase orders), Sales (quotations, invoices) and Administration (office orders, certificates of participation). People's files go to Personal files. For issued documents not tied to a person, `counterparty` is the party. Confidential organisation files are for Superadmins only: they never appear for Admins in lists, counts, details or file links, and opening one is *audited*. Nothing is deleted: people's and organisation files are archived and restored.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET / POST | `/api/v1/document-categories` | A | Every category in order (retired ones included); body `{ name, parentId? }` adds one. Sub-categories go one level deep |
| PATCH | `/api/v1/document-categories/:id` | A | Body `{ name?, position?, retired? }`. A retired category keeps its documents and takes no new ones |
| GET | `/api/v1/hub/items?view=&categoryId=&entity=&personId=&projectId=&tag=&kind=&status=&q=&sort=&cursor=&limit=` | A | `{ items, nextCursor, total }`. `view` is `all`, `drafts`, `expiring` (within 30 days), `confidential` (Superadmin) or `archived`. A top-level `categoryId` includes its sub-categories. `q` matches title, reference, person, counterparty, file name, tags and notes. Default 30 a page, at most 100 |
| GET | `/api/v1/hub/counts?entity=` | A | Counts for the rail: views, each category, people and tags |
| GET | `/api/v1/hub/items/:kind/:id` | A | One item. Organisation files include every file version (`files`, newest first) |
| PATCH | `/api/v1/hub/items/:kind/:id` | A | Body: any of `title, categoryId, entity, personId, projectId, opportunityId, counterparty, signedOn, expiresOn, notes, tags, confidential, archived`. Issued letters take only the filing fields (`categoryId, projectId, opportunityId, notes, expiresOn, tags`). Renaming or moving someone else's own file is Superadmin only and writes a change notice for them. `confidential` is Superadmin only. *Audited* (`document.organised`) |
| POST | `/api/v1/hub/bulk` | A | Body `{ items: [{ kind, id }], categoryId?, addTags?, removeTags?, archived? }`, up to 200. Returns `{ updated, skipped }`: items the viewer may not change that way are skipped, never failed |
| POST | `/api/v1/library` | A | Body `{ title, categoryId, entity: "solutions" \| "lab" \| "both", counterparty?, personId?, projectId?, opportunityId?, signedOn?, expiresOn?, notes?, tags?, confidential? }`. A new organisation file, without files yet |
| POST | `/api/v1/library/:id/files` | A | Body `{ fileName, size, mimeType }` (25 MB). A new version; earlier ones are kept. `PUT` the bytes to `uploadUrl` |
| GET | `/api/v1/library/files/:fileId/url` | A, M (own projects) | Download URL for one version (`?download=1` to save it). Members may open files linked to a project they belong to (never confidential or archived). *Audited* when the file is confidential |
| GET | `/api/v1/hub/items/:kind/:id/history` | A | What happened to an item, newest first, at most 60: filing changes and views (from the audit log) and, for letters, drafting, issue and revoke. `[{ id, at, actor, text }]` |
| GET | `/api/v1/storage` | S | The storage meter: `{ usedBytes, limitBytes (10 GB), warnBytes (8 GB), files, modules: [{ module, label, bytes, files }] }` |
| GET | `/api/v1/storage/files` | S | Every stored file: `{ id, name, module, moduleLabel, entity, project, owner, uploadedAt, size, sha256, storageKey, path }`, where `path` is the readable export path. *Audited* (`storage.exported`) |
| POST | `/api/v1/storage/export` | S | Body `{ count }`. Records the start of an export in the audit log |
| GET | `/api/v1/storage/files/:id/url` | S | Download URL for any stored file, for the export (`?download=1` to save it) |

`GET /api/v1/me/documents` also returns `projectFiles`: organisation files linked to projects I belong to, read only. Past 8 GB the `document-expiry` job tells every Superadmin once a month (`storage_warning`).

The `document-expiry` job (every 5 minutes, sends between 09:00 and 10:00 Dhaka) tells every Superadmin 30 days and 7 days before an organisation file, a person's file or an issued letter expires: in-app, email and push (`document_expiring`, preference `document_expiry`). Each reminder goes once.

### Search

Client module: `search`.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/search?q=` | M | Global search for the command menu. `q` is trimmed and must be 2 to 80 characters (else 400 `invalid_input`). Returns `SearchResult[]` (`{ kind, id, title, subtitle?, href }`), at most 8 per kind, in the fixed order person, project, card, meeting, channel, document, fund, funding_call. Each kind asks its own module, which applies its own visibility rule: **people** whose profile the viewer may open (active only, by name or email); **projects** the viewer is a member of (all for Admins and Superadmins), by name or key; **cards** (not archived) of those projects, by reference or title, an exact reference first; **meetings** the viewer organizes, is invited to or sees through a project (all for Admins and Superadmins), one result per series; **channels** the viewer can read, by name only (never DMs, never message bodies, no Durable Object call); **documents** by type name, reference number or party (payee, client, vendor) (all live documents for Admins and Superadmins, opening in the Document Hub; otherwise only the viewer's own issued or revoked ones); **funds** and **funding calls**, Superadmin only. `href` is the web page of the item (`homeRoutes` in `packages/shared`). About 13 D1 queries in all (people 1 to 3, projects 1, cards 1, meetings 2, channels 1, documents 1, funds 1, funding calls 1). Matching uses `instr(lower(col), ...)`, not LIKE, because D1 refuses a LIKE pattern over 50 bytes |

### Dashboards

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/me/home` | M | Home for the signed-in person (`HomeSummary`): my cards overdue or due within 7 days, this week's Log Book state and missing weeks (null for the CEO), my meetings today and in the next 7 days, unread notification count; `approvals` (`HomeApprovals`) is the one approvals inbox: `items` (at most 10, a union by `kind`) holds `expense` (waiting expense requests, Superadmins), `leave` (pending leave requests with requester, type name, `from`, `to`, `days`, Superadmins) and `fund_deadline` (funding calls still Found or Applying that close from today up to 7 days ahead, Dhaka: `id`, `title`, `funder`, `closesOn`; Superadmins see all, anyone else only calls they own). Requests come oldest first, then calls soonest first. `count` covers everything waiting across all kinds, `expenseCount`, `totalPoisha` and `waiting` (oldest three) stay expense only. Null for anyone who is not a Superadmin and owns no closing call |
| GET | `/api/v1/dashboard?entity=` (`all`, `solutions` or `lab`) | A | `EntityDashboard`: stats, active projects with status, Lead and Overseer, overdue cards, Log Book grid for the last 6 weeks (CEO never listed), meetings in the next 7 days, team; `finance` (funds with budget heads), `approvals` and `recentDocuments` are filled for Superadmins and null for Admins. Unknown `entity` is `invalid_input` |

### Notifications

Client modules: `notifications` (the notification center) and `people` (preferences and push).

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/me/notifications?filter=&cursor=&limit=` | M | Notification center, newest first, as `{ items, nextCursor, total }`. `filter`: `unread`, `mentions` (@mentions), `approvals` (expense request submitted, approved, rejected, paid), `logbook` (missing-week reminders); none means all. `limit` 1 to 100, default 20 |
| GET | `/api/v1/me/notifications/unread-count` | M | `{ count }` for the bell badge |
| POST | `/api/v1/me/notifications/read` | M | Mark read: `{ ids: [...] }`, `{ all: true }` or `{ link }` (every one that opens this link) |
| GET | `/api/v1/me/notifications/projects` | M | `{ items }`: the viewer's unread notifications that open a card or a chat, newest first, at most 300. The Projects list counts them per project |
| POST | `/api/v1/me/notifications/unread` | M | Mark unread again (Undo after Mark all read): `{ ids: [...] }` |
| GET | `/api/v1/me/notification-preferences` | M | One row per event with an `inApp`, `email` and `push` cell: `on`, `off`, `always` (sent by rule) or `unavailable` |
| PATCH | `/api/v1/me/notification-preferences` | M | Body `{ changes: [{ event, channel, enabled }] }`. Returns all rows. Changing an `always` or `unavailable` cell is `invalid_input` |
| POST | `/api/v1/me/push-subscriptions` | M | Register this browser (`PushSubscription.toJSON()`) |
| DELETE | `/api/v1/me/push-subscriptions/:id` | M | Remove a browser (soft delete). *Planned* |
| PUT | `/api/v1/me/notification-settings` | M | Quiet hours for push. *Planned* |
| GET | `/api/v1/push/public-key` | M | VAPID public key. *Planned*: the web app reads it from `NEXT_PUBLIC_VAPID_PUBLIC_KEY` |

### Guest meetings

Links for people outside Big Brain (decision 0021). Two routes are public (no session): they are rate limited by IP and by meeting through `login_throttle`. A guest's token comes from `join` and goes in the `X-Guest-Token` header on room calls and in `?guest=` on the room socket. The room routes under `/v1/voice/rooms/:id/*` (read, join, leave, tracks, moderation) accept either a guest token for that meeting or a signed-in person; a guest cannot moderate, and a waiting guest (token with `a = 0`) is refused with 403 until admitted.

| Method and path | Who | What |
| --- | --- | --- |
| `GET /v1/guest-meetings/info?code=` | Public | `{ id, title, hostName (first name), needsPassword, accessMode, startsAt, endsAt, state, turnstileSiteKey }`; `state` is `open`, `early` (before the 10-minute window) or `ended`. 404 for an unknown code. 90 requests per IP per 10 minutes |
| `POST /v1/guest-meetings/join` `{ code, name, password?, guestToken? }` | Public | `{ status: waiting or admitted or denied, guestToken, guestId, name, roomId, title }`. First call checks the password (403 wrong, 429 after 8 wrong tries per IP and meeting or 40 per meeting; 409 if ended or not yet open). Calling again with `guestToken` keeps the guest and returns the host's answer. When `TURNSTILE_SECRET` and `TURNSTILE_SITE_KEY` are set, the first call needs `turnstileToken` (403 without a valid one) |
| `POST /v1/guest-meetings` `{ title, startsAt?, endsAt?, password?, accessMode, maxPeople, guestChat, joinMuted }` | Admin, Superadmin | 201 `GuestMeeting` with `joinUrl` and the password. 400 if the end is past or before the start. Audited (`guest_meeting.created`) |
| `GET /v1/guest-meetings` | Admin, Superadmin | The viewer's meetings (every meeting for a Superadmin); ended ones stay a day |
| `GET /v1/guest-meetings/:id` | Host, Superadmin | One meeting; 404 for anyone else |
| `POST /v1/guest-meetings/:id/end` | Host, Superadmin | Ends it and sends everyone out. 409 if already ended. Audited (`guest_meeting.ended`) |
| `DELETE /v1/guest-meetings/:id` | Host, Superadmin | Removes it from the list (soft delete). A running meeting is ended for everyone first. Audited (`guest_meeting.deleted`). The link then answers "not found" |
| `GET /v1/guest-meetings/:id/waiting` | Host, Superadmin | `{ items: { guestId, name, at }[] }` |
| `POST /v1/guest-meetings/:id/waiting` `{ guestId, decision: admit or deny }` | Host, Superadmin | The updated waiting list; 404 if the guest left. Audited (`guest_meeting.guest_decided`) |

| `PATCH /v1/guest-meetings/:id` `{ password?: string or null, regenerateLink?: boolean }` | Host, Superadmin | Changes or removes the password, and/or makes a new link (the old code answers 404 at once). At least one field. People already admitted stay. Returns the `GuestMeeting`. Audited (`guest_meeting.updated`) |
| `POST /v1/guest-meetings/:id/invite` `{ emails (1 to 20), includePassword?, note? }` | Host, Superadmin | Queues one email per address (lowercased, repeats dropped) in the outbox; the body has the link, optionally the password, the note, and an Add to Google Calendar link when the meeting has a start time. Returns `{ sent }` |
| `GET /v1/guest-meetings/usage` | Superadmin | `{ month (Dhaka), meetings, hours, personHours, estimatedGb, freeGb }`; estimated at 1.3 GB per person hour |
| `POST /v1/guest-meetings/:id/controls` `{ action ... }` | Host, Superadmin, co-host | One of `mute_all`, `admit_all`, `lock {on}`, `switch {name: share or chat or guestMics or guestCams, allowed}`, `spotlight {userId or null}`, `cohost {userId, on}` (host and Superadmin only), `block {userId}`. Returns `{ room }` with `room.guest` (the live controls). 404 if the person is not in the room. Staff changes are audited (`guest_meeting.controls_changed`). Co-hosts are guests or staff the host promoted; they may also use `end`, `waiting` and `moderation` |

Controls live in the room: while `shareHostOnly`, publishing a `screen` or `screen_audio` track by anyone but the host or a co-host is 403; while `guestCamsOff`, guests cannot publish `camera`; `guestMicsOff` keeps guests muted; `chatOff` drops chat from everyone but the host and co-hosts. A locked meeting answers new guests at `join` with 409. A blocked guest id gets 403 at room join and `denied` at `join`. The host cannot be moderated or blocked (403).

The room joins like any other: `POST /v1/voice/rooms/:id/join` with the meeting id (`gmt_...`). It answers 409 "This meeting is full." at the size limit and 409 when ended or not yet open (the host and Superadmins may enter early). A room socket may close with reason `ended` and sends `{ type: "ending", at }` 5 minutes before the end time.

### Voice

Voice channels and DM calls (decision 0016). Every route needs a signed-in session. A room id is a voice channel id (`lng_...`) or a DM conversation id. Voice channels are separate from text channels and made by Admins: a project's voice channel is for the project's members plus Admins and Superadmins (403 for anyone else); one without a project is for every active person in its entity (`entityScope` `solutions` or `lab`), or everyone when `entityScope` is null. DM and group DM calls follow the DM: members only, Superadmins included. A text channel has a huddle: an ad hoc room whose id is the channel id (`ch_...`), always on, for whoever can read and post in the channel (private channels: members only, Superadmins get nothing extra). It exists while someone is in it. The first person in posts the system line "Name started a meeting"; when the last person leaves, the line "Meeting ended, 12 minutes". A huddle has no settings and no moderation. While voice is not set up (`VOICE_ENABLED` and the four Realtime and TURN values), join, track, call and socket routes answer `409 conflict` with `details.reason = "not_configured"`.

| Method and path | Who | What |
| --- | --- | --- |
| `GET /v1/voice` | Everyone | `{ configured, setupUrl, doNotDisturb }`; `setupUrl` only for Superadmins while not set up |
| `GET /v1/voice/rooms?conversationIds=a,b` | Everyone | Presence for up to 40 DM calls and channel huddles the viewer can read; unreadable conversations are left out; one directory request |
| `GET /v1/voice/channels` | Everyone | `{ items: VoiceChannel[] }`: the voice channels the viewer can see, project ones first (by project name), then by `position`, then name. Each is `{ id, name, projectId, projectName, entityScope, position, enabled, mode, summary }`, `summary` being the room summary with presence. Three queries and one directory request (up to 200 channels) |
| `POST /v1/voice/channels` `{ name, projectId?, entityScope? }` | Admin, Superadmin | 201 with the `VoiceChannel`. A project's channel takes the project's entity and goes last in its project; 404 for an unknown project. Audited (`voice.room_created`) |
| `DELETE /v1/voice/channels/:id` | Admin, Superadmin | 204. Soft-deletes it and sends everyone out. Audited (`voice.room_deleted`) |
| `GET /v1/voice/lounges` | Everyone | Older name: the same voice channels as room summaries (`VoiceRoomSummary[]`) |
| `POST /v1/voice/lounges` `{ name }` | Admin, Superadmin | Older name: creates a voice channel for everyone; returns its room summary (audited) |
| `DELETE /v1/voice/lounges/:id` | Admin, Superadmin | Older name for `DELETE /v1/voice/channels/:id` |
| `GET /v1/voice/rooms/:id` | People who can use it | `{ summary, room, joinProblem }` |
| `PATCH /v1/voice/rooms/:id` `{ enabled?, mode?, name?, position? }` | Admin, Superadmin (voice channels only) | Switch on or off, voice or music, rename, list position (audited). 403 for DMs and huddles |
| `POST /v1/voice/rooms/:id/join` `{ deviceId, kind, muted, status }` | People who can use it (DMs: members who can post) | `{ room, deviceId, sessionId, iceServers, socketToken, handedOff }`; 409 when the voice channel is off; a text channel joins as a huddle |
| `POST /v1/voice/rooms/:id/leave` `{ deviceId, everywhere }` | The device's person | Leaves one device, or every device |
| `POST /v1/voice/rooms/:id/tracks/publish` `{ deviceId, sessionId, offer, tracks: [{ mid, name }] }` | The device's person | `{ answer }`; names are `mic`, `camera`, `screen`, `screen_audio` |
| `POST /v1/voice/rooms/:id/tracks/pull` `{ deviceId, sessionId, tracks: [{ deviceId, name, rid? }] }` | The device's person | `{ offer, tracks: [{ deviceId, name, mid, problem }] }`; only tracks in the same room |
| `POST /v1/voice/rooms/:id/tracks/renegotiate` `{ deviceId, sessionId, answer }` | The device's person | Completes a pull |
| `POST /v1/voice/rooms/:id/tracks/close` `{ deviceId, sessionId, mids, unpublish, offer? }` | The device's person | `{ answer }` |
| `POST /v1/voice/rooms/:id/tracks/layer` `{ deviceId, sessionId, mid, rid }` | The device's person | Switches a pulled simulcast layer (`f`, `h`, `q`, `p` preview) |
| `POST /v1/voice/rooms/:id/invite` `{ userId }` | A project's Lead or Overseer, Admin, Superadmin (the project channel's meeting only; `summary.canInvite` says who) | Lets any active person into the channel's running meeting, even outside the project, and notifies them with a link. They can use that meeting room only, never the channel. The invite ends when the meeting empties. 409 before the meeting has started, 404 for an unknown or inactive person, 400 for yourself, 403 for everyone else. Nobody outside Big Brain gets in this way |
| `POST /v1/voice/rooms/:id/moderation` `{ action: mute or stop_share or move or disconnect, userId, toRoomId? }` | Meeting rooms: Admin, Superadmin, the project's leads in its voice channel. DM calls: a Superadmin who is in the DM | Audited (`voice.person_muted`, `voice.share_stopped`, `voice.person_moved`, `voice.person_disconnected`); `stop_share` ends the person's screen share (409 when they are not sharing; they can share again); `move` only out of a meeting room, to a voice channel that is on; 404 when the person is not in the room |
| `POST /v1/voice/calls` `{ conversationId, video }` | DM members | Rings the others (line sockets and Web Push) unless they have Do not disturb on; `{ room, ringing, doNotDisturb }` |
| `POST /v1/voice/calls/:id/answer`, `.../decline` | Someone being rung | Stops the ring on their other devices; 409 when it is no longer ringing |
| `POST /v1/voice/calls/:id/cancel` | The caller | Stops the ring |
| `PUT /v1/voice/me` `{ doNotDisturb }` | Everyone | Do not disturb for DM calls |
| `GET /ws/voice/rooms/:id?device=&token=` | The device's person | Room socket: server sends `room`, `speaking`, `sound`, `moderated`, `closed`; the browser sends `state`, `speaking`, `take_sound`, `sound`, and `ping` every 15 seconds |
| `GET /ws/voice/line` | Everyone | The person's line: `ring` and `ring_ended` events |

Each handler stays well inside 50 D1 queries and 50 subrequests: join makes 3 subrequests, track calls 2, presence 1.

### Clips

Short MP4 clips with sound for Chat and Meetings (`docs/01-product/clips-plan.md`). Client module: `clips`. Every route needs a signed-in session. A video and its optional poster are uploaded first through `/api/v1/files/upload-url` (`ownerModule` `clip`: MP4, up to 15 MB; `clip_poster`: JPEG or WebP, up to 300 KB; the ticket for a clip is refused early with `invalid_input` when the person's quota is already used up), then the clip is created from the two file ids. Both file kinds are readable by every signed-in person. Limits: 100 MB per person and 1 GB in total, counted on the stored size of active (not deleted) non-system clips; system clips count toward neither.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/chat/gifs?q=&offset=` | M | The GIF library (Giphy), proxied so the key stays a Worker secret (`GIPHY_API_KEY`). No `q`: trending. Returns `GifPage { items: GifResult[], nextOffset }`, 24 per page, rated PG-13. With no key: 503 `server_error` with `details.notConfigured`. One subrequest. Sending a GIF: `POST /api/v1/conversations/:id/messages` takes `poll` (`question`, `options` 2 to 10, `multiple`, `durationMinutes` 5 to 43,200 or null for no end; the close time is set by the server) or `gif` (`id`, `title`, `url`, `previewUrl`, `width`, `height`); the addresses must be on the library's hosts (`media*.giphy.com`, `i.giphy.com`) or `invalid_input`. The message carries `media.kind = "gif"` with `url`, `previewUrl`, `width`, `height` |
| GET | `/api/v1/chat/gifs?q=&offset=` | M | The GIF library (Giphy), proxied so the key stays a Worker secret (`GIPHY_API_KEY`). No `q`: trending. Returns `GifPage { items, nextOffset }`, 24 per page, rated PG-13. With no key: 503 `server_error` with `details.notConfigured`. One subrequest. Sending a GIF: `POST /api/v1/conversations/:id/messages` takes `gif` (`id`, `title`, `url`, `previewUrl`, `width`, `height`); the addresses must be on the library hosts (`media*.giphy.com`, `i.giphy.com`) or `invalid_input`. The message carries `media.kind = "gif"` with `url`, `previewUrl`, `width`, `height` |
| POST | `/api/v1/conversations/:id/messages` with `secretTo: string[]` | M | Secret message: only the people in `secretTo` (and the sender) can read it. Every other read path (list, thread, search, pins, reactions, pins count, live events) answers as if it does not exist (`not_found`). Replies inherit the audience. Not for direct messages. Does not move the channel's last-message time, and only the audience gets unread counts and notifications. `invalid_input` when someone chosen is not in the conversation |
| POST | `/api/v1/messages/:id/poll-votes` | M | Body `{ options: number[] }` (option positions; empty takes the vote back). Replaces the caller's picks and returns the `ChatMessageRecord`. One pick on a single-choice poll; `invalid_input` for a closed poll or an unknown option. Needs the right to post in the conversation |
| POST | `/api/v1/messages/:id/poll/close` | M | Ends a poll early; only its author (403 otherwise). Returns the record |
| GET | `/api/v1/clips?tab=all&q=` | M | `ClipLibrary { clips, usage }`, newest first, at most 500. `tab=all` (default): system clips, public clips and the viewer's own private ones; Superadmins also see everyone's private clips. `tab=mine`: the viewer's own clips, public and private, never system ones. `q` matches the title (case-insensitive, `%` and `_` are plain characters). Deleted clips are left out. `usage` is `{ mineBytes, mineLimitBytes, totalBytes, totalLimitBytes }`. Three queries (clips, usage, owners) |
| POST | `/api/v1/clips` | M | Body `CreateClipInput` (`title`, `visibility`, `videoFileId`, `posterFileId?`, `durationMs`, `width?`, `height?`, `system?`). 201 with the `Clip`. The files must be the caller's own confirmed uploads of the right module and type, not already used by a clip (`invalid_input`). The size is the stored file's. Over the person limit: `invalid_input` "You have used X MB of 100 MB. Delete a clip to make room."; over the library limit: "The clip library is full. Ask a Superadmin to clear some space." (`details.quota` is `person` or `total`). `system: true` is for Superadmins (403 otherwise): the clip has no owner and no quota. Not audited |
| PATCH | `/api/v1/clips/:id` | Owner, S | Body `{ title?, visibility? }`. Returns the `Clip`. 403 for anyone else (Admins included); system clips: Superadmins only; 404 "This clip was removed." when deleted |
| DELETE | `/api/v1/clips/:id` | Owner, S | 204. Soft delete (`deleted_at`, `deleted_by`) and the video and poster objects are removed from R2 at once, so the quota is free again. The `files` rows stay. A delete by anyone other than the owner (a Superadmin, or any delete of a system clip) writes an `audit_log` row `clip.deleted` (target type `clip`) in the same batch |
| POST | `/api/v1/clips/remove` | S | Body `{ ids }` (1 to 200). Returns `{ removed, remaining }`. A call handles at most 25 clips (one batch with the soft delete and the audit rows, one R2 call that deletes all their objects), which keeps it inside 50 D1 queries and 50 subrequests. `remaining` holds the ids not yet handled: call again with them until it is empty. Unknown and already deleted ids are skipped and are not in `remaining`. One `clip.deleted` audit row per clip that was not the caller's own |
| GET | `/api/v1/clips/:id/play` | M | `ClipPlayback { videoUrl, posterUrl, durationMs }` with 5-minute signed links. Any signed-in person may play any clip that is not deleted, by id (Private only hides it from lists). A deleted or unknown id gives 404 `not_found` "This clip was removed." |

Chat: `POST /conversations/:id/messages` accepts `clipId` (see Chat). Voice: a meeting sound id may be `clip:<id>`; the room does not look clips up, the clients play them.

### Push payload

Web Push payloads are `{ title, body, url }`. A chat push for a direct message, mention or channel message adds `reply: { conversationId, replies: [string, string] }`. The service worker (`apps/web/public/sw.js`) turns it into action buttons and answers with a normal `POST /api/v1/conversations/:id/messages` using the person's session cookie. Left off for secret messages, thread replies, urgent messages and messages with no text.

### AI writing helper

| Method | Path | Level | Notes |
|---|---|---|---|
| GET | `/api/v1/ai` | M | `AiStatus { configured }`. False until the Worker secret `OPENROUTER_API_KEY` is set; the web app hides the button then |
| POST | `/api/v1/ai/improve` | M | `{ text (1 to 4000), mode: "fix" or "polish" }` returns `{ text, model }`. Tries the free models in order (`AI_MODELS` or the built-in list). 503 `server_error` with `details.notConfigured` with no key, 502 when every model is busy, 429 `rate_limited` past 40 calls an hour per person. The text is never logged |

### Feedback

| Method | Path | Level | Notes |
|---|---|---|---|
| POST | `/api/v1/feedback` | M | `{ kind: "bug" or "idea" or "other", title (3 to 120), details (up to 4000), page? }` returns `{ ref }` (201). Adds a card to the To do lane (else the first lane) of the project named Big-Matrix OPS Development, found by name ignoring case. The sender need not be a member and becomes the card's creator. The description holds the type, sender and page. A board label named like the kind is added when it exists. 409 `conflict` when the project does not exist, 429 `rate_limited` past 5 a person an hour |

### Audit log

Client module: `audit`. Append-only.

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/audit-log?actorId=&action=&from=&to=&q=&personId=&cursor=&limit=` | S | *Paged.* The audit log, newest first. `from` and `to` are Dhaka days, inclusive; `personId` matches the actor or the target |
| GET | `/api/v1/audit-log/export?actorId=&action=&from=&to=&q=&personId=` | S | `{ csv }`: every matching entry, no paging. The export itself is *audited* |

### Shared

| Method | Path | Level | Purpose |
| --- | --- | --- | --- |
| POST | `/api/v1/files/upload-url` | M | Body `{ fileName, contentType?, size, ownerModule }`; `ownerModule` is `card`, `chat`, `expense`, `fund`, `fund_call`, `document`, `person_file`, `leave`, `clip` or `clip_poster` (`clip` takes `video/mp4` up to 15 MB and is refused when the caller's clip quota is used up; `clip_poster` takes `image/jpeg` or `image/webp` up to 300 KB) Returns the file id and a signed upload URL (10 minutes) |
| PUT | `/api/v1/files/:id/blob?exp=&sig=` | Signed URL | Upload target: streams the body into R2 and marks the file confirmed. The signature is the permission; no session needed |
| POST | `/api/v1/files/:id/confirm` | M (uploader) | Checks the bytes are in R2 and records the size |
| GET | `/api/v1/files/:id/url?download=1` | Depends on what the file is attached to | Signed download URL (5 minutes) after the owning module's access check; `not_found` otherwise. `download=1` (optional) makes the link save the file instead of showing it |
| GET | `/api/v1/files/:id/blob?exp=&sig=&download=1` | Signed URL | Download target: streams the file from R2 with `Content-Disposition: inline`, or `attachment` when `download=1`. Both carry `filename` (ASCII fallback) and `filename*=UTF-8''` (the real name) |
| GET | `/api/v1/people/:id/avatar` | M | The person's profile photo (any signed-in person may read it) |
| POST | `/api/internal/jobs/:name` | Cron only | Runs a scheduled job: `logbook-reminder`, `logbook-autofill`, `meeting-reminders`, `meeting-alerts`, `card-due`, `fund-deadlines`, `document-expiry` or `housekeeping`. Needs the `x-cron-secret` header (`CRON_SECRET`); `logbook-autofill` (Thursday 18:00 Dhaka) fills each person's current Log Book week from their cards; the entry reads `autoFilled: true`. `not_found` without it. Called by `apps/worker`, never by the web app |
| GET | `/api/dev/mail` | Development only | HTML list of the emails waiting in the outbox (invite links, reset links, sign-in codes). `not_found` unless `ENVIRONMENT` is `development` or `test` |
| GET | `/api/v1/trash` | A | Soft-deleted items. *Planned* |
| POST | `/api/v1/trash/:type/:id/restore` | A | Restore. *Audited*. *Planned* |

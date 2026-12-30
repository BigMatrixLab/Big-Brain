# Chat roadmap: the next features

Status: plan only, nothing built. Needs a yes before any code (see HANDOFF.md, "How the owner wants you to work").

## What this covers

Eighteen features for Chat, in the order to build them. The first one, **Slash commands**, is the door for several others. **Secret message** is new and is described in full because it touches what people are allowed to see.

| # | Feature | Size | Needs a decision |
| --- | --- | --- | --- |
| 1 | Slash commands | M | No |
| 2 | Secret message (`/secret`) | L | Yes, see section below |
| 3 | Remind me about this | S | No |
| 4 | Saved messages | S | No |
| 5 | Mark as unread | S | No |
| 6 | Per-channel notification level | S | No |
| 7 | Quote reply | M | No |
| 8 | Forward message | M | No |
| 9 | Search filters | M | No |
| 10 | Card links that expand | M | No |
| 11 | User groups (`@leads`) | M | Who may manage groups |
| 12 | Channel files gallery | S | No |
| 13 | Link previews | M | Yes, outside requests |
| 14 | Scheduled send | M | No |
| 15 | Urgent flag | S | Who may use it |
| 16 | Huddles | M | No |
| 17 | Channel export | S | No |
| 18 | Translation (Bangla and English) | M | Yes, Workers AI |
| 19 | AI catch-up and thread summary | M | Yes, Workers AI and privacy |

Size: S is about a day, M two to three days, L four to six. One agent at a time, as in the hand-off.

## Rules every feature follows

These come from `.claude/rules/` and apply without exception.

- 10 ms CPU per request, at most 50 D1 queries and 50 subrequests. A feature that would loop over many conversations is redesigned, not shipped.
- Every endpoint checks session, permission and conversation access on the server. Hiding a button is never the protection.
- Chat messages live in the conversation's Durable Object. Everything else (reminders, saved items, groups, settings) lives in D1 through a migration.
- Nothing is hard-deleted. Sensitive actions write `audit_log` in the same `db.batch()`.
- Time in UTC, business rules in Asia/Dhaka. No em dashes in UI copy. Use existing components and tokens; check Standard light, dark and FUI, on desktop (1440x900) and phone (390x844).
- Every API change updates `docs/07-api/`, every table change updates `docs/08-database/`, every feature adds a line to `CHANGELOG.md` and tests (permission tests for Member, Admin, Superadmin and a person outside the conversation).
- Each phase is pushed to `main` after its tests pass.

---

## 1. Slash commands (the base)

**What people see.** Typing `/` at the start of the message box opens a small list above it, like the `@` people list: command, one line of help. Arrow keys and Enter choose. Escape closes. On phones, a **Commands** item in the + menu opens the same list.

**First commands.**

| Command | Does |
| --- | --- |
| `/secret` | Choose who can see the next message (feature 2) |
| `/poll` | Opens the poll form |
| `/remind` | Opens the reminder picker for a message or a free note |
| `/meeting` | Opens the meeting form with this channel's people |
| `/card` | Opens "Create card" with the text typed after the command |
| `/schedule` | Opens the scheduled send picker (feature 14) |
| `/huddle` | Starts or joins a voice huddle here (feature 16) |
| `/urgent` | Marks the next message urgent (feature 15) |

**How it is built.**
- A command registry in `apps/web/src/modules/chat/lib/slash-commands.ts`: id, name, help, who may use it, what it opens. Commands that need permission (urgent, groups) are filtered by the viewer's level.
- No server work. A command opens a dialog or sets a flag on the next send. The server only sees the final, normal send with its fields.
- The composer already has a suggestion list (`@` and `:`). `/` joins it. It triggers only at the very start of the box, so a path like `/home/x` in the middle of a sentence never opens it.
- A command that changes the message shows a chip above the box (for example "Visible to 4 people", "Urgent", "Sends tomorrow 9:00") with an X to undo it.

**Tests.** Trigger rules, filtering by level, chip add and remove, keyboard use.

---

## 2. Secret message (`/secret`)

### The idea

You send a message to a channel, but only the people you tick can see it. Everyone else in the channel sees nothing: no placeholder, no count, no unread badge.

### How it works for the sender

1. Type `/secret` and press Enter. A dialog opens: **Who can see this message**.
2. The dialog lists the channel's members with a checkbox each, a search box, **Select all** and **Clear**, and a live count ("4 people selected"). You are always included and cannot be unticked.
3. **Use these people** closes the dialog. A chip appears above the message box: lock icon, "Visible to 4 people", with an X to cancel and a pencil to change the list.
4. Write the message and send as normal. Files, voice notes, GIFs and polls all work with it.
5. After sending, the message carries a small **Secret** tag with the lock icon, and "Only you and 4 people can see this". Hover or tap shows the names.

At least one other person must be ticked. The most is 50. In a DM, `/secret` is not offered (there is nobody to hide it from).

### What the chosen people see

The message in its place in the channel, with the same lock tag: "Only visible to you and 3 others". Names of the others are shown on tap. They can reply in a thread (replies go only to the same people), react, and save it.

### What other members see

Nothing. The message is not in the log, the thread count, search, pins, notifications, the unread count, or the channel preview line in the sidebar.

### Rules

- **Who is allowed:** the author can change the list later: add people (they then see the whole message) or remove people (it disappears for them). Changing the list posts no visible event for anyone.
- **Not allowed on secret messages:** Forward, Create card, Schedule a meeting from message, Copy link to someone outside the list, and Pin. These would carry it past its audience. The menu hides them.
- **Superadmins and Admins have no extra view**, same as private channels and DMs today (`security.md`). The only way to read a secret message you are not in is the audited channel export that already exists for Superadmins.
- **Members who leave** the channel lose access at once. A person who joins later does not see old secret messages unless the author adds them.
- **Deleted accounts:** the message stays for the others; the author name shows as before.
- **Mentions** inside a secret message notify only people on the list.
- **Edit history** is visible only to the audience.

### How it is built

Audience is a property of the message, stored in the conversation's Durable Object, and **every read path filters by it on the server**.

- **Data.** Add a column `audience TEXT` (JSON list of user ids, null for normal messages) to `messages` in the Durable Object. Because the schema is created with `CREATE TABLE IF NOT EXISTS`, the migration is an `ALTER TABLE ... ADD COLUMN` guarded by a check, run in `migrate()`. A new index is not needed.
- **Send.** `SendMessageInput` gets `audience?: string[]`. Validation in `packages/validation`: 1 to 50 ids. The Worker checks each id is a current member of the conversation (one D1 query) and adds the sender.
- **Reads.** One helper, `visibleTo(viewerId)`, is added to the SQL of every list in `conversation-store.ts`: page, thread replies, pins, search, latest, reply stats, pinned counts. A message with an audience is returned only when the viewer is in it. This is the single place to review.
- **Single message lookups** (`require`, react, edit, delete, vote, pin, thread) check audience too and answer "not found", the same as a message that does not exist, so nobody can probe for ids.
- **Live events.** The broadcast already renders per viewer; it skips sockets whose viewer is not in the audience.
- **Unread and sidebar.** `newMessageStatements` in `read-state.ts` raises unread counts and the "last message" line for every member. For a secret message it raises them only for the audience and does not write the preview text for others. This must be checked in the D1 code, not only the Durable Object.
- **Notifications.** `messageNotifications` takes the audience as the recipient set (push, email, in-app).
- **Read receipts** are placed by the browser from each person's read time and the message's audience, and the live `read` event goes only to people who can see something new. **Reactions and vote names** are already computed from the viewer's side; reaction names include only audience members by construction.
- **Cross-module links.** Search, cards-from-message, meeting prefill and "Mentioned in chat" lists all read messages through the Durable Object, so they inherit the filter. The cross-module code (`cross-module.ts`) gets an explicit test.

### Security review (done by the security-auditor agent before release)

A secret message must not leak through: the message list, a thread, pins, search (channel and global), the sidebar preview, unread counts, push and email text, the live socket, a copied link opened by a non-audience member, an export that is not the audited one, a reply by someone outside, or a message edit after removal from the list.

### Tests

- Author, a ticked member, an unticked member, an Admin and a Superadmin outside the list each read the channel, a thread, pins, search and unread count.
- Remove and add a person to the list, and a member who leaves.
- A notification is created only for the list.
- Forward, card, meeting and pin are refused.
- A secret message inside a thread keeps the thread's other replies visible to their own audiences.

### Open choices for you

1. Should unticked members see a quiet "A message you cannot see" line? Default in this plan: **no, nothing shows**.
2. Should the author be able to widen the list after sending? Default: **yes**.

---

## 3. Remind me about this

- Message menu: **Remind me** with 20 minutes, 1 hour, 3 hours, tomorrow 9:00 (Dhaka), or a date and time. `/remind` does the same and also works without a message ("remind me to send the invoice").
- At the time, an in-app notification, and a push if enabled, link to the message.
- **Data.** D1 table `chat_reminders` (id, user_id, conversation_id, message_id nullable, note, remind_at UTC, sent_at, created_at). Index on `(sent_at, remind_at)`.
- **Job.** The existing 5 minute `outbox` job in `apps/worker` also sends due reminders in one batch (at most 50 per run, the rest next run). Precision is about 5 minutes; the UI says "around 9:00".
- A secret message can be reminded about by someone in its audience; the reminder text never includes the message body for others.
- **API.** `POST /v1/chat/reminders`, `GET /v1/chat/reminders` (your own, upcoming), `DELETE /v1/chat/reminders/:id`.
- **UI.** A small "Reminders" list under Settings, Notifications, with cancel. Message shows a bell mark when you set one.

## 4. Saved messages

- Star in the message menu. A **Saved** entry in the Chat sidebar lists them, newest first, with the channel, author, time, a short excerpt and an Open button that jumps to the message.
- **Data.** D1 `chat_saved` (user_id, conversation_id, message_id, excerpt up to 200 characters, author name, saved_at, deleted_at). The excerpt is stored so the list loads with one query and never has to open many conversations (the 50 subrequest limit). If the message is later deleted, the row shows "Message deleted".
- Secret messages can be saved only by their audience, and their excerpt is visible only to that person anyway (saved lists are per user).
- **API.** `PUT/DELETE /v1/messages/:id/saved`, `GET /v1/chat/saved?before=`.

## 5. Mark as unread

- Message menu: **Mark as unread** sets your read position to just before that message, so the channel shows unread from there.
- One Durable Object call counts messages after the point; one D1 update sets `last_read_at` and `unread_count` for you. Two operations.
- **API.** `POST /v1/messages/:id/unread`.

## 6. Per-channel notification level

- Channel menu, Notifications: **All messages**, **Mentions only**, **Nothing**. Today only mute exists (it becomes Nothing).
- **Data.** `conversation_members.notify_level` (migration, default `all`; existing muted rows become `nothing`).
- `messageNotifications` filters by level: Mentions only keeps @you, @everyone and replies in your threads. Urgent messages (feature 15) override Nothing and Mentions only.
- **API.** `PATCH /v1/conversations/:id/me` gains `notifyLevel` (the existing `muted` stays for compatibility for one release).

## 7. Quote reply

- Message menu: **Quote**. The box shows a small quoted block with the author and the first 140 characters, with an X. The sent message shows the quote above its text; clicking the quote scrolls to the original.
- **Data.** `reply_to TEXT` on `messages` in the Durable Object. The quote text is resolved from the same Durable Object when rendering, so it follows edits and deletions ("Message deleted").
- Quoting a secret message is allowed only inside its audience, and the quote is shown only to people who can see the original.
- **API.** `SendMessageInput.replyTo`. Records carry `quote: { id, authorName, excerpt, deleted } | null`.

## 8. Forward message

- Message menu: **Forward**, then a picker of channels and people you can post in. The new message has a "Forwarded from #channel, Imran Hossain, Tue 17 Nov" line and the original text and links.
- **Files.** The forwarded message references the same stored files, and a `chat_attachments` row is added for the new conversation in the same `db.batch()`, so access follows the new place. No file copying.
- Not available for secret messages, DMs forwarded into channels are allowed (the sender is a member), and the forwarder is named.
- **API.** `POST /v1/messages/:id/forward { conversationIds[] }` (up to 5 targets).

## 9. Search filters

- The search box understands `from:name`, `in:channel`, `has:file`, `has:link`, `has:poll`, `before:` and `after:` (Dhaka dates). A filter bar under the box shows the filters as removable chips.
- **How.** The parser runs in the browser and sends structured fields. In the Durable Object, `has:file` is `attachments != '[]'`, `has:link` is a `LIKE '%http%'`, `from:` is `author_id`. Channel search fans out to one object; global search keeps its existing limit on how many conversations it opens (check `search.ts`; filters never raise it).
- Results respect the audience filter (feature 2) and all access rules.

## 10. Card links that expand

- Typing `SCR-42` (a project code, a dash, a number) shows it as a small card chip in the message: title, status, assignee initials, due date. Click opens the card.
- **How.** The browser finds references in the rendered messages and asks `GET /v1/cards/lookup?refs=SCR-42,SCR-43` once per screen (at most 20 refs, one D1 query). The server returns only cards in projects the viewer can see. Others stay plain text.
- Cached for the session; refreshed when a card event arrives.
- The sidebar "Mentioned in chat" on cards already reads the opposite direction.

## 11. User groups (`@leads`)

- Admins create groups ("leads", "lab-team", "frontend") with a name and members. Typing `@` lists people and groups. Mentioning a group notifies every member who can see the channel.
- **Data.** D1 `user_groups` (id, name, handle, created_by, deleted_at) and `user_group_members`. Group changes are audited.
- **Mention resolution.** `parseMentions` in `text.ts` already resolves `@handle`. Group handles are looked up with the people list; the Worker expands them to user ids before the Durable Object stores the message, so the Durable Object stays unchanged.
- In a secret message, a group mention notifies only the audience members who are in the group.
- **Decision.** Who may manage groups. Proposed: Admin and Superadmin.

## 12. Channel files gallery

- A **Files** tab in the channel header: Images (grid), Documents (list), Links (list). Each item shows who sent it and when, and jumps to the message.
- **How.** A Durable Object query per type with paging (`attachments != '[]'`, `media`, link extraction from `body` at write time into a small `links` column so listing needs no regex).
- Respects audience filtering. Images use the existing signed URL and lazy loading.

## 13. Link previews

- A pasted link shows title, description and a small image under the message.
- **How.** `GET /v1/chat/link-preview?url=` fetches the page once, reads only the first 64 KB, extracts Open Graph tags, and stores the result in D1 for 7 days (`link_previews`). One subrequest, small CPU. The browser never fetches the third party site.
- **Safety.** https only, no private or internal addresses (checked before and after redirects), 3 second timeout, no cookies, size cap, per-user rate limit (30 a minute). Links to our own app are previewed from our own data instead.
- **Decision.** This makes our server request addresses people paste. You decide if that is acceptable; it can be turned off with one setting.

## 14. Scheduled send

- `/schedule` or a clock in the Send button: pick a time (quick picks: later today, tomorrow 9:00, Sunday 9:00, custom). A list of **Scheduled messages** (edit time, edit text, cancel) lives under the message box.
- **Data.** D1 `scheduled_messages` (id, user_id, conversation_id, payload JSON, send_at UTC, sent_at, canceled_at). Index on `(sent_at, send_at)`.
- **Job.** The 5 minute job posts due messages through the same `postMessage` function (batch of at most 10 per run, because each post is a Durable Object call). If posting fails (user removed, channel archived), it is marked failed and the author is notified.
- Time can be about 5 minutes late; the UI says so. A secret message can be scheduled; its audience is checked again when it sends.

## 15. Urgent flag

- `/urgent` (or a toggle) marks the message **Urgent**: red tag with an icon and the word, notification sent to every recipient even in Mentions only or Nothing, and kept above quiet hours.
- **Limits.** Proposed: Admins, Superadmins and project Leads, 5 per person per day, always attributed. It is for approvals and deadlines, not noise.
- **Data.** `urgent INTEGER` on `messages` in the Durable Object. `messageNotifications` reads it.

## 16. Huddles

- `/huddle` or a headphones button in a channel header starts a voice room for that channel, and shows "Huddle in progress, 3 people, Join" in the header and sidebar. Ends when the last person leaves.
- **How.** The voice module already has rooms and Cloudflare Realtime. A channel gets an ad hoc room id derived from the conversation id. A system message "Imran started a huddle" is posted once.
- Private channels: only members can join, same as reading. DMs already have calls.

## 17. Channel export

- Members: **Export this channel** from the channel menu gives text, CSV or JSON of what they can see, built in the browser by reading pages through the normal API (no extra server cost). Secret messages are included only for people in the audience.
- Superadmins keep the audited export for channels they are not in. The audit entry names the channel and the time range.

## 18. Translation (Bangla and English)

- Message menu: **Translate**. Shows the translation under the message for you only, with a "Show original" link. Remembered per message in the browser.
- **How.** Cloudflare Workers AI has a free daily allowance and translation models, so no key is needed. The Worker sends one message of at most 2,000 characters and returns the text, with a per-person limit (50 a day).
- **Decision.** The message text goes to Cloudflare's AI service. It never leaves Cloudflare. Secret messages are translatable only by their audience. If you do not want any text sent to an AI model, we skip this feature.

## 19. AI catch-up and thread summary

- Channel menu: **Catch me up** summarises messages since you last read (at most the last 200, only ones you can see). Thread menu: **Summarise thread**.
- **How.** Workers AI text model, one call, answer cached for 10 minutes per channel and last message. Free allowance is limited, so there is a per-person daily cap and a clear "limit reached, try tomorrow" message.
- **Decision.** Same privacy question as translation, and the quality of summaries on mixed Bangla and English text must be tried on real messages before release. Never includes secret messages the viewer cannot see (they are filtered before the call).

---

## Build order

| Phase | Features | Why this order |
| --- | --- | --- |
| A | 1 Slash commands | Others plug into it |
| B | 2 Secret message | Highest value, most sensitive; built early, then the audience rule exists for everything after |
| C | 3 Remind, 4 Saved, 5 Mark unread, 6 Notification level | Small, independent |
| D | 7 Quote reply, 8 Forward, 15 Urgent flag | Message fields; all must respect the audience |
| E | 9 Search filters, 10 Card links, 11 User groups, 12 Files gallery | Find and connect |
| F | 14 Scheduled send, 16 Huddles, 17 Export | Time and calls |
| G | 13 Link previews, 18 Translation, 19 AI catch-up | Outside services, after your decisions |

After phase B the security-auditor agent reviews the audience filter. After each phase the code-reviewer agent checks permissions, and screenshots are taken in all three themes on desktop and phone.

## Decisions I need from you

1. Secret message: no placeholder for unticked members, and the author may change the list later (defaults above)?
2. User groups: only Admins and Superadmins manage them?
3. Urgent flag: who may use it, and the daily limit?
4. Link previews: allow our server to fetch pasted links?
5. Translation and AI catch-up: allow message text to go to Cloudflare Workers AI?
6. Anything to remove or reorder?

## Not planned

End-to-end encryption (conflicts with search and the audited export), custom emoji uploads, stickers.

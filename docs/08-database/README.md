# Database

All data except chat messages lives in one Cloudflare D1 (SQLite) database, accessed through Drizzle ORM. Chat messages live in each conversation's Durable Object ([decision 0006](../17-decisions/0006-chat-storage-in-durable-objects.md)). Migrations are in `/database/migrations` and applied with Wrangler.

## Conventions

- **IDs:** text, UUIDv7 (sortable by time). Never sequential numbers in URLs.
- **Timestamps:** integer Unix milliseconds in UTC, named `*_at`. Calendar dates (a Log Book week, an expense date) are text `YYYY-MM-DD` in Asia/Dhaka, named `*_on`. The API sends timestamps as UTC ISO 8601 strings.
- **Money:** integer poisha, named `*_poisha` (1 taka = 100 poisha). Never floats. BDT only.
- **Standard columns** on most tables: `created_at`, `updated_at`, `created_by`, and for soft delete `deleted_at`, `deleted_by`. Queries exclude soft-deleted rows by default.
- **Ordering:** lists, cards and checklist items use a fractional index text column `position`, so moving one item updates one row.
- **History:** tables whose changes must be traceable have a matching `*_history` table that stores the old and new values, who changed them and when. It is written in the same `db.batch()` as the change.
- **Audit:** sensitive actions and audited reads write a row to `audit_log` in the same `db.batch()` as the change (`docs/07-api/README.md` marks them *audited*).
- **Enums** are text columns with a CHECK constraint.
- **Atomic writes:** anything that must succeed together goes in one `db.batch()`, which D1 runs as a single transaction.

## Tables by module

### Accounts & Security

Better Auth owns `user`, `session`, `account` (password credential) and `verification`, plus its `two_factor` table. Big Brain adds its own columns and tables around them.

| Table | Key columns | Notes |
| --- | --- | --- |
| `user` | `id`, `email` (unique), `name`, `title`, `avatar_file_id`, `role_id`, `permission_level` (`member`, `admin`, `superadmin`), `status` (`invited`, `active`, `deactivated`), `phone`, `joined_on`, `must_change_password`, `password_changed_at`, `two_factor_enabled`, `two_factor_email_enabled`, `theme` (`standard`, `fui`), `color_mode` (`auto`, `light`, `dark`), `sounds_on`, `deactivated_at`, `deactivated_by` | Extended Better Auth table. Deactivated users are never deleted. `theme`, `color_mode` and `sounds_on` back the appearance settings (decision 0008). |
| `user_entities` | `user_id`, `entity_id`, `added_by`, `added_at`, `removed_at`, `removed_by` | Which entities a person belongs to. Changes write `audit_log`. |
| `session` | `id`, `user_id`, `token`, `expires_at`, `ip_address`, `user_agent`, `last_active_at` | Shown in the active sessions list; revoked on deactivation. Better Auth removes a revoked session's row; ending someone else's session is kept in `audit_log`. |
| `two_factor` | `user_id`, `secret` (encrypted), `backup_codes` (encrypted by Better Auth) | Better Auth plugin table. Regenerating recovery codes replaces `backup_codes` and writes `audit_log` in the same batch. |
| `invites` | `id`, `user_id` (the Invited account), `email`, `name`, `role_id`, `permission_level`, `entity_ids` (JSON), `token_hash`, `expires_at`, `invited_by`, `resent_at`, `accepted_at`, `revoked_at`, `revoked_by` | One-time setup link. A resend replaces `token_hash` and `expires_at`. Withdrawing sets `revoked_at` and `revoked_by`; the row stays. |
| `password_reset_requests` | `id`, `user_id`, `status` (`requested`, `issued`, `used`, `expired`), `handled_by`, `temp_expires_at` | Superadmin-generated temporary password flow. The temporary password itself is never stored in plain text. |
| `login_throttle` | `key` (account or IP), `failed_count`, `window_started_at`, `locked_until` | Sign-in rate limiting. Also limits the public invite check and verify page, keyed by IP. |

### Roles & Permissions

| Table | Key columns | Notes |
| --- | --- | --- |
| `roles` | `id`, `name` (unique), `color_hex`, `default_permission_level`, `is_superadmin_role`, `logbook_exempt`, `sort_order` | Seeded with CEO (exempt), COO, CTO, CHRO, Researcher, Research Assistant, Software Developer. One role per user. |

Role and permission changes are recorded in `audit_log`.

### Entities

| Table | Key columns | Notes |
| --- | --- | --- |
| `entities` | `id`, `code` (`solutions`, `lab`), `name`, `short_name`, `reference_prefix`, `letterhead_settings` (JSON) | Two rows. Used as tags on projects, funds and documents. |

Projects and funds store `entity_scope` (`solutions`, `lab`, `both`).

### Projects

| Table | Key columns | Notes |
| --- | --- | --- |
| `projects` | `id`, `name`, `description`, `entity_scope`, `status`, `archived_at` | Created by Admins and Superadmins only. |
| `project_members` | `project_id`, `user_id`, `project_role` (`lead`, `overseer`, `member`), `added_by` | Partial unique index allows exactly one `overseer` per project. |
| `boards` | `id`, `project_id`, `name`, `position`, `is_template`, `archived_at` | |
| `lists` | `id`, `board_id`, `name`, `position`, `archived_at` | |
| `cards` | `id`, `board_id`, `list_id`, `title`, `description`, `position`, `start_at`, `due_at`, `completed_at`, `cover_file_id`, `is_template`, `archived_at` | Has `card_history`. |
| `card_assignees` | `card_id`, `user_id` | |
| `labels` | `id`, `board_id`, `name`, `color_hex` | |
| `card_labels` | `card_id`, `label_id` | |
| `checklists` | `id`, `card_id`, `title`, `position` | |
| `checklist_items` | `id`, `checklist_id`, `text`, `done_at`, `position` | |
| `card_attachments` | `card_id`, `file_id` | |
| `card_comments` | `id`, `card_id`, `author_id`, `body`, `edited_at` | |
| `card_watchers` | `card_id`, `user_id` | |
| `card_history` | `id`, `card_id`, `actor_id`, `action`, `old_value`, `new_value`, `at` | Feeds the activity feed and "Import from my cards" in the Log Book. |

### Meetings

| Table | Key columns | Notes |
| --- | --- | --- |
| `meeting_series` | `id`, `project_id`, `entity_id`, `organizer_id`, `frequency` (`daily`, `weekly`, `monthly`), `interval`, `until_on`, `count`, `first_starts_at`, `ended_at`, `ended_by`, `created_at`, `updated_at` | The repeat rule. Lists expand occurrences from it. `ended_at` is set when the meeting stops repeating. |
| `meetings` | `id`, `project_id`, `entity_id`, `series_id`, `occurrence_on` (Dhaka day), `title`, `agenda`, `starts_at`, `ends_at`, `kind` (`online`, `in_person`), `place`, `link`, `audience` (`everyone`, `specific`), `organizer_id`, `post_to_channel`, `notes`, `notes_updated_at`, `notes_updated_by`, `cancelled_at`, `cancelled_by`, `cancel_reason`, `created_at`, `updated_at` | A one-off meeting, or an occurrence stored the first time it is changed or gets notes. Unique on (`series_id`, `occurrence_on`). Cancelled meetings stay on record. |
| `meeting_invitees` | `meeting_id`, `user_id`, `attended` (null until recorded, then 0 or 1), `attendance_recorded_by`, `attendance_recorded_at` | Filled with all project members when the audience is `everyone`. |
| `meeting_action_items` | `id`, `meeting_id`, `text`, `assignee_id`, `due_on`, `done_at`, `done_by`, `position`, `created_by`, `created_at`, `updated_at`, `deleted_at`, `deleted_by` | The assignee is one of the invitees. Removing sets `deleted_at`; restoring clears it. |
| `meeting_reminders_sent` | `meeting_id`, `sent_at` | Prevents duplicate 15-minute reminders. |

### Chat

Metadata in D1:

| Table | Key columns | Notes |
| --- | --- | --- |
| `conversations` | `id`, `kind` (`project`, `company`, `private`, `dm`), `project_id`, `entity_id`, `name` (unique among channels), `topic`, `post_level` (`member`, `admin`), `last_message_at`, `created_by`, `created_at`, `archived_at`, `archived_by` | Project conversations are created with the project. `company` channels are public; `private` channels and DMs list their members. A DM has 2 to 9 people. `post_level` `admin` makes a channel such as #announcements read only for Members. Archived, never deleted. |
| `conversation_members` | `conversation_id`, `user_id`, `last_read_message_id`, `last_read_at`, `muted`, `clear_clutter`, `joined_at`, `left_at` | Unread counts, mute and the personal Clear Clutter toggle (off by default). Leaving sets `left_at`. |
| `saved_messages` | `user_id`, `conversation_id`, `message_id`, `saved_at`, `deleted_at` | Unsaving sets `deleted_at`. |
| `chat_exports` | `id`, `conversation_id`, `requested_by`, `reason`, `file_id`, `created_at` | Superadmin export of a conversation. Written with an `audit_log` row in the same batch. |

Inside each conversation's Durable Object (SQLite):

| Table | Key columns | Notes |
| --- | --- | --- |
| `messages` | `id` (`<conversation id>.<ULID>`), `author_id`, `client_id`, `kind` (`text`, `gif`, `sticker`, `sound`, `voice`, `file`, `system`), `system_event`, `body`, `mentions` (JSON user ids), `mentions_everyone`, `is_emoji_only`, `is_bot`, `file_ids`, `thread_root_id`, `also_in_channel`, `edited_at`, `deleted_at`, `deleted_by`, `created_at` | `kind`, `is_bot` and `is_emoji_only` drive Clear Clutter. The id starts with the conversation id so `/api/v1/messages/:id` reaches the right Durable Object. Unique on (`author_id`, `client_id`), so a retried send is not posted twice. |
| `message_edits` | `message_id`, `old_body`, `edited_at` | Edit history. |
| `reactions` | `message_id`, `user_id`, `emoji`, `reacted_at`, `removed_at` | Tapping a reaction again sets `removed_at`. |
| `pins` | `message_id`, `pinned_by`, `pinned_at`, `unpinned_by`, `unpinned_at` | One row per pin; unpinning fills `unpinned_by` and `unpinned_at`. |

### Log Book

| Table | Key columns | Notes |
| --- | --- | --- |
| `logbook_entries` | `id`, `user_id`, `week_start_on` (the Sunday, Dhaka), `bullets` (JSON array), `status` (`draft`, `submitted`), `submitted_at`, `is_late` | Unique on (`user_id`, `week_start_on`). Late = submitted after Thursday 23:59:59 Dhaka of that week. |
| `logbook_entry_history` | `entry_id`, `old_bullets`, `edited_by`, `edited_at` | Visible to the writer and Admins. |
| `logbook_reminders` | `user_id`, `week_start_on`, `emailed_at` | One Friday email per missing week. |

Who must log comes from `roles.logbook_exempt` (true for CEO only).

### Finance

| Table | Key columns | Notes |
| --- | --- | --- |
| `funds` | `id`, `name`, `type` (`grant`, `investment`, `client`, `internal`), `source`, `entity_scope`, `total_poisha`, `starts_on`, `ends_on`, `status` | Has `fund_history`. |
| `fund_history` | `id`, `fund_id`, `action`, `old_value` (JSON), `new_value` (JSON), `changed_by`, `changed_at` | |
| `fund_projects` | `fund_id`, `project_id` | |
| `fund_files` | `fund_id`, `file_id` | Agreements, award letters. |
| `budget_heads` | `id`, `fund_id`, `name`, `allocated_poisha` | Has `budget_head_history`. |
| `budget_head_history` | `id`, `budget_head_id`, `action`, `old_value` (JSON), `new_value` (JSON), `changed_by`, `changed_at` | |
| `transactions` | `id`, `fund_id`, `budget_head_id` (expenses only), `direction` (`income`, `expense`), `amount_poisha`, `occurred_on`, `description`, `counterparty`, `receipt_file_id`, `project_id`, `expense_request_id`, `salary_payment_id`, `entered_by`, `created_at`, `updated_at`, `updated_by`, `voided_at`, `voided_by`, `void_reason` | Has `transaction_history`. Refused if the old or new `occurred_on` falls in a closed month. Never deleted: a voided row stays on the fund sheet and every sum skips it (`voided_at IS NULL`). |
| `transaction_history` | `id`, `transaction_id`, `action` (`created`, `edited`, `voided`), `old_value` (JSON), `new_value` (JSON), `changed_by`, `changed_at` | Old and new values, amounts in poisha. Written in the same batch as the change and its `audit_log` row. |
| `finance_months` | `month` (`YYYY-MM`, primary key), `status` (`open`, `closed`), `closed_at`, `closed_by`, `reopened_at`, `reopened_by`, `reopen_reason` | One row per month that was ever closed; a month without a row is open. A month closes only after it has ended (Dhaka) and after every earlier month is closed. |
| `finance_month_history` | `id`, `month`, `action` (`closed`, `reopened`), `reason`, `acted_by`, `acted_at` | Every close and reopen, with the reopen reason. Written with an `audit_log` row in the same batch. |
| `expense_requests` | `id`, `reference` (unique, `EXP-0187`), `requester_id`, `entity_id`, `amount_poisha`, `purpose`, `spent_on`, `project_id`, `suggested_head`, `receipt_file_id`, `status` (`pending`, `approved`, `rejected`, `paid`), `decided_by`, `decided_at`, `rejection_reason`, `fund_id`, `budget_head_id`, `transaction_id`, `paid_by`, `paid_at`, `submitted_at`, `deleted_at`, `deleted_by` | A requester withdrawing a pending request sets `deleted_at`. Marking paid creates the `transactions` row in the same batch. Has `expense_request_history`. |
| `expense_request_history` | `id`, `expense_request_id`, `action` (`submitted`, `withdrawn`, `restored`, `approved`, `rejected`, `paid`), `actor_id`, `comment`, `at` | Every status change the requester sees. |
| `salaries` | `id`, `user_id`, `monthly_poisha`, `effective_from` | Fixed monthly salary; a new row for each change. Never written to logs. |
| `salary_payments` | `id`, `user_id`, `month`, `gross_poisha`, `deductions_poisha`, `amount_poisha` (net), `lines` (JSON, poisha), `fund_id`, `budget_head_id`, `paid_on`, `payment_note`, `transaction_id`, `payslip_document_id` | Recording one creates the payslip draft. |

Totals (spent, remaining per budget head, month income and expense, overview) are computed with SQL sums over rows that are not voided, not stored, so they can never drift.

### Document Hub

| Table | Key columns | Notes |
| --- | --- | --- |
| `document_types` | `id`, `key`, `name`, `template_key`, `subject` (`person`, `client`) | Seeded with payslip, offer letter, appointment letter, payment voucher, invoice, quotation, experience, salary and employment certificates, release letter, no-objection letter, notice or memo. |
| `signatories` | `id`, `entity_id`, `name`, `title`, `signature_file_id` | |
| `reference_counters` | `entity_id`, `document_type_id`, `year`, `next_number` | Incremented in the same batch as issuing. |
| `documents` | `id`, `document_type_id`, `entity_id` (null while a draft has none), `subject_user_id`, `client_name`, `reference_no` (unique, null for drafts), `issue_on`, `data` (JSON field values, money in poisha), `signatory_id`, `file_id`, `sha256`, `status` (`draft`, `issued`, `revoked`, `superseded`), `revision`, `supersedes_id`, `created_by`, `created_at`, `updated_at`, `issued_by`, `issued_at`, `revoked_by`, `revoked_at`, `revoke_reason`, `deleted_at`, `deleted_by` | Drafts are editable; discarding one sets `deleted_at`. Issuing assigns `reference_no` from `reference_counters` and stores `sha256` of the issued data in the same batch; the row is then locked. Revoking fills `revoked_by`, `revoked_at` and `revoke_reason` and cannot be undone. A correction is a new revision. The public verify page looks up `reference_no` and shows holder initials only. Has `document_history`. |
| `document_history` | `id`, `document_id`, `action` (`created`, `draft_saved`, `discarded`, `restored`, `issued`, `revoked`, `revised`), `old_value` (JSON), `new_value` (JSON), `actor_id`, `at` | Issue, revoke and revise also write `audit_log` in the same batch. Views of someone else's document write `audit_log` only. |
| `person_files` | `id`, `user_id`, `file_id`, `title`, `kind` (`cv`, `nid`, `certificate`, `contract`, `other`), `uploaded_by`, `uploaded_at`, `deleted_at`, `deleted_by` | Uploaded CVs, NID scans, contracts, NDAs and similar. Private to the person, Admins and Superadmins. |

### Notifications

| Table | Key columns | Notes |
| --- | --- | --- |
| `notifications` | `id`, `user_id`, `kind`, `payload` (JSON), `read_at`, `created_at` | In-app notification center. Mark unread clears `read_at`. |
| `notification_preferences` | `user_id`, `event`, `channel` (`in_app`, `email`, `push`), `enabled`, `updated_at` | Primary key (`user_id`, `event`, `channel`). Only choices that differ from the default are stored. Cells fixed by rule (`always`, `unavailable`) never get a row. |
| `push_subscriptions` | `id`, `user_id`, `endpoint` (unique), `p256dh`, `auth`, `user_agent`, `created_at`, `last_used_at`, `deleted_at` | One per browser or device. Removing a browser, or the push service answering 410 Gone, sets `deleted_at`. |
| `notification_settings` | `user_id`, `quiet_start`, `quiet_end` | Quiet hours for push (Dhaka time). |
| `outbox` | `id`, `channel` (`email`, `push`), `recipient`, `payload` (JSON), `status`, `attempts`, `next_attempt_at` | Worked by the Dispatcher Durable Object. |

### Shared

| Table | Key columns | Notes |
| --- | --- | --- |
| `files` | `id`, `r2_key`, `filename`, `content_type`, `size_bytes`, `sha256`, `owner_module`, `uploaded_by` | Every R2 object has one row. |
| `audit_log` | `id`, `actor_id`, `action`, `target_type`, `target_id`, `target_label`, `details`, `metadata` (JSON), `ip_address`, `user_agent`, `created_at` | Append-only. Never updated or soft-deleted. `details` is one plain sentence and never holds passwords, tokens, codes or salary amounts. Actions are listed in `packages/types/src/audit.ts`. |

## Trash and restore

Admins and Superadmins see soft-deleted items in a Trash view and can restore them. Nothing is ever removed from the database, except revoked Better Auth session rows (see `session`).

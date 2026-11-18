# Database

All data except chat messages lives in one Cloudflare D1 (SQLite) database, accessed through Drizzle ORM. Chat messages live in each conversation's Durable Object ([decision 0006](../17-decisions/0006-chat-storage-in-durable-objects.md)). Migrations are in `/database/migrations` and applied with Wrangler.

## Conventions

- **IDs:** text, UUIDv7 (sortable by time). Never sequential numbers in URLs.
- **Timestamps:** integer Unix milliseconds in UTC, named `*_at`. Calendar dates (a Log Book week, an expense date) are text `YYYY-MM-DD` in Asia/Dhaka, named `*_on`.
- **Money:** integer poisha, named `*_poisha` (1 taka = 100 poisha). Never floats. BDT only.
- **Standard columns** on most tables: `created_at`, `updated_at`, `created_by`, and for soft delete `deleted_at`, `deleted_by`. Queries exclude soft-deleted rows by default.
- **Ordering:** lists, cards and checklist items use a fractional index text column `position`, so moving one item updates one row.
- **History:** tables whose changes must be traceable have a matching `*_history` table that stores the old and new values, who changed them and when. It is written in the same `db.batch()` as the change.
- **Enums** are text columns with a CHECK constraint.
- **Atomic writes:** anything that must succeed together goes in one `db.batch()`, which D1 runs as a single transaction.

## Tables by module

### Accounts & Security

Better Auth owns `user`, `session`, `account` (password credential) and `verification`, plus its `two_factor` table. Big Brain adds its own columns and tables around them.

| Table | Key columns | Notes |
| --- | --- | --- |
| `user` | `id`, `email` (unique), `name`, `avatar_file_id`, `role_id`, `permission_level` (`member`, `admin`, `superadmin`), `status` (`invited`, `active`, `deactivated`), `phone`, `joined_on`, `must_change_password`, `two_factor_enabled` | Extended Better Auth table. Deactivated users are never deleted. |
| `session` | `id`, `user_id`, `token`, `expires_at`, `ip_address`, `user_agent`, `last_active_at` | Shown in the active sessions list; revoked on deactivation. |
| `two_factor` | `user_id`, `secret` (encrypted), `backup_codes` (hashed) | Better Auth plugin table. |
| `invites` | `id`, `email`, `name`, `role_id`, `permission_level`, `token_hash`, `expires_at`, `invited_by`, `accepted_at`, `revoked_at` | One-time setup link. |
| `password_reset_requests` | `id`, `user_id`, `status` (`requested`, `issued`, `used`, `expired`), `handled_by`, `temp_expires_at` | Superadmin-generated temporary password flow. The temporary password itself is never stored in plain text. |
| `login_throttle` | `key` (account or IP), `failed_count`, `window_started_at`, `locked_until` | Sign-in rate limiting. |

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
| `meetings` | `id`, `project_id`, `series_id`, `title`, `agenda`, `starts_at`, `duration_min`, `location`, `link`, `audience` (`everyone`, `specific`), `recurrence_rule`, `organizer_id`, `post_to_channel`, `notes`, `cancelled_at` | One row per occurrence; a series shares `series_id` and its rule. |
| `meeting_invitees` | `meeting_id`, `user_id` | Filled with all project members when the audience is `everyone`. |
| `meeting_reminders_sent` | `meeting_id`, `sent_at` | Prevents duplicate 15-minute reminders. |

### Chat

Metadata in D1:

| Table | Key columns | Notes |
| --- | --- | --- |
| `conversations` | `id`, `kind` (`project`, `channel`, `dm`, `group_dm`), `project_id`, `name`, `visibility` (`public`, `private`), `archived_at` | Project conversations are created with the project. |
| `conversation_members` | `conversation_id`, `user_id`, `last_read_message_id`, `muted`, `joined_at` | Unread counts and mute settings. |
| `saved_messages` | `user_id`, `conversation_id`, `message_id` | |

Inside each conversation's Durable Object (SQLite):

| Table | Key columns | Notes |
| --- | --- | --- |
| `messages` | `id`, `author_id`, `kind` (`text`, `gif`, `sticker`, `sound`, `voice`, `file`, `system`), `body`, `is_emoji_only`, `file_ids`, `thread_root_id`, `also_in_channel`, `edited_at`, `deleted_at`, `created_at` | `kind` and `is_emoji_only` drive Clear Clutter. |
| `message_edits` | `message_id`, `old_body`, `edited_at` | Edit history. |
| `reactions` | `message_id`, `user_id`, `emoji` | |
| `pins` | `message_id`, `pinned_by`, `pinned_at` | |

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
| `fund_projects` | `fund_id`, `project_id` | |
| `fund_files` | `fund_id`, `file_id` | Agreements, award letters. |
| `budget_heads` | `id`, `fund_id`, `name`, `allocated_poisha` | Has history. |
| `transactions` | `id`, `fund_id`, `budget_head_id`, `direction` (`income`, `expense`), `amount_poisha`, `occurred_on`, `description`, `payee`, `receipt_file_id`, `project_id`, `expense_request_id`, `salary_payment_id`, `entered_by` | Has `transaction_history`. Refused if `occurred_on` falls in a closed month. |
| `closed_months` | `month` (`YYYY-MM`), `closed_by`, `closed_at`, `reopened_by`, `reopened_at` | |
| `expense_requests` | `id`, `requester_id`, `amount_poisha`, `purpose`, `spent_on`, `project_id`, `receipt_file_id`, `status` (`submitted`, `approved`, `rejected`, `paid`), `decided_by`, `decided_at`, `decision_comment`, `transaction_id`, `paid_at` | |
| `salaries` | `id`, `user_id`, `monthly_poisha`, `effective_from` | Fixed monthly salary; a new row for each change. |
| `salary_payments` | `id`, `user_id`, `month`, `amount_poisha`, `fund_id`, `budget_head_id`, `paid_on`, `transaction_id`, `payslip_document_id` | Recording one creates the payslip draft. |

Totals (spent, remaining per budget head, overview) are computed with SQL sums, not stored, so they can never drift.

### Document Hub

| Table | Key columns | Notes |
| --- | --- | --- |
| `document_types` | `id`, `key`, `name`, `template_key`, `subject` (`person`, `client`) | Seeded with payslip, offer letter, appointment letter, payment voucher, invoice, quotation, experience, salary and employment certificates, release letter, no-objection letter, notice or memo. |
| `signatories` | `id`, `entity_id`, `name`, `title`, `signature_file_id` | |
| `reference_counters` | `entity_id`, `document_type_id`, `year`, `next_number` | Incremented in the same batch as issuing. |
| `documents` | `id`, `document_type_id`, `entity_id`, `subject_user_id`, `client_name`, `reference_no` (unique), `issue_on`, `data` (JSON), `file_id`, `sha256`, `status` (`draft`, `issued`, `superseded`), `revision`, `supersedes_id`, `verify_token`, `issued_by`, `issued_at` | Issued rows are locked; a correction is a new revision. |
| `person_files` | `id`, `user_id`, `file_id`, `title`, `uploaded_by` | Uploaded contracts, NDAs and similar. |

### Notifications

| Table | Key columns | Notes |
| --- | --- | --- |
| `notifications` | `id`, `user_id`, `kind`, `payload` (JSON), `read_at`, `created_at` | In-app notification center. |
| `push_subscriptions` | `id`, `user_id`, `endpoint`, `p256dh`, `auth`, `user_agent`, `last_used_at` | One per browser or device. |
| `notification_settings` | `user_id`, `quiet_start`, `quiet_end` | Quiet hours for push. |
| `outbox` | `id`, `channel` (`email`, `push`), `recipient`, `payload` (JSON), `status`, `attempts`, `next_attempt_at` | Worked by the Dispatcher Durable Object. |

### Shared

| Table | Key columns | Notes |
| --- | --- | --- |
| `files` | `id`, `r2_key`, `filename`, `content_type`, `size_bytes`, `sha256`, `owner_module`, `uploaded_by` | Every R2 object has one row. |
| `audit_log` | `id`, `actor_id`, `action`, `target_type`, `target_id`, `metadata` (JSON), `ip_address`, `created_at` | Append-only. Never updated or soft-deleted. |

## Trash and restore

Admins and Superadmins see soft-deleted items in a Trash view and can restore them. Nothing is ever removed from the database.

CREATE TABLE `entities` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`legal_name` text NOT NULL,
	`reference_prefix` text NOT NULL,
	`letterhead_settings` text
);
--> statement-breakpoint
CREATE TABLE `invites` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`role_id` text NOT NULL,
	`permission_level` text NOT NULL,
	`entity_ids` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`invited_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`resent_at` integer,
	`accepted_at` integer,
	`revoked_at` integer,
	`revoked_by` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invites_token_hash_unique` ON `invites` (`token_hash`);--> statement-breakpoint
CREATE TABLE `known_devices` (
	`user_id` text NOT NULL,
	`fingerprint` text NOT NULL,
	`first_seen_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `fingerprint`)
);
--> statement-breakpoint
CREATE TABLE `login_throttle` (
	`key` text PRIMARY KEY NOT NULL,
	`failed_count` integer NOT NULL,
	`window_started_at` integer NOT NULL,
	`locked_until` integer
);
--> statement-breakpoint
CREATE TABLE `password_reset_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`status` text NOT NULL,
	`handled_by` text,
	`temp_expires_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `password_reset_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `password_reset_tokens_token_hash_unique` ON `password_reset_tokens` (`token_hash`);--> statement-breakpoint
CREATE TABLE `roles` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`color_hex` text NOT NULL,
	`default_permission_level` text NOT NULL,
	`is_superadmin_role` integer DEFAULT false NOT NULL,
	`logbook_exempt` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`created_by` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `roles_name_unique` ON `roles` (`name`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`stage` text NOT NULL,
	`expires_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`city` text,
	`created_at` integer NOT NULL,
	`last_active_at` integer NOT NULL,
	`failed_codes` integer DEFAULT 0 NOT NULL,
	`email_code_hash` text,
	`email_code_expires_at` integer,
	`email_code_sent_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_hash_unique` ON `session` (`token_hash`);--> statement-breakpoint
CREATE INDEX `session_user_idx` ON `session` (`user_id`);--> statement-breakpoint
CREATE TABLE `two_factor` (
	`user_id` text PRIMARY KEY NOT NULL,
	`secret_encrypted` text,
	`pending_secret_encrypted` text,
	`recovery_code_hashes` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `user_entities` (
	`user_id` text NOT NULL,
	`entity_id` text NOT NULL,
	`added_by` text,
	`added_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `entity_id`)
);
--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`title` text,
	`phone` text,
	`avatar_file_id` text,
	`role_id` text NOT NULL,
	`permission_level` text NOT NULL,
	`status` text NOT NULL,
	`joined_at` integer NOT NULL,
	`password_hash` text,
	`must_change_password` integer DEFAULT false NOT NULL,
	`temp_password_expires_at` integer,
	`password_changed_at` integer,
	`two_factor_enabled` integer DEFAULT false NOT NULL,
	`two_factor_email_enabled` integer DEFAULT false NOT NULL,
	`theme` text DEFAULT 'standard' NOT NULL,
	`color_mode` text DEFAULT 'auto' NOT NULL,
	`sounds_on` integer DEFAULT false NOT NULL,
	`invited_at` integer,
	`deactivated_at` integer,
	`deactivated_by` text,
	`last_active_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`created_by` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE INDEX `user_role_idx` ON `user` (`role_id`);--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_id` text NOT NULL,
	`action` text NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text NOT NULL,
	`target_label` text NOT NULL,
	`details` text NOT NULL,
	`metadata` text,
	`ip_address` text,
	`user_agent` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audit_created_idx` ON `audit_log` (`created_at`);--> statement-breakpoint
CREATE INDEX `audit_actor_idx` ON `audit_log` (`actor_id`);--> statement-breakpoint
CREATE INDEX `audit_target_idx` ON `audit_log` (`target_id`);--> statement-breakpoint
CREATE TABLE `files` (
	`id` text PRIMARY KEY NOT NULL,
	`r2_key` text NOT NULL,
	`filename` text NOT NULL,
	`content_type` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`sha256` text,
	`owner_module` text NOT NULL,
	`uploaded_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`confirmed_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `files_r2_key_unique` ON `files` (`r2_key`);--> statement-breakpoint
CREATE TABLE `notification_preferences` (
	`user_id` text NOT NULL,
	`event` text NOT NULL,
	`channel` text NOT NULL,
	`enabled` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `event`, `channel`)
);
--> statement-breakpoint
CREATE TABLE `notification_settings` (
	`user_id` text PRIMARY KEY NOT NULL,
	`quiet_start` text,
	`quiet_end` text
);
--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`payload` text NOT NULL,
	`read_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `notifications_user_idx` ON `notifications` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`channel` text NOT NULL,
	`recipient` text NOT NULL,
	`payload` text NOT NULL,
	`status` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` integer NOT NULL,
	`last_error` text,
	`created_at` integer NOT NULL,
	`sent_at` integer
);
--> statement-breakpoint
CREATE INDEX `outbox_pending_idx` ON `outbox` (`status`,`next_attempt_at`);--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`user_agent` text,
	`created_at` integer NOT NULL,
	`last_used_at` integer,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscriptions_endpoint_unique` ON `push_subscriptions` (`endpoint`);--> statement-breakpoint
CREATE TABLE `boards` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`name` text NOT NULL,
	`position` real DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`archived_at` integer
);
--> statement-breakpoint
CREATE INDEX `boards_project_idx` ON `boards` (`project_id`);--> statement-breakpoint
CREATE TABLE `card_assignees` (
	`card_id` text NOT NULL,
	`user_id` text NOT NULL,
	PRIMARY KEY(`card_id`, `user_id`)
);
--> statement-breakpoint
CREATE INDEX `card_assignees_user_idx` ON `card_assignees` (`user_id`);--> statement-breakpoint
CREATE TABLE `card_attachments` (
	`id` text PRIMARY KEY NOT NULL,
	`card_id` text NOT NULL,
	`file_id` text,
	`name` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`mime_type` text NOT NULL,
	`uploaded_by` text NOT NULL,
	`uploaded_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE INDEX `card_attachments_card_idx` ON `card_attachments` (`card_id`);--> statement-breakpoint
CREATE INDEX `card_attachments_file_idx` ON `card_attachments` (`file_id`);--> statement-breakpoint
CREATE TABLE `card_comments` (
	`id` text PRIMARY KEY NOT NULL,
	`card_id` text NOT NULL,
	`author_id` text NOT NULL,
	`body` text NOT NULL,
	`created_at` integer NOT NULL,
	`edited_at` integer,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE INDEX `card_comments_card_idx` ON `card_comments` (`card_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `card_history` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`card_id` text,
	`actor_id` text NOT NULL,
	`kind` text NOT NULL,
	`summary` text NOT NULL,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `card_history_project_idx` ON `card_history` (`project_id`,`at`);--> statement-breakpoint
CREATE INDEX `card_history_card_idx` ON `card_history` (`card_id`,`at`);--> statement-breakpoint
CREATE TABLE `card_labels` (
	`card_id` text NOT NULL,
	`label_id` text NOT NULL,
	PRIMARY KEY(`card_id`, `label_id`)
);
--> statement-breakpoint
CREATE TABLE `card_watchers` (
	`card_id` text NOT NULL,
	`user_id` text NOT NULL,
	PRIMARY KEY(`card_id`, `user_id`)
);
--> statement-breakpoint
CREATE TABLE `cards` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`board_id` text NOT NULL,
	`list_id` text NOT NULL,
	`reference` text NOT NULL,
	`number` integer NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`position` real NOT NULL,
	`start_on` text,
	`due_on` text,
	`completed_at` integer,
	`completed_by` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`archived_at` integer,
	`archived_by` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cards_reference_idx` ON `cards` (`reference`);--> statement-breakpoint
CREATE INDEX `cards_list_idx` ON `cards` (`list_id`,`position`);--> statement-breakpoint
CREATE INDEX `cards_board_idx` ON `cards` (`board_id`);--> statement-breakpoint
CREATE INDEX `cards_project_idx` ON `cards` (`project_id`);--> statement-breakpoint
CREATE INDEX `cards_completed_idx` ON `cards` (`completed_by`,`completed_at`);--> statement-breakpoint
CREATE TABLE `checklist_items` (
	`id` text PRIMARY KEY NOT NULL,
	`card_id` text NOT NULL,
	`text` text NOT NULL,
	`done_at` integer,
	`done_by` text,
	`position` real NOT NULL,
	`created_at` integer NOT NULL,
	`deleted_at` integer,
	`deleted_by` text
);
--> statement-breakpoint
CREATE INDEX `checklist_items_card_idx` ON `checklist_items` (`card_id`,`position`);--> statement-breakpoint
CREATE TABLE `labels` (
	`id` text PRIMARY KEY NOT NULL,
	`board_id` text NOT NULL,
	`name` text NOT NULL,
	`color_hex` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `labels_board_idx` ON `labels` (`board_id`);--> statement-breakpoint
CREATE TABLE `lists` (
	`id` text PRIMARY KEY NOT NULL,
	`board_id` text NOT NULL,
	`name` text NOT NULL,
	`position` real NOT NULL,
	`wip_limit` integer,
	`is_done` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`archived_at` integer
);
--> statement-breakpoint
CREATE INDEX `lists_board_idx` ON `lists` (`board_id`,`position`);--> statement-breakpoint
CREATE TABLE `project_members` (
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`project_role` text NOT NULL,
	`added_by` text,
	`added_at` integer NOT NULL,
	`removed_at` integer,
	`removed_by` text,
	PRIMARY KEY(`project_id`, `user_id`)
);
--> statement-breakpoint
CREATE INDEX `project_members_user_idx` ON `project_members` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `project_members_overseer_idx` ON `project_members` (`project_id`) WHERE project_role = 'overseer' and removed_at is null;--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`key` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`entity_scope` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`next_card_number` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`created_by` text,
	`archived_at` integer,
	`archived_by` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `projects_key_idx` ON `projects` (`key`);--> statement-breakpoint
CREATE INDEX `projects_status_idx` ON `projects` (`status`);--> statement-breakpoint
CREATE TABLE `chat_attachments` (
	`file_id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`uploaded_by` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `chat_attachments_conversation_idx` ON `chat_attachments` (`conversation_id`);--> statement-breakpoint
CREATE TABLE `chat_exports` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`requested_by` text NOT NULL,
	`reason` text NOT NULL,
	`file_id` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `conversation_members` (
	`conversation_id` text NOT NULL,
	`user_id` text NOT NULL,
	`last_read_message_id` text,
	`last_read_at` integer,
	`unread_count` integer DEFAULT 0 NOT NULL,
	`mentioned` integer DEFAULT false NOT NULL,
	`muted` integer DEFAULT false NOT NULL,
	`clear_clutter` integer DEFAULT false NOT NULL,
	`joined_at` integer NOT NULL,
	`left_at` integer,
	PRIMARY KEY(`conversation_id`, `user_id`)
);
--> statement-breakpoint
CREATE INDEX `conversation_members_user_idx` ON `conversation_members` (`user_id`);--> statement-breakpoint
CREATE TABLE `conversations` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`project_id` text,
	`entity_id` text,
	`name` text NOT NULL,
	`topic` text,
	`post_level` text DEFAULT 'member' NOT NULL,
	`dm_key` text,
	`last_message_at` integer,
	`created_by` text,
	`created_at` integer NOT NULL,
	`archived_at` integer,
	`archived_by` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `conversations_name_idx` ON `conversations` (`name`) WHERE "conversations"."kind" != 'dm';--> statement-breakpoint
CREATE UNIQUE INDEX `conversations_dm_key_idx` ON `conversations` (`dm_key`);--> statement-breakpoint
CREATE INDEX `conversations_project_idx` ON `conversations` (`project_id`);--> statement-breakpoint
CREATE INDEX `conversations_last_message_idx` ON `conversations` (`last_message_at`);--> statement-breakpoint
CREATE TABLE `saved_messages` (
	`user_id` text NOT NULL,
	`conversation_id` text NOT NULL,
	`message_id` text NOT NULL,
	`saved_at` integer NOT NULL,
	`deleted_at` integer,
	PRIMARY KEY(`user_id`, `message_id`)
);
--> statement-breakpoint
CREATE TABLE `meeting_action_items` (
	`id` text PRIMARY KEY NOT NULL,
	`meeting_id` text NOT NULL,
	`text` text NOT NULL,
	`assignee_id` text,
	`due_on` text,
	`done_at` integer,
	`done_by` text,
	`position` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`deleted_by` text
);
--> statement-breakpoint
CREATE INDEX `meeting_action_items_meeting_idx` ON `meeting_action_items` (`meeting_id`);--> statement-breakpoint
CREATE TABLE `meeting_invitees` (
	`meeting_id` text NOT NULL,
	`user_id` text NOT NULL,
	`attended` integer,
	`attendance_recorded_by` text,
	`attendance_recorded_at` integer,
	PRIMARY KEY(`meeting_id`, `user_id`)
);
--> statement-breakpoint
CREATE INDEX `meeting_invitees_user_idx` ON `meeting_invitees` (`user_id`);--> statement-breakpoint
CREATE TABLE `meeting_reminders_sent` (
	`meeting_id` text PRIMARY KEY NOT NULL,
	`sent_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `meeting_series` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text,
	`entity_id` text,
	`organizer_id` text NOT NULL,
	`frequency` text NOT NULL,
	`interval` integer DEFAULT 1 NOT NULL,
	`until_on` text,
	`count` integer,
	`first_starts_at` integer NOT NULL,
	`first_ends_at` integer NOT NULL,
	`title` text NOT NULL,
	`agenda` text DEFAULT '' NOT NULL,
	`kind` text NOT NULL,
	`place` text,
	`link` text,
	`post_to_channel` integer DEFAULT false NOT NULL,
	`invitee_ids` text NOT NULL,
	`ended_at` integer,
	`ended_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `meeting_series_project_idx` ON `meeting_series` (`project_id`);--> statement-breakpoint
CREATE TABLE `meetings` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text,
	`entity_id` text,
	`series_id` text,
	`occurrence_on` text,
	`title` text NOT NULL,
	`agenda` text DEFAULT '' NOT NULL,
	`starts_at` integer NOT NULL,
	`ends_at` integer NOT NULL,
	`kind` text NOT NULL,
	`place` text,
	`link` text,
	`audience` text DEFAULT 'specific' NOT NULL,
	`organizer_id` text NOT NULL,
	`post_to_channel` integer DEFAULT false NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`notes_updated_at` integer,
	`notes_updated_by` text,
	`cancelled_at` integer,
	`cancelled_by` text,
	`cancel_reason` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `meetings_series_occurrence_idx` ON `meetings` (`series_id`,`occurrence_on`);--> statement-breakpoint
CREATE INDEX `meetings_starts_idx` ON `meetings` (`starts_at`);--> statement-breakpoint
CREATE INDEX `meetings_project_idx` ON `meetings` (`project_id`);--> statement-breakpoint
CREATE TABLE `logbook_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`week_start_on` text NOT NULL,
	`bullets` text NOT NULL,
	`status` text NOT NULL,
	`submitted_at` integer,
	`edit_count` integer DEFAULT 0 NOT NULL,
	`is_late` integer DEFAULT false NOT NULL,
	`saved_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `logbook_entries_user_week_idx` ON `logbook_entries` (`user_id`,`week_start_on`);--> statement-breakpoint
CREATE INDEX `logbook_entries_week_idx` ON `logbook_entries` (`week_start_on`);--> statement-breakpoint
CREATE TABLE `logbook_entry_history` (
	`id` text PRIMARY KEY NOT NULL,
	`entry_id` text NOT NULL,
	`kind` text NOT NULL,
	`bullets` text NOT NULL,
	`edited_by` text NOT NULL,
	`edited_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `logbook_history_entry_idx` ON `logbook_entry_history` (`entry_id`,`edited_at`);--> statement-breakpoint
CREATE TABLE `logbook_reminders` (
	`user_id` text NOT NULL,
	`week_start_on` text NOT NULL,
	`emailed_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `week_start_on`)
);
--> statement-breakpoint
CREATE TABLE `budget_head_history` (
	`id` text PRIMARY KEY NOT NULL,
	`budget_head_id` text NOT NULL,
	`action` text NOT NULL,
	`old_value` text,
	`new_value` text,
	`changed_by` text NOT NULL,
	`changed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `budget_head_history_idx` ON `budget_head_history` (`budget_head_id`);--> statement-breakpoint
CREATE TABLE `budget_heads` (
	`id` text PRIMARY KEY NOT NULL,
	`fund_id` text NOT NULL,
	`name` text NOT NULL,
	`allocated_poisha` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `budget_heads_fund_idx` ON `budget_heads` (`fund_id`);--> statement-breakpoint
CREATE TABLE `expense_request_history` (
	`id` text PRIMARY KEY NOT NULL,
	`expense_request_id` text NOT NULL,
	`action` text NOT NULL,
	`actor_id` text NOT NULL,
	`comment` text,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `expense_request_history_idx` ON `expense_request_history` (`expense_request_id`);--> statement-breakpoint
CREATE TABLE `expense_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`reference` text NOT NULL,
	`requester_id` text NOT NULL,
	`entity_id` text NOT NULL,
	`amount_poisha` integer NOT NULL,
	`purpose` text NOT NULL,
	`spent_on` text NOT NULL,
	`project_id` text,
	`suggested_head` text,
	`receipt_file_id` text,
	`status` text NOT NULL,
	`decided_by` text,
	`decided_at` integer,
	`rejection_reason` text,
	`fund_id` text,
	`budget_head_id` text,
	`transaction_id` text,
	`paid_by` text,
	`paid_at` integer,
	`submitted_at` integer NOT NULL,
	`deleted_at` integer,
	`deleted_by` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `expense_requests_reference_idx` ON `expense_requests` (`reference`);--> statement-breakpoint
CREATE INDEX `expense_requests_requester_idx` ON `expense_requests` (`requester_id`);--> statement-breakpoint
CREATE INDEX `expense_requests_status_idx` ON `expense_requests` (`status`);--> statement-breakpoint
CREATE TABLE `finance_month_history` (
	`id` text PRIMARY KEY NOT NULL,
	`month` text NOT NULL,
	`action` text NOT NULL,
	`reason` text,
	`acted_by` text NOT NULL,
	`acted_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `finance_month_history_idx` ON `finance_month_history` (`month`);--> statement-breakpoint
CREATE TABLE `finance_months` (
	`month` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`closed_at` integer,
	`closed_by` text,
	`reopened_at` integer,
	`reopened_by` text,
	`reopen_reason` text
);
--> statement-breakpoint
CREATE TABLE `fund_files` (
	`fund_id` text NOT NULL,
	`file_id` text NOT NULL,
	PRIMARY KEY(`fund_id`, `file_id`)
);
--> statement-breakpoint
CREATE TABLE `fund_history` (
	`id` text PRIMARY KEY NOT NULL,
	`fund_id` text NOT NULL,
	`action` text NOT NULL,
	`old_value` text,
	`new_value` text,
	`changed_by` text NOT NULL,
	`changed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `fund_history_fund_idx` ON `fund_history` (`fund_id`);--> statement-breakpoint
CREATE TABLE `fund_projects` (
	`fund_id` text NOT NULL,
	`project_id` text NOT NULL,
	PRIMARY KEY(`fund_id`, `project_id`)
);
--> statement-breakpoint
CREATE TABLE `funds` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`source` text NOT NULL,
	`entity_scope` text NOT NULL,
	`total_poisha` integer NOT NULL,
	`starts_on` text NOT NULL,
	`ends_on` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`created_by` text
);
--> statement-breakpoint
CREATE TABLE `salaries` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`monthly_poisha` integer NOT NULL,
	`effective_from` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `salaries_user_idx` ON `salaries` (`user_id`,`effective_from`);--> statement-breakpoint
CREATE TABLE `salary_payments` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`month` text NOT NULL,
	`gross_poisha` integer NOT NULL,
	`deductions_poisha` integer NOT NULL,
	`amount_poisha` integer NOT NULL,
	`lines` text NOT NULL,
	`fund_id` text,
	`budget_head_id` text,
	`paid_on` text NOT NULL,
	`payment_note` text,
	`transaction_id` text,
	`payslip_document_id` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `salary_payments_user_month_idx` ON `salary_payments` (`user_id`,`month`);--> statement-breakpoint
CREATE TABLE `transaction_history` (
	`id` text PRIMARY KEY NOT NULL,
	`transaction_id` text NOT NULL,
	`action` text NOT NULL,
	`old_value` text,
	`new_value` text,
	`changed_by` text NOT NULL,
	`changed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `transaction_history_idx` ON `transaction_history` (`transaction_id`);--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`fund_id` text NOT NULL,
	`budget_head_id` text,
	`direction` text NOT NULL,
	`amount_poisha` integer NOT NULL,
	`occurred_on` text NOT NULL,
	`description` text NOT NULL,
	`counterparty` text,
	`receipt_file_id` text,
	`project_id` text,
	`expense_request_id` text,
	`salary_payment_id` text,
	`entered_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`updated_by` text,
	`voided_at` integer,
	`voided_by` text,
	`void_reason` text
);
--> statement-breakpoint
CREATE INDEX `transactions_fund_idx` ON `transactions` (`fund_id`,`occurred_on`);--> statement-breakpoint
CREATE INDEX `transactions_day_idx` ON `transactions` (`occurred_on`);--> statement-breakpoint
CREATE INDEX `transactions_request_idx` ON `transactions` (`expense_request_id`);--> statement-breakpoint
CREATE TABLE `document_history` (
	`id` text PRIMARY KEY NOT NULL,
	`document_id` text NOT NULL,
	`action` text NOT NULL,
	`old_value` text,
	`new_value` text,
	`actor_id` text NOT NULL,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `document_history_doc_idx` ON `document_history` (`document_id`,`at`);--> statement-breakpoint
CREATE TABLE `document_types` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`name` text NOT NULL,
	`template_key` text NOT NULL,
	`subject` text DEFAULT 'person' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`department` text NOT NULL,
	`fields` text NOT NULL,
	`entity_ids` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `document_types_key_unique` ON `document_types` (`key`);--> statement-breakpoint
CREATE TABLE `documents` (
	`id` text PRIMARY KEY NOT NULL,
	`document_type_id` text NOT NULL,
	`entity_id` text,
	`subject_user_id` text,
	`client_name` text,
	`reference_no` text,
	`reference_key` text,
	`issue_on` text,
	`data` text NOT NULL,
	`signatory_id` text,
	`file_id` text,
	`sha256` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`supersedes_id` text,
	`created_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`issued_by` text,
	`issued_at` integer,
	`revoked_by` text,
	`revoked_at` integer,
	`revoke_reason` text,
	`deleted_at` integer,
	`deleted_by` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `documents_reference_idx` ON `documents` (`reference_no`);--> statement-breakpoint
CREATE UNIQUE INDEX `documents_reference_key_idx` ON `documents` (`reference_key`);--> statement-breakpoint
CREATE INDEX `documents_subject_idx` ON `documents` (`subject_user_id`);--> statement-breakpoint
CREATE INDEX `documents_status_idx` ON `documents` (`status`,`issued_at`);--> statement-breakpoint
CREATE TABLE `person_files` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`file_id` text NOT NULL,
	`title` text NOT NULL,
	`kind` text NOT NULL,
	`uploaded_by` text NOT NULL,
	`uploaded_at` integer NOT NULL,
	`deleted_at` integer,
	`deleted_by` text
);
--> statement-breakpoint
CREATE INDEX `person_files_user_idx` ON `person_files` (`user_id`);--> statement-breakpoint
CREATE TABLE `reference_counters` (
	`entity_id` text NOT NULL,
	`document_type_id` text DEFAULT 'all' NOT NULL,
	`year` integer NOT NULL,
	`next_number` integer NOT NULL,
	PRIMARY KEY(`entity_id`, `document_type_id`, `year`)
);
--> statement-breakpoint
CREATE TABLE `signatories` (
	`id` text PRIMARY KEY NOT NULL,
	`entity_id` text NOT NULL,
	`name` text NOT NULL,
	`title` text NOT NULL,
	`signature_file_id` text
);

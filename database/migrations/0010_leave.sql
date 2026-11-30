CREATE TABLE `holidays` (
	`id` text PRIMARY KEY NOT NULL,
	`day` text NOT NULL,
	`name` text NOT NULL,
	`entity_scope` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`created_by` text,
	`deleted_at` integer,
	`deleted_by` text
);
--> statement-breakpoint
CREATE INDEX `holidays_day_idx` ON `holidays` (`day`);--> statement-breakpoint
CREATE TABLE `leave_adjustments` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`type_id` text NOT NULL,
	`year` integer NOT NULL,
	`half_days` integer NOT NULL,
	`note` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `leave_adjustments_user_idx` ON `leave_adjustments` (`user_id`,`year`);--> statement-breakpoint
CREATE TABLE `leave_eligibility` (
	`user_id` text NOT NULL,
	`type_id` text NOT NULL,
	`granted_by` text NOT NULL,
	`granted_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `type_id`)
);
--> statement-breakpoint
CREATE TABLE `leave_request_history` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`action` text NOT NULL,
	`old_value` text,
	`new_value` text,
	`changed_by` text NOT NULL,
	`changed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `leave_request_history_idx` ON `leave_request_history` (`request_id`);--> statement-breakpoint
CREATE TABLE `leave_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`type_id` text NOT NULL,
	`start_on` text NOT NULL,
	`end_on` text NOT NULL,
	`part` text DEFAULT 'full' NOT NULL,
	`half_days` integer NOT NULL,
	`reason` text NOT NULL,
	`attachment_file_id` text,
	`cover_user_id` text,
	`status` text NOT NULL,
	`decided_by` text,
	`decided_at` integer,
	`decision_note` text,
	`recorded_by` text,
	`self_approved` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`created_by` text,
	`deleted_at` integer,
	`deleted_by` text
);
--> statement-breakpoint
CREATE INDEX `leave_requests_user_idx` ON `leave_requests` (`user_id`,`start_on`);--> statement-breakpoint
CREATE INDEX `leave_requests_status_idx` ON `leave_requests` (`status`,`start_on`);--> statement-breakpoint
CREATE TABLE `leave_types` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`code` text NOT NULL,
	`yearly_half_days` integer,
	`counts` text DEFAULT 'working_days' NOT NULL,
	`needs_eligibility` integer DEFAULT false NOT NULL,
	`requires_note_over_days` integer,
	`position` integer DEFAULT 0 NOT NULL,
	`retired_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`created_by` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `leave_types_code_idx` ON `leave_types` (`code`);
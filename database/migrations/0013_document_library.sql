CREATE TABLE `document_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`parent_id` text,
	`position` integer DEFAULT 0 NOT NULL,
	`retired_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `document_expiry_reminders` (
	`item_kind` text NOT NULL,
	`item_id` text NOT NULL,
	`days_before` integer NOT NULL,
	`expires_on` text NOT NULL,
	`sent_at` integer NOT NULL,
	PRIMARY KEY(`item_kind`, `item_id`, `days_before`, `expires_on`)
);
--> statement-breakpoint
CREATE TABLE `document_tag_links` (
	`item_kind` text NOT NULL,
	`item_id` text NOT NULL,
	`tag` text NOT NULL,
	PRIMARY KEY(`item_kind`, `item_id`, `tag`)
);
--> statement-breakpoint
CREATE INDEX `document_tag_links_tag_idx` ON `document_tag_links` (`tag`);--> statement-breakpoint
CREATE TABLE `file_changes` (
	`id` text PRIMARY KEY NOT NULL,
	`person_file_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`field` text NOT NULL,
	`old_value` text NOT NULL,
	`new_value` text NOT NULL,
	`actor_id` text NOT NULL,
	`at` integer NOT NULL,
	`dismissed_at` integer
);
--> statement-breakpoint
CREATE INDEX `file_changes_owner_idx` ON `file_changes` (`owner_id`,`at`);--> statement-breakpoint
CREATE TABLE `library_files` (
	`id` text PRIMARY KEY NOT NULL,
	`item_id` text NOT NULL,
	`file_id` text NOT NULL,
	`version` integer NOT NULL,
	`uploaded_by` text NOT NULL,
	`uploaded_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `library_files_item_idx` ON `library_files` (`item_id`);--> statement-breakpoint
CREATE TABLE `library_items` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`category_id` text NOT NULL,
	`entity` text NOT NULL,
	`counterparty` text,
	`person_id` text,
	`project_id` text,
	`opportunity_id` text,
	`signed_on` text,
	`expires_on` text,
	`notes` text,
	`confidential` integer DEFAULT false NOT NULL,
	`archived_at` integer,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_by` text,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `library_items_category_idx` ON `library_items` (`category_id`);--> statement-breakpoint
CREATE INDEX `library_items_expires_idx` ON `library_items` (`expires_on`);--> statement-breakpoint
ALTER TABLE `documents` ADD `category_id` text;--> statement-breakpoint
ALTER TABLE `documents` ADD `project_id` text;--> statement-breakpoint
ALTER TABLE `documents` ADD `opportunity_id` text;--> statement-breakpoint
ALTER TABLE `documents` ADD `notes` text;--> statement-breakpoint
ALTER TABLE `documents` ADD `expires_on` text;--> statement-breakpoint
ALTER TABLE `person_files` ADD `category_id` text;--> statement-breakpoint
ALTER TABLE `person_files` ADD `entity_id` text;--> statement-breakpoint
ALTER TABLE `person_files` ADD `project_id` text;--> statement-breakpoint
ALTER TABLE `person_files` ADD `notes` text;--> statement-breakpoint
ALTER TABLE `person_files` ADD `expires_on` text;--> statement-breakpoint
ALTER TABLE `person_files` ADD `archived_at` integer;--> statement-breakpoint
ALTER TABLE `person_files` ADD `updated_at` integer;
--> statement-breakpoint
INSERT INTO `document_categories` (`id`, `name`, `parent_id`, `position`, `created_at`) VALUES
	('cat_hr_letters', 'HR letters', NULL, 0, 1796342400000),
	('cat_payroll', 'Payroll', NULL, 1, 1796342400000),
	('cat_personal', 'Personal files', NULL, 2, 1796342400000),
	('cat_contracts', 'Contracts & NDAs', NULL, 3, 1796342400000),
	('cat_mous', 'MoUs', NULL, 4, 1796342400000),
	('cat_funding', 'Funding', NULL, 5, 1796342400000),
	('cat_invoices', 'Invoices', NULL, 6, 1796342400000),
	('cat_other', 'Other', NULL, 7, 1796342400000)
ON CONFLICT DO NOTHING;

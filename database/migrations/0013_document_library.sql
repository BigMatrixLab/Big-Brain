CREATE TABLE `library_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`retired_at` integer,
	`created_at` integer NOT NULL,
	`created_by` text
);
--> statement-breakpoint
CREATE TABLE `library_document_files` (
	`id` text PRIMARY KEY NOT NULL,
	`document_id` text NOT NULL,
	`file_id` text NOT NULL,
	`version` integer NOT NULL,
	`note` text,
	`uploaded_by` text NOT NULL,
	`uploaded_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `library_document_files_version_idx` ON `library_document_files` (`document_id`,`version`);--> statement-breakpoint
CREATE INDEX `library_document_files_file_idx` ON `library_document_files` (`file_id`);--> statement-breakpoint
CREATE TABLE `library_document_history` (
	`id` text PRIMARY KEY NOT NULL,
	`document_id` text NOT NULL,
	`action` text NOT NULL,
	`old_value` text,
	`new_value` text,
	`changed_by` text NOT NULL,
	`changed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `library_document_history_doc_idx` ON `library_document_history` (`document_id`,`changed_at`);--> statement-breakpoint
CREATE TABLE `library_documents` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`category_id` text NOT NULL,
	`entity_scope` text,
	`counterparty` text,
	`project_id` text,
	`opportunity_id` text,
	`signed_on` text,
	`expires_on` text,
	`tags` text DEFAULT '[]' NOT NULL,
	`notes` text,
	`confidential` integer DEFAULT false NOT NULL,
	`current_file_id` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_by` text NOT NULL,
	`updated_at` integer NOT NULL,
	`archived_at` integer,
	`archived_by` text
);
--> statement-breakpoint
CREATE INDEX `library_documents_category_idx` ON `library_documents` (`category_id`);--> statement-breakpoint
CREATE INDEX `library_documents_project_idx` ON `library_documents` (`project_id`);--> statement-breakpoint
CREATE INDEX `library_documents_expires_idx` ON `library_documents` (`expires_on`);--> statement-breakpoint
CREATE INDEX `library_documents_archived_idx` ON `library_documents` (`archived_at`,`updated_at`);--> statement-breakpoint
ALTER TABLE `files` ADD `bucket` text DEFAULT 'r2-main' NOT NULL;--> statement-breakpoint
INSERT OR IGNORE INTO `library_categories` (`id`, `name`, `position`, `created_at`) VALUES
	('lcat_mou', 'MoU', 0, 1796428800000),
	('lcat_nda', 'NDA', 1, 1796428800000),
	('lcat_contract', 'Contract', 2, 1796428800000),
	('lcat_funding_application', 'Funding application', 3, 1796428800000),
	('lcat_funding_document', 'Funding document', 4, 1796428800000),
	('lcat_disbursement_form', 'Disbursement form', 5, 1796428800000),
	('lcat_invoice', 'Invoice', 6, 1796428800000),
	('lcat_other', 'Other', 7, 1796428800000);

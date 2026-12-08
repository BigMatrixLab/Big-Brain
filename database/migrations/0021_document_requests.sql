CREATE TABLE `document_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`document_type_id` text NOT NULL,
	`purpose` text NOT NULL,
	`note` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`document_id` text,
	`decided_by` text,
	`decided_at` integer,
	`decline_reason` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `document_requests_user_idx` ON `document_requests` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `document_requests_status_idx` ON `document_requests` (`status`,`created_at`);
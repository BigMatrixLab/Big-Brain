CREATE TABLE `library_deletion_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`item_id` text NOT NULL,
	`item_title` text NOT NULL,
	`requested_by` text NOT NULL,
	`requested_at` integer NOT NULL,
	`status` text NOT NULL,
	`decided_by` text,
	`decided_at` integer,
	`note` text
);
--> statement-breakpoint
CREATE INDEX `library_deletion_requests_item_idx` ON `library_deletion_requests` (`item_id`,`status`);--> statement-breakpoint
ALTER TABLE `library_items` ADD `deleted_at` integer;--> statement-breakpoint
ALTER TABLE `library_items` ADD `deleted_by` text;
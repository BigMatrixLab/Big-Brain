CREATE TABLE `explorer_folders` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`parent_id` text,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `explorer_folders_owner_idx` ON `explorer_folders` (`owner_id`,`parent_id`);--> statement-breakpoint
CREATE TABLE `explorer_placements` (
	`owner_id` text NOT NULL,
	`item_kind` text NOT NULL,
	`item_id` text NOT NULL,
	`folder_id` text NOT NULL,
	PRIMARY KEY(`owner_id`, `item_kind`, `item_id`)
);
--> statement-breakpoint
CREATE INDEX `explorer_placements_folder_idx` ON `explorer_placements` (`folder_id`);--> statement-breakpoint
CREATE TABLE `explorer_shares` (
	`owner_id` text NOT NULL,
	`viewer_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`owner_id`, `viewer_id`)
);
--> statement-breakpoint
CREATE INDEX `explorer_shares_viewer_idx` ON `explorer_shares` (`viewer_id`);
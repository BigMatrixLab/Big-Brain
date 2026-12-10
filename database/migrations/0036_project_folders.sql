CREATE TABLE `project_folders` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`parent_id` text,
	`name` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `project_folders_project_idx` ON `project_folders` (`project_id`,`parent_id`);--> statement-breakpoint
CREATE TABLE `project_folder_items` (
	`project_id` text NOT NULL,
	`item_kind` text NOT NULL,
	`item_id` text NOT NULL,
	`folder_id` text NOT NULL,
	PRIMARY KEY(`project_id`, `item_kind`, `item_id`)
);
--> statement-breakpoint
CREATE INDEX `project_folder_items_folder_idx` ON `project_folder_items` (`folder_id`);

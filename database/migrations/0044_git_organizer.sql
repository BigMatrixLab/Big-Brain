ALTER TABLE `user` ADD `git_organizer_access` integer;
--> statement-breakpoint
CREATE TABLE `git_projects` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`ops_project_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`created_by` text,
	`deleted_at` integer,
	`deleted_by` text
);
--> statement-breakpoint
CREATE INDEX `git_projects_ops_idx` ON `git_projects` (`ops_project_id`);
--> statement-breakpoint
CREATE TABLE `git_repositories` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`full_name` text NOT NULL,
	`url` text NOT NULL,
	`description` text,
	`language` text,
	`is_private` integer NOT NULL,
	`is_archived` integer NOT NULL,
	`is_fork` integer NOT NULL,
	`default_branch` text,
	`pushed_at` integer,
	`missing_since` integer,
	`git_project_id` text,
	`environment` text,
	`version` text,
	`note` text,
	`first_seen_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `git_repositories_project_idx` ON `git_repositories` (`git_project_id`);
--> statement-breakpoint
CREATE TABLE `git_organizer_history` (
	`id` text PRIMARY KEY NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text NOT NULL,
	`action` text NOT NULL,
	`old_value` text,
	`new_value` text,
	`changed_by` text NOT NULL,
	`changed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `git_organizer_history_idx` ON `git_organizer_history` (`target_id`);
--> statement-breakpoint
CREATE TABLE `git_sync` (
	`id` text PRIMARY KEY NOT NULL,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	`problem` text
);

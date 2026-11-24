CREATE TABLE `fund_opportunity_files` (
	`id` text PRIMARY KEY NOT NULL,
	`opportunity_id` text NOT NULL,
	`file_id` text NOT NULL,
	`kind` text NOT NULL,
	`added_by` text NOT NULL,
	`added_at` integer NOT NULL,
	`removed_at` integer,
	`removed_by` text
);
--> statement-breakpoint
CREATE INDEX `fund_opportunity_files_idx` ON `fund_opportunity_files` (`opportunity_id`);--> statement-breakpoint
CREATE TABLE `fund_opportunity_reminders` (
	`opportunity_id` text NOT NULL,
	`days_before` integer NOT NULL,
	`closes_on` text NOT NULL,
	`sent_at` integer NOT NULL,
	PRIMARY KEY(`opportunity_id`, `days_before`, `closes_on`)
);

CREATE TABLE `activity_digest_state` (
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`covered_until` integer NOT NULL,
	PRIMARY KEY(`user_id`, `kind`)
);
--> statement-breakpoint
CREATE TABLE `activity_email_prefs` (
	`user_id` text NOT NULL,
	`event` text NOT NULL,
	`mode` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `event`)
);
--> statement-breakpoint
CREATE TABLE `activity_events` (
	`id` text PRIMARY KEY NOT NULL,
	`event` text NOT NULL,
	`actor_id` text,
	`text` text NOT NULL,
	`place` text,
	`link` text,
	`budget_deferred` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `activity_events_created_idx` ON `activity_events` (`created_at`);
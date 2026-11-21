CREATE TABLE `calendar_connections` (
	`user_id` text PRIMARY KEY NOT NULL,
	`provider` text DEFAULT 'google' NOT NULL,
	`status` text NOT NULL,
	`google_email` text,
	`refresh_token_enc` text,
	`connected_at` integer,
	`last_synced_at` integer,
	`last_error` text,
	`disconnected_at` integer,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `calendar_connections_status_idx` ON `calendar_connections` (`status`);--> statement-breakpoint
CREATE TABLE `calendar_google_events` (
	`user_id` text NOT NULL,
	`item_id` text NOT NULL,
	`google_event_id` text NOT NULL,
	`hash` text NOT NULL,
	`synced_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `item_id`)
);
--> statement-breakpoint
CREATE TABLE `calendar_settings` (
	`user_id` text PRIMARY KEY NOT NULL,
	`meetings` integer DEFAULT true NOT NULL,
	`card_deadlines` integer DEFAULT true NOT NULL,
	`logbook` integer DEFAULT true NOT NULL,
	`led_projects` integer DEFAULT false NOT NULL,
	`feed_token_hash` text,
	`feed_created_at` integer,
	`feed_last_fetched_at` integer,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `calendar_settings_feed_token_hash_unique` ON `calendar_settings` (`feed_token_hash`);
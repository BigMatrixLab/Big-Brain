CREATE TABLE `clips` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`owner_id` text,
	`system` integer DEFAULT false NOT NULL,
	`visibility` text DEFAULT 'public' NOT NULL,
	`video_file_id` text NOT NULL,
	`poster_file_id` text,
	`size_bytes` integer NOT NULL,
	`duration_ms` integer NOT NULL,
	`width` integer,
	`height` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`deleted_by` text
);
--> statement-breakpoint
CREATE INDEX `clips_owner_idx` ON `clips` (`owner_id`,`deleted_at`);--> statement-breakpoint
CREATE INDEX `clips_list_idx` ON `clips` (`deleted_at`,`visibility`,`created_at`);
CREATE TABLE `guest_meetings` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`title` text NOT NULL,
	`host_id` text NOT NULL,
	`starts_at` integer,
	`ends_at` integer,
	`password_enc` text,
	`access_mode` text DEFAULT 'anyone' NOT NULL,
	`max_people` integer DEFAULT 10 NOT NULL,
	`guest_chat` integer DEFAULT true NOT NULL,
	`join_muted` integer DEFAULT false NOT NULL,
	`ended_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`created_by` text,
	`deleted_at` integer,
	`deleted_by` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `guest_meetings_code_idx` ON `guest_meetings` (`code`);--> statement-breakpoint
CREATE INDEX `guest_meetings_host_idx` ON `guest_meetings` (`host_id`);

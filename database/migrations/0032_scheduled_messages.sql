CREATE TABLE `scheduled_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`conversation_id` text NOT NULL,
	`text` text NOT NULL,
	`send_at` integer NOT NULL,
	`sent_at` integer,
	`canceled_at` integer,
	`failed_at` integer,
	`failure` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `scheduled_messages_due_idx` ON `scheduled_messages` (`sent_at`,`send_at`);--> statement-breakpoint
CREATE INDEX `scheduled_messages_user_idx` ON `scheduled_messages` (`user_id`,`send_at`);

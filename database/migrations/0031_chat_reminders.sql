CREATE TABLE `chat_reminders` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`conversation_id` text,
	`message_id` text,
	`note` text DEFAULT '' NOT NULL,
	`excerpt` text DEFAULT '' NOT NULL,
	`remind_at` integer NOT NULL,
	`sent_at` integer,
	`canceled_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `chat_reminders_due_idx` ON `chat_reminders` (`sent_at`,`remind_at`);--> statement-breakpoint
CREATE INDEX `chat_reminders_user_idx` ON `chat_reminders` (`user_id`,`remind_at`);

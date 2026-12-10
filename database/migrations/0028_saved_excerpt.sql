ALTER TABLE `saved_messages` ADD `excerpt` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `saved_messages` ADD `author_name` text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX `saved_messages_user_idx` ON `saved_messages` (`user_id`,`saved_at`);

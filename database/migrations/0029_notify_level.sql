ALTER TABLE `conversation_members` ADD `notify_level` text DEFAULT 'mentions' NOT NULL;--> statement-breakpoint
UPDATE `conversation_members` SET `notify_level` = 'nothing' WHERE `muted` = 1;

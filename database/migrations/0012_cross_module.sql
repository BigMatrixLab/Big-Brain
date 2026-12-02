ALTER TABLE `cards` ADD `source_conversation_id` text;--> statement-breakpoint
ALTER TABLE `cards` ADD `source_message_id` text;--> statement-breakpoint
ALTER TABLE `meeting_action_items` ADD `card_id` text;
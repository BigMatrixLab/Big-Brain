-- How far each person has read, as the others see it: the small avatars under messages. Unlike last_read_at it is set
-- only by really reading or posting (not by joining), and "Mark as unread" does not move it back.
ALTER TABLE `conversation_members` ADD `seen_at` integer;
--> statement-breakpoint
UPDATE `conversation_members` SET `seen_at` = `last_read_at` WHERE `last_read_message_id` IS NOT NULL;

CREATE TABLE `voice_room_people` (
	`room_id` text NOT NULL,
	`user_id` text NOT NULL,
	`rule` text NOT NULL,
	`created_at` integer NOT NULL,
	`created_by` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `voice_room_people_room_user_idx` ON `voice_room_people` (`room_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `voice_room_people_user_idx` ON `voice_room_people` (`user_id`);--> statement-breakpoint
ALTER TABLE `voice_rooms` ADD `invite_only` integer DEFAULT false NOT NULL;
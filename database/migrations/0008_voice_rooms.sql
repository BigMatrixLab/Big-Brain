-- The live database already has these from the voice branch (its 0005_voice_rooms), so skip what exists.
CREATE TABLE IF NOT EXISTS `voice_rooms` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`conversation_id` text,
	`name` text,
	`enabled` integer DEFAULT true NOT NULL,
	`mode` text DEFAULT 'voice' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`created_by` text,
	`deleted_at` integer,
	`deleted_by` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `voice_rooms_conversation_idx` ON `voice_rooms` (`conversation_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `voice_rooms_kind_idx` ON `voice_rooms` (`kind`);
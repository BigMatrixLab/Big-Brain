CREATE TABLE `project_note_images` (
	`note_id` text NOT NULL,
	`file_id` text NOT NULL,
	`added_by` text NOT NULL,
	`added_at` integer NOT NULL,
	PRIMARY KEY(`note_id`, `file_id`)
);
--> statement-breakpoint
CREATE INDEX `project_note_images_file_idx` ON `project_note_images` (`file_id`);

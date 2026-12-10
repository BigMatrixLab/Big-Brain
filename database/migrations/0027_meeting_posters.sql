CREATE TABLE `meeting_posters` (
	`meeting_key` text PRIMARY KEY NOT NULL,
	`html` text NOT NULL,
	`updated_by` text NOT NULL,
	`updated_at` integer NOT NULL
);

CREATE TABLE `guest_usage` (
	`month` text PRIMARY KEY NOT NULL,
	`meetings` integer DEFAULT 0 NOT NULL,
	`minutes` integer DEFAULT 0 NOT NULL,
	`person_minutes` integer DEFAULT 0 NOT NULL
);

CREATE TABLE `project_files` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`file_id` text,
	`name` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`mime_type` text NOT NULL,
	`uploaded_by` text NOT NULL,
	`uploaded_at` integer NOT NULL,
	`deleted_at` integer,
	`deleted_by` text
);
--> statement-breakpoint
CREATE INDEX `project_files_project_idx` ON `project_files` (`project_id`,`uploaded_at`);--> statement-breakpoint
CREATE INDEX `project_files_file_idx` ON `project_files` (`file_id`);--> statement-breakpoint
ALTER TABLE `card_attachments` ADD `project_file_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `card_attachments_card_project_file_idx` ON `card_attachments` (`card_id`,`project_file_id`);--> statement-breakpoint
CREATE INDEX `card_attachments_project_file_idx` ON `card_attachments` (`project_file_id`);
--> statement-breakpoint
-- Every existing card attachment becomes a project file of its own, in its card's project, and points at it.
-- The new id keeps the attachment's random part ("att_x" becomes "pfl_x"), so it stays time-sortable and unique.
INSERT INTO `project_files` (`id`, `project_id`, `file_id`, `name`, `size_bytes`, `mime_type`, `uploaded_by`, `uploaded_at`, `deleted_at`, `deleted_by`)
SELECT CASE WHEN substr(a.`id`, 1, 4) = 'att_' THEN 'pfl_' || substr(a.`id`, 5) ELSE 'pfl_' || a.`id` END,
	c.`project_id`, a.`file_id`, a.`name`, a.`size_bytes`, a.`mime_type`, a.`uploaded_by`, a.`uploaded_at`, a.`deleted_at`, NULL
FROM `card_attachments` a INNER JOIN `cards` c ON c.`id` = a.`card_id`
WHERE a.`project_file_id` IS NULL;--> statement-breakpoint
UPDATE `card_attachments`
SET `project_file_id` = CASE WHEN substr(`id`, 1, 4) = 'att_' THEN 'pfl_' || substr(`id`, 5) ELSE 'pfl_' || `id` END
WHERE `project_file_id` IS NULL AND `card_id` IN (SELECT `id` FROM `cards`);

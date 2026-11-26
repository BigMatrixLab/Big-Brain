ALTER TABLE `voice_rooms` ADD `project_id` text;--> statement-breakpoint
ALTER TABLE `voice_rooms` ADD `entity_scope` text;--> statement-breakpoint
ALTER TABLE `voice_rooms` ADD `position` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `voice_rooms_project_idx` ON `voice_rooms` (`project_id`);--> statement-breakpoint
-- Voice channels (stored kind "lounge"): one per project that never had one, so rerunning is safe.
-- A project open to both entities gets a null entity_scope.
INSERT INTO `voice_rooms` (`id`, `kind`, `conversation_id`, `name`, `project_id`, `entity_scope`, `position`, `enabled`, `mode`, `created_at`, `updated_at`, `created_by`)
SELECT
	'lng_' || lower(hex(randomblob(12))),
	'lounge',
	NULL,
	p.`name`,
	p.`id`,
	CASE WHEN p.`entity_scope` IN ('solutions', 'lab') THEN p.`entity_scope` ELSE NULL END,
	ROW_NUMBER() OVER (ORDER BY p.`name`, p.`id`) - 1,
	1,
	'voice',
	unixepoch() * 1000,
	unixepoch() * 1000,
	NULL
FROM `projects` p
WHERE NOT EXISTS (
	SELECT 1 FROM `voice_rooms` v
	WHERE v.`project_id` = p.`id` AND v.`kind` = 'lounge'
);

ALTER TABLE `card_assignees` ADD `assigned_by` text;
--> statement-breakpoint
-- Who assigned each person, from the card's history. Unknown stays null: the project's Leads and Overseer answer then.
UPDATE `card_assignees` SET `assigned_by` = (
	SELECT h.`actor_id` FROM `card_history` h JOIN `user` u ON u.`id` = `card_assignees`.`user_id`
	WHERE h.`card_id` = `card_assignees`.`card_id` AND h.`kind` = 'card_assigned' AND substr(h.`summary`, 1, 9) = 'assigned ' AND instr(h.`summary`, u.`name`) > 0
	ORDER BY h.`at` DESC LIMIT 1
);
--> statement-breakpoint
CREATE TABLE `card_relief_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`card_id` text NOT NULL,
	`user_id` text NOT NULL,
	`reason` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`asked_at` integer NOT NULL,
	`answered_at` integer,
	`answered_by` text,
	`given_to` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `card_relief_open_idx` ON `card_relief_requests` (`card_id`,`user_id`) WHERE `status` = 'open';

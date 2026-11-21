CREATE TABLE `fund_people` (
	`fund_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`fund_id`, `user_id`, `role`)
);
--> statement-breakpoint
CREATE TABLE `fund_tags` (
	`fund_id` text NOT NULL,
	`tag` text NOT NULL,
	PRIMARY KEY(`fund_id`, `tag`)
);
--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_budget_heads` (
	`id` text PRIMARY KEY NOT NULL,
	`fund_id` text NOT NULL,
	`name` text NOT NULL,
	`allocated_poisha` integer,
	`position` integer DEFAULT 0 NOT NULL,
	`deleted_at` integer,
	`deleted_by` text
);
--> statement-breakpoint
INSERT INTO `__new_budget_heads`("id", "fund_id", "name", "allocated_poisha") SELECT "id", "fund_id", "name", "allocated_poisha" FROM `budget_heads`;--> statement-breakpoint
DROP TABLE `budget_heads`;--> statement-breakpoint
ALTER TABLE `__new_budget_heads` RENAME TO `budget_heads`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `budget_heads_fund_idx` ON `budget_heads` (`fund_id`);--> statement-breakpoint
ALTER TABLE `funds` ADD `code` text;--> statement-breakpoint
ALTER TABLE `funds` ADD `pi_user_id` text;--> statement-breakpoint
ALTER TABLE `funds` ADD `pi_name` text;--> statement-breakpoint
ALTER TABLE `funds` ADD `award_id` text;--> statement-breakpoint
ALTER TABLE `funds` ADD `project_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `funds_code_idx` ON `funds` (`code`);--> statement-breakpoint
ALTER TABLE `transactions` ADD `expense_no` text;--> statement-breakpoint
ALTER TABLE `transactions` ADD `payee_user_id` text;--> statement-breakpoint
ALTER TABLE `transactions` ADD `receipt_ref` text;--> statement-breakpoint
ALTER TABLE `transactions` ADD `status` text DEFAULT 'approved' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `transactions_expense_no_idx` ON `transactions` (`fund_id`,`expense_no`);--> statement-breakpoint
UPDATE `transactions` SET `status` = 'void' WHERE `voided_at` IS NOT NULL;--> statement-breakpoint
INSERT OR IGNORE INTO `fund_tags`("fund_id", "tag") SELECT "id", CASE WHEN "entity_scope" = 'lab' AND "type" = 'grant' THEN 'lab_grant' ELSE 'company_fund' END FROM `funds`;

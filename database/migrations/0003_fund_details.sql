CREATE TABLE `fund_people` (
	`fund_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`fund_id`, `user_id`, `role`)
);
--> statement-breakpoint
ALTER TABLE `funds` ADD `code` text;--> statement-breakpoint
ALTER TABLE `funds` ADD `pi_user_id` text;--> statement-breakpoint
ALTER TABLE `funds` ADD `pi_name` text;--> statement-breakpoint
ALTER TABLE `funds` ADD `award_id` text;--> statement-breakpoint
ALTER TABLE `funds` ADD `project_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `funds_code_idx` ON `funds` (`code`);--> statement-breakpoint
ALTER TABLE `transactions` ADD `expense_no` text;--> statement-breakpoint
ALTER TABLE `transactions` ADD `receipt_ref` text;--> statement-breakpoint
CREATE UNIQUE INDEX `transactions_expense_no_idx` ON `transactions` (`fund_id`,`expense_no`);
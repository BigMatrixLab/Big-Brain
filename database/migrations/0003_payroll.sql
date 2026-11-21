ALTER TABLE `salaries` ADD `created_by` text;--> statement-breakpoint
ALTER TABLE `salaries` ADD `created_at` integer;--> statement-breakpoint
ALTER TABLE `salaries` ADD `deleted_at` integer;--> statement-breakpoint
ALTER TABLE `salaries` ADD `deleted_by` text;--> statement-breakpoint
ALTER TABLE `salary_payments` ADD `method` text;--> statement-breakpoint
ALTER TABLE `salary_payments` ADD `paid_by` text;--> statement-breakpoint
ALTER TABLE `salary_payments` ADD `paid_at` integer;
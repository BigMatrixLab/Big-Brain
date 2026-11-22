ALTER TABLE `expense_requests` ADD `project_other` text;--> statement-breakpoint
ALTER TABLE `expense_requests` ADD `category` text;--> statement-breakpoint
CREATE INDEX `expense_requests_project_idx` ON `expense_requests` (`project_id`);
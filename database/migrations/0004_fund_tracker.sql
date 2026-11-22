CREATE TABLE `fund_opportunities` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`funder` text NOT NULL,
	`type` text NOT NULL,
	`entity_scope` text NOT NULL,
	`amount_poisha` integer NOT NULL,
	`closes_on` text,
	`link` text,
	`owner_id` text,
	`project_id` text,
	`notes` text,
	`stage` text NOT NULL,
	`position` real NOT NULL,
	`applied_on` text,
	`decided_at` integer,
	`rejection_reason` text,
	`fund_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`created_by` text,
	`deleted_at` integer,
	`deleted_by` text
);
--> statement-breakpoint
CREATE INDEX `fund_opportunities_stage_idx` ON `fund_opportunities` (`stage`,`position`);--> statement-breakpoint
CREATE TABLE `fund_opportunity_history` (
	`id` text PRIMARY KEY NOT NULL,
	`opportunity_id` text NOT NULL,
	`action` text NOT NULL,
	`old_value` text,
	`new_value` text,
	`changed_by` text NOT NULL,
	`changed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `fund_opportunity_history_idx` ON `fund_opportunity_history` (`opportunity_id`);
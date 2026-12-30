CREATE TABLE `personal_orders` (
	`user_id` text NOT NULL,
	`list` text NOT NULL,
	`item_ids` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `list`)
);

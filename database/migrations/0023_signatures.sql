ALTER TABLE `user` ADD `signature_file_id` text;--> statement-breakpoint
ALTER TABLE `documents` ADD `signatory_user_id` text;--> statement-breakpoint
ALTER TABLE `documents` ADD `signatory_name` text;--> statement-breakpoint
ALTER TABLE `documents` ADD `signatory_title` text;--> statement-breakpoint
ALTER TABLE `documents` ADD `signatory_signature_file_id` text;
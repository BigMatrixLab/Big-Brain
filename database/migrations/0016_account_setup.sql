ALTER TABLE `user` ADD `setup_completed_at` integer;
--> statement-breakpoint
-- People who already had an account have nothing left to set up: they get their join date.
UPDATE `user` SET `setup_completed_at` = `joined_at` WHERE `status` <> 'invited' AND `setup_completed_at` IS NULL;

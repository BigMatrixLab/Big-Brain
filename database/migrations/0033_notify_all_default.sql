-- Everyone is notified for every message in a channel until they choose otherwise. People who had not chosen were on "mentions" (the old default).
UPDATE `conversation_members` SET `notify_level` = 'all' WHERE `notify_level` = 'mentions';

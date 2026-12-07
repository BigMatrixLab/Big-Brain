-- The Standard accent Cocoa was replaced by Green (the new default). People who had picked Cocoa get Green.
UPDATE `user` SET `accent_standard` = 'green' WHERE `accent_standard` = 'cocoa';

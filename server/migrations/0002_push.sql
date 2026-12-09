-- Each phone's FCM token, so a push can wake the shop's other phones. NULL: none known.
ALTER TABLE devices ADD COLUMN push_token TEXT;

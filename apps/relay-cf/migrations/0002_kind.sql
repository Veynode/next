-- What a device is, and when a computer last had a line to the relay: one from before there was a relay never had.
ALTER TABLE device ADD COLUMN kind TEXT NOT NULL DEFAULT 'computer';
ALTER TABLE device ADD COLUMN line_at INTEGER;

-- A gateway without accounts of its own: which devices each has, and its passkeys. The tables before this one are of the
-- accounts that were here until then, and nothing reads them any more. The same as `DEVICE_TABLES` in packages/relay.
CREATE TABLE directory (
  account TEXT PRIMARY KEY,
  root TEXT NOT NULL,
  serial INTEGER NOT NULL DEFAULT 0,
  removals TEXT,
  sign_in TEXT
);
CREATE TABLE member (
  account TEXT NOT NULL REFERENCES directory (account) ON DELETE CASCADE,
  id TEXT NOT NULL,
  certificate TEXT NOT NULL,
  name TEXT NOT NULL,
  session TEXT NOT NULL,
  seen INTEGER NOT NULL,
  PRIMARY KEY (account, id)
);
CREATE TABLE passkey (
  id TEXT PRIMARY KEY,
  account TEXT NOT NULL REFERENCES directory (account) ON DELETE CASCADE,
  credential TEXT NOT NULL,
  name TEXT NOT NULL,
  root TEXT NOT NULL,
  made INTEGER NOT NULL
);
CREATE INDEX passkey_account ON passkey (account);

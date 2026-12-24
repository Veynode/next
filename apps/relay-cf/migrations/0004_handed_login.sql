-- Login codes on their way to a computer. The same as `LOGIN_TABLE` in packages/relay.
CREATE TABLE handed_login (
  computer TEXT PRIMARY KEY,
  sealed TEXT NOT NULL,
  until INTEGER NOT NULL
);

-- Phones that ask a computer to let them in. The same as `ASK_TABLE` in packages/relay.
CREATE TABLE asked_login (
  computer TEXT PRIMARY KEY,
  sealed TEXT NOT NULL,
  ip TEXT NOT NULL,
  until INTEGER NOT NULL
);

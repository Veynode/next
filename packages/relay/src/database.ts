/** What the gateway needs of SQLite: of D1 on Cloudflare, of Bun's own on a computer. Foreign keys have to be on. */
export interface Database {
  all<Row>(sql: string, ...values: (string | number | null)[]): Promise<Row[]>;
  /** How many rows it changed. */
  run(sql: string, ...values: (string | number | null)[]): Promise<number>;
}

/** For the devices of the accounts. The Worker has the same in its migrations. */
export const DEVICE_TABLES = `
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
`;

/** Login codes on their way to a computer. It came later, so a gateway that has the others may not have it yet. */
export const LOGIN_TABLE = `
CREATE TABLE IF NOT EXISTS handed_login (
  computer TEXT PRIMARY KEY,
  sealed TEXT NOT NULL,
  until INTEGER NOT NULL
);
`;

/** Phones that ask a computer to let them in. It came later still. `ip`: who asked, as anybody can. */
export const ASK_TABLE = `
CREATE TABLE IF NOT EXISTS asked_login (
  computer TEXT PRIMARY KEY,
  sealed TEXT NOT NULL,
  ip TEXT NOT NULL,
  until INTEGER NOT NULL
);
`;

/** For accounts of its own: what better-auth 1.7 expects, with its rate limit and `via` of `login-codes.ts`, and the keys. */
export const ACCOUNT_TABLES = `
CREATE TABLE "user" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" integer not null, "image" text, "createdAt" date not null, "updatedAt" date not null);
CREATE TABLE "session" ("id" text not null primary key, "expiresAt" date not null, "token" text not null unique, "createdAt" date not null, "updatedAt" date not null, "ipAddress" text, "userAgent" text, "userId" text not null references "user" ("id") on delete cascade, "via" text);
CREATE TABLE "account" ("id" text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "user" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" date, "refreshTokenExpiresAt" date, "scope" text, "password" text, "createdAt" date not null, "updatedAt" date not null);
CREATE TABLE "verification" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expiresAt" date not null, "createdAt" date not null, "updatedAt" date not null);
CREATE TABLE "rateLimit" ("id" text not null primary key, "key" text not null unique, "count" integer not null, "lastRequest" bigint not null);
CREATE INDEX "session_userId_idx" ON "session" ("userId");
CREATE INDEX "account_userId_idx" ON "account" ("userId");
CREATE INDEX "verification_identifier_idx" ON "verification" ("identifier");
CREATE TABLE root (
  account TEXT PRIMARY KEY REFERENCES "user" ("id") ON DELETE CASCADE,
  public_key TEXT NOT NULL,
  wrapped TEXT NOT NULL,
  pending TEXT,
  recovery TEXT
);
`;

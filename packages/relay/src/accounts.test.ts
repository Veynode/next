import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";

import { OwnAccounts } from "./accounts";
import { ACCOUNT_TABLES } from "./database";

const HERE = "http://127.0.0.1:1";
const sqlite = new Database(":memory:");
sqlite.run("PRAGMA foreign_keys = ON");
sqlite.run(ACCOUNT_TABLES);
const accounts = new OwnAccounts({
  database: sqlite,
  db: {
    all: async <Row>(sql: string, ...values: (string | number | null)[]) => sqlite.query(sql).all(...values) as Row[],
    run: async (sql, ...values) => sqlite.query(sql).run(...values).changes,
  },
  secret: "a secret of at least thirty-two letters",
  origin: HERE,
  signUp: "open",
  onReset: () => {},
  onDeleted: async () => {},
});
const ask = async (path: string, body?: object, token = "") => {
  const headers = { authorization: `Bearer ${token}` };
  const request = new Request(HERE, body ? { method: "POST", headers, body: JSON.stringify(body) } : { headers });
  return await accounts.answer(request, path, "10.0.0.1");
};

test("days after signing in a device still ends the session of another, and deletes nothing without the password", async () => {
  const ada = { email: "ada@example.com", password: "the half that a device makes" };
  const mine = (await ask("/api/auth/sign-up/email", { name: "ada", ...ada })).headers.get("set-auth-token")!;
  await ask("/api/auth/sign-in/email", ada);
  sqlite.run(`UPDATE session SET "createdAt" = ?`, [new Date(Date.now() - 5 * 86_400_000).toISOString()]);

  const sessions = async () =>
    (await (await ask("/api/auth/list-sessions", undefined, mine)).json()) as { token: string }[];
  const other = (await sessions()).find(({ token }) => !mine.startsWith(token))!;
  await ask("/api/auth/revoke-session", { token: other.token }, mine);
  expect(await sessions()).toHaveLength(1);

  for (const body of [{}, { password: "" }])
    await expect(ask("/api/auth/delete-user", body, mine)).rejects.toMatchObject({ status: 400 });
  expect((await ask("/api/auth/delete-user", { password: "not that" }, mine)).status).toBe(400);
  expect(await sessions()).toHaveLength(1);
});

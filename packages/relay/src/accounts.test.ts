import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";

import { OwnAccounts } from "./accounts";
import { ACCOUNT_TABLES } from "./database";
import { PASSWORD_TRIES } from "./password-tries";

const HERE = "http://127.0.0.1:1";
let token = "";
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
  onReset: (_, link) => (token = new URL(link).searchParams.get("token")!),
  onDeleted: async () => {},
});
const ask = async (path: string, body: object, session = "", ip = "10.0.0.1") => {
  const headers = { authorization: `Bearer ${session}` };
  const request = new Request(HERE, { method: "POST", headers, body: JSON.stringify(body) });
  return await accounts.answer(request, path, ip);
};

test("days after signing in a device still hears which sessions there are, and deletes nothing without the password", async () => {
  const ada = { email: "ada@example.com", password: "the half that a device makes" };
  const mine = (await ask("/api/auth/sign-up/email", { name: "ada", ...ada })).headers.get("set-auth-token")!;
  await ask("/api/auth/sign-in/email", ada);
  sqlite.run(`UPDATE session SET "createdAt" = ?`, [new Date(Date.now() - 5 * 86_400_000).toISOString()]);

  const sessions = async () =>
    await accounts.sessions(new Request(HERE, { headers: { authorization: `Bearer ${mine}` } }), "10.0.0.1");
  expect(await sessions()).toHaveLength(2);

  for (const body of [{}, { password: "" }])
    await expect(ask("/api/auth/delete-user", body, mine)).rejects.toMatchObject({ status: 400 });
  expect((await ask("/api/auth/delete-user", { password: "not that" }, mine)).status).toBe(400);
  expect(await sessions()).toHaveLength(2);
});

test("wrong passwords for one account are counted from everywhere, and lock the person out neither at home nor after a reset", async () => {
  const eve = { email: "eve@example.com", password: "the half that a device makes" };
  const wrong = { ...eve, password: "another half" };
  let asked = 0;
  const signIn = async (body: object, ip = `10.0.1.${++asked}`) =>
    (await ask("/api/auth/sign-in/email", body, "", ip)).status;
  await ask("/api/auth/sign-up/email", { name: "eve", ...eve }, "", "10.0.0.2");
  expect(await signIn(wrong)).toBe(401);
  sqlite.run(`UPDATE "rateLimit" SET count = ? WHERE key LIKE 'password|%'`, [PASSWORD_TRIES.max - 1]);
  expect(await signIn({ email: eve.email })).toBe(400);
  expect(await signIn(eve)).toBe(429);
  expect(await signIn(wrong, "10.0.0.2")).toBe(401);

  await ask("/api/auth/request-password-reset", { email: eve.email }).catch(() => {});
  const changed = { ...eve, password: "a new half that a device makes" };
  await ask("/api/auth/reset-password", { token, email: eve.email, newPassword: changed.password });
  expect(await signIn(changed)).toBe(200);
});

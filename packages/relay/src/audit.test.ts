import { afterEach, expect, spyOn, test } from "bun:test";

import type { Accounts } from "./accounts";
import type { Devices } from "./devices";
import { Gateway } from "./gateway";
import { Refusal } from "./refusal";

const log = spyOn(console, "log").mockImplementation(() => {});
afterEach(() => void log.mockClear());
const lines = () => log.mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, unknown>);

/** `answer`: of the accounts. */
const gateway = (answer: () => Response, admits = true) =>
  new Gateway({
    accounts: { answer: () => Promise.resolve(answer()) } as unknown as Accounts,
    devices: { admits: () => Promise.resolve(admits) } as unknown as Devices,
    relay: () => ({ online: () => Promise.resolve([]), changed: () => Promise.resolve() }),
  });

const signIn = (email: string) =>
  new Request("https://example.com/api/auth/sign-in/email", {
    method: "POST",
    body: JSON.stringify({ email, password: "its-half" }),
  });

test("each sign-in is written down, right or wrong, with nothing in it that opens anything", async () => {
  const path = "/api/auth/sign-in/email";
  const good = gateway(() => Response.json({ user: { id: "a-1" } }, { headers: { "set-auth-token": "its-token" } }));
  const answer = await good.answer(signIn("Ada@example.com"), path, "192.0.2.1");
  // It is still whole.
  expect(await answer.json()).toEqual({ user: { id: "a-1" } });
  const wrong = gateway(() => {
    throw new Refusal(401, "Wrong", "INVALID_EMAIL_OR_PASSWORD");
  });
  await wrong.answer(signIn("ada@example.com\n"), path, "192.0.2.2");
  const [first, second] = lines();
  expect(first).toMatchObject({ event: path, status: 200, ip: "192.0.2.1", account: "a-1" });
  expect(second).toMatchObject({ status: 401, code: "INVALID_EMAIL_OR_PASSWORD", ip: "192.0.2.2" });
  // The two are of the same person, whom the log does not name.
  expect(first!.email).toBe(second!.email);
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/example\.com|its-token|its-half/i);
});

test("a login code that is made is not in the log", async () => {
  const answer = () => Response.json({ code: "vn_ITSCODE", expiresAt: 1 });
  await gateway(answer).answer(new Request("https://example.com/"), "/api/auth/login-code", "192.0.2.1");
  expect(lines()).toEqual([{ event: "/api/auth/login-code", status: 200, ip: "192.0.2.1" }]);
});

test("what is asked all day is written down only when it is refused", async () => {
  await gateway(() => Response.json({})).answer(new Request("https://example.com/"), "/api/keys/anchor", "");
  expect(lines()).toEqual([]);
  await gateway(() => new Response("", { status: 429 })).answer(
    new Request("https://example.com/"),
    "/api/keys/anchor",
    "",
  );
  expect(lines()).toMatchObject([{ event: "/api/keys/anchor", status: 429 }]);
});

test("no page of another site opens a socket to the relay", async () => {
  const asked = (origin?: string) =>
    gateway(() => new Response()).admits(
      new Request("https://example.com/api/relay?account=a", { headers: origin === undefined ? {} : { origin } }),
    );
  // A program is no page.
  expect(await asked()).not.toBeNull();
  expect(await asked("https://example.com")).not.toBeNull();
  expect(await asked("https://example.com.evil.test")).toBeNull();
  expect(await asked("null")).toBeNull();
  expect(lines()).toMatchObject([{ event: "/api/relay" }, { event: "/api/relay" }]);
});

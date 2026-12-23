import type { MyAccount, SignedInAs } from "@veynode/protocol";
import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";

import { Usage } from "./arguments";
import type { AskNode } from "./ask-node";
import { login, readWish } from "./login";

const GATEWAY = "https://gateway.example.com";
const code = `vn_${"a".repeat(32)}.${"B".repeat(32)}`;
const says = spyOn(console, "log");
beforeAll(() => void says.mockImplementation(() => {}));
afterAll(() => says.mockRestore());

/** A node with these answers, and somebody at the terminal who gives these one after the other. */
function fake(answers: Record<string, unknown>, typed?: string[]) {
  const asked: string[] = [];
  const ask = (async (method) => {
    asked.push(method);
    return answers[method] ?? null;
  }) as AskNode;
  const person = typed && { ask: async () => typed.shift() ?? "" };
  const wish = readWish([], {}, GATEWAY, {});
  return {
    asked,
    login: (more: Partial<typeof wish>) =>
      login({ ...wish, ...more }, person, async () => ask).catch((error: Error) => error.message),
  };
}

test("a code is found in the whole line that a page shows, and the gateway in it counts", () => {
  const line = `curl -fsSL ${GATEWAY}/install.sh | VEYNODE_LOGIN_CODE='${code} --server ${GATEWAY}' sh`;
  const usual = "https://own.example.com";
  expect(readWish(["vn", "login", code], {}, usual, {})).toMatchObject({ code, gateway: "https://veynode.com/next" });
  expect(readWish([code], {}, usual, { VEYNODE_ACCOUNT_URL: usual }).gateway).toBe(usual);
  expect(readWish([], {}, usual, {}).gateway).toBe(usual);
  expect(readWish([line], {}, usual, {})).toMatchObject({ code, gateway: GATEWAY });
  expect(readWish([], { yes: true }, usual, { VEYNODE_LOGIN_CODE: `${code} --server ${GATEWAY}` })).toMatchObject({
    ...{ code, gateway: GATEWAY, yes: true },
  });
  expect(readWish([code], { server: "other.example.com" }, usual, {}).gateway).toBe("https://other.example.com");
  const email = "ada@example.com";
  expect(readWish([], { email }, usual, { VEYNODE_LOGIN_CODE: code }).code).toBeUndefined();
  expect(() => readWish([code.slice(0, 40)], {}, usual, {})).toThrow(Usage);
  expect(() => readWish([code], { email }, usual, {})).toThrow(Usage);
});

test("a script joins with a code unasked, but does not leave another account for it without --yes", async () => {
  const free = fake({ "account/peek": { email: "ada@example.com" } });
  expect(await free.login({ code })).toContain("in ada@example.com's account");
  expect(free.asked).toEqual(["account/read", "account/peek", "account/join"]);

  const taken = { email: "bob@example.com", gateway: GATEWAY } as MyAccount;
  const other = () => fake({ "account/read": taken, "account/peek": { email: "ada@example.com" } });
  const stays = other();
  expect(await stays.login({ code })).toContain("Nothing was changed");
  expect(stays.asked).toEqual(["account/read", "account/peek"]);
  const moves = other();
  await moves.login({ code, yes: true });
  expect(moves.asked.slice(2)).toEqual(["account/sign_out", "account/join"]);
});

test("nobody's no is taken for a yes", async () => {
  const one = fake({ "account/peek": { email: "ada@example.com" } }, [""]);
  expect(await one.login({ code })).toContain("Nothing was changed");
  expect(one.asked).not.toContain("account/join");
});

test("the account's key starts over only when the person says so, whatever --yes says", async () => {
  const lost: SignedInAs = { state: "key-lost" };
  const over: SignedInAs = { state: "in", recoveryCode: "NEW-CODE" };
  const answers = { "account/sign_in": lost, "account/start_over": over };
  const no = fake(answers, ["ada@example.com", "password", "", ""]);
  expect(await no.login({ yes: true })).toBe("Nothing was changed");
  expect(no.asked).not.toContain("account/start_over");
  const yes = fake(answers, ["ada@example.com", "password", "", "y"]);
  expect(await yes.login({ yes: true })).toContain("NEW-CODE");
});

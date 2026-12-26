import type { MyAccount } from "@veynode/protocol";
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
  const onPage = async (gateway: string) => {
    asked.push(`page ${gateway}`);
    return code;
  };
  const wish = readWish([], {}, GATEWAY, {});
  return {
    asked,
    login: (more: Partial<typeof wish>) =>
      login({ ...wish, ...more }, person, async () => ask, onPage).catch((error: Error) => error.message),
  };
}

test("a code is found in the whole line that a page shows, and the gateway in it counts", () => {
  const line = `curl -fsSL ${GATEWAY}/install.sh | sh -s -- ${code} --server ${GATEWAY}`;
  const usual = "https://own.example.com";
  expect(readWish(["vn", "login", code], {}, usual, {})).toMatchObject({ code, gateway: "https://app.veynode.com" });
  // A page of the address before says that one. The computer may be in the account by the other already.
  expect(readWish([`${code} --server https://veynode.com/next`], {}, usual, {}).gateway).toBe(
    "https://app.veynode.com",
  );
  expect(readWish([code], {}, usual, { VEYNODE_ACCOUNT_URL: usual }).gateway).toBe(usual);
  expect(readWish([], {}, usual, {}).gateway).toBe(usual);
  expect(readWish([line], {}, usual, {})).toMatchObject({ code, gateway: GATEWAY });
  expect(readWish([], { yes: true }, usual, { VEYNODE_LOGIN_CODE: `${code} --server ${GATEWAY}` })).toMatchObject({
    ...{ code, gateway: GATEWAY, yes: true },
  });
  expect(readWish([code], { server: "other.example.com" }, usual, {}).gateway).toBe("https://other.example.com");
  // The node that runs may be older than this program, and know only the long ones.
  const short = `vn_${"A".repeat(26)}`;
  expect(readWish([`sh -s -- ${short} --server ${GATEWAY}`], {}, usual, {})).toMatchObject({
    ...{ code: expect.stringMatching(/^vn_[A-Z2-7]{32}\.[A-Z2-7]{32}$/) as string, gateway: GATEWAY },
  });
  expect(() => readWish([short.slice(0, -1)], {}, usual, {})).toThrow(Usage);
  expect(() => readWish([code.slice(0, 40)], {}, usual, {})).toThrow(Usage);
});

test("a line with a name and an icon gives them to the computer, and --name counts more", async () => {
  const env = { VEYNODE_LOGIN_CODE: `${code} --server ${GATEWAY} --icon server:blue --name Studio Mac` };
  const look = { name: "Studio Mac", icon: { kind: "server", color: "blue" } };
  const wish = readWish([], {}, "https://own.example.com", env);
  expect(wish).toMatchObject({ code, gateway: GATEWAY, ...look });
  expect(readWish([], { name: "Mini" }, GATEWAY, env).name).toBe("Mini");
  const free = fake({ "account/peek": { email: "ada@example.com" } });
  await free.login(wish);
  expect(free.asked).toEqual(["account/read", "account/peek", "config/set", "account/join"]);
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

test("a person with a code is asked only before the computer leaves another account, and no is not taken for yes", async () => {
  const peek = { "account/peek": { email: "ada@example.com" } };
  const free = fake(peek, []);
  expect(await free.login({ code })).toContain("in ada@example.com's account");
  const taken = { ...peek, "account/read": { email: "bob@example.com", gateway: GATEWAY } };
  const stays = fake(taken, [""]);
  expect(await stays.login({ code })).toContain("Nothing was changed");
  expect(stays.asked).not.toContain("account/sign_out");
  const moves = fake(taken, ["y"]);
  await moves.login({ code });
  expect(moves.asked.slice(2)).toEqual(["account/sign_out", "account/join"]);
});

test("without a code a page hands one over, but not to a computer that is in an account already", async () => {
  const free = fake({ "account/peek": { email: "ada@example.com" } }, ["y"]);
  expect(await free.login({ name: "Mini" })).toContain("in ada@example.com's account");
  expect(free.asked).toEqual(["account/read", `page ${GATEWAY}`, "account/peek", "config/set", "account/join"]);
  // Anybody who saw the address of the page can hand over a code of an account of their own.
  const theirs = fake({ "account/peek": { email: "eve@example.com" } }, [""]);
  expect(await theirs.login({ name: "Mini" })).toContain("Nothing was changed");
  expect(theirs.asked).toEqual(["account/read", `page ${GATEWAY}`, "account/peek"]);
  const taken = fake({ "account/read": { email: "bob@example.com", gateway: GATEWAY } }, []);
  expect(await taken.login({})).toContain("bob@example.com's account already");
  expect(taken.asked).toEqual(["account/read"]);
  expect(await fake({}).login({})).toContain("Use a login code");
});

test("a computer that is to be only controlled takes no code that gives it more, and changes only when that is asked", async () => {
  const controlled = `vn_host_${"a".repeat(32)}`;
  expect(readWish([`${controlled} --server ${GATEWAY}`], {}, "https://own.example.com", {})).toMatchObject({
    ...{ code: controlled, gateway: GATEWAY, controlled: true },
  });
  expect(() => readWish([code], { "host-only": true }, GATEWAY, {})).toThrow(Usage);

  // The page of an older gateway hands over a code that gives all.
  const old = fake({ "account/peek": { email: "ada@example.com" } }, ["y"]);
  expect(await old.login({ controlled: true })).toContain("Nothing was changed");
  expect(old.asked).not.toContain("account/join");

  const peek = { email: "ada@example.com", controlled: true };
  const full = { email: "ada@example.com", gateway: GATEWAY };
  const becomes = fake({ "account/read": full, "account/peek": peek }, ["y"]);
  expect(await becomes.login({ code: controlled, controlled: true })).toContain("only to be controlled");
  expect(becomes.asked.slice(2)).toEqual(["account/sign_out", "account/join"]);
  const stays = fake({ "account/read": { ...full, controlled: true } }, []);
  expect(await stays.login({})).toContain("already");
});

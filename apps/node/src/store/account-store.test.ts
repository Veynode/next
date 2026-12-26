import type { SignedIn } from "@veynode/link";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { AccountStore } from "./account-store";

let home: string;
beforeEach(() => void (home = mkdtempSync(join(tmpdir(), "veynode-account-"))));
afterEach(() => rmSync(home, { recursive: true, force: true }));

const signedIn = (...ids: string[]) =>
  ({ token: "t", directory: { devices: ids.map((id) => ({ certificate: { claims: { id } } })) } }) as SignedIn;

test("only the person can read the root key, and where a computer was goes with that computer", () => {
  const store = new AccountStore(home);
  store.set(signedIn("mac", "mini"));
  store.setAddresses("mac", ["mac.local:1"]);
  store.setAddresses("mini", ["mini.local:1"]);
  store.setAddresses("stranger", ["10.0.0.1:1"]);
  expect(statSync(join(home, "account.json")).mode & 0o777).toBe(0o600);
  store.set(signedIn("mac"));
  const again = new AccountStore(home);
  expect(again.now()).toEqual(signedIn("mac"));
  expect(["mac", "mini", "stranger"].map((id) => again.addresses(id))).toEqual([["mac.local:1"], [], []]);
  expect(["mac", "mini"].map((id) => again.has(id))).toEqual([true, false]);
  again.set(undefined);
  expect(new AccountStore(home).now()).toBeUndefined();
});

test("a computer that signed in at the address before asks at the one there is now", () => {
  const at = (gateway: string) => ({ ...signedIn("mac"), gateway });
  writeFileSync(join(home, "account.json"), JSON.stringify({ signedIn: at("https://veynode.com/next") }));
  expect(new AccountStore(home).now()?.gateway).toBe("https://app.veynode.com");
  const store = new AccountStore(home);
  store.set(at("https://own.example.com"));
  expect(store.now()?.gateway).toBe("https://own.example.com");
});

test("what an older version was signed in to counts as signed out", () => {
  writeFileSync(join(home, "account.json"), JSON.stringify({ service: "https://veynode.com", token: "t" }));
  expect(new AccountStore(home).now()).toBeUndefined();
});

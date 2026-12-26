import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import type { Interrupted } from "@veynode/protocol";

import { type Updater, Updates } from "./updates";

const MINUTE = 60_000;

let did: string[];
let working: Interrupted;
let isAutomatic: boolean;
let inTerminals: Interrupted;
let updater: Updater;
let updates: Updates;
const begin = () => {
  updates = new Updates({
    updater,
    isAutomatic: () => isAutomatic,
    interrupted: () => working,
    isInUse: () => false,
    endsToo: async () => inTerminals,
    tell: () => {},
  });
};
/** Time goes by, and what waits for no time is done in between. */
const pass = async (ms: number) => {
  for (let left = ms; left > 0; left -= 15_000) {
    jest.advanceTimersByTime(15_000);
    for (let i = 0; i < 10; i++) await Promise.resolve();
  }
};

beforeEach(() => {
  jest.useFakeTimers();
  did = [];
  working = [];
  inTerminals = [];
  isAutomatic = true;
  updater = {
    version: "1.0.0",
    newest: async () => "1.1.0",
    get: async (version) => void did.push(`get ${version}`),
    change: async (version) => void did.push(`change ${version}`),
  };
  begin();
});
afterEach(() => {
  updates.stop();
  jest.useRealTimers();
});

test("it gets a new version beforehand, and changes once nobody has used this one for ten minutes", async () => {
  await pass(8 * MINUTE);
  expect(did).toEqual(["get 1.1.0"]);
  updates.used();
  await pass(8 * MINUTE);
  working = [{ sessionId: "s", title: "Fix it" }];
  await pass(30 * MINUTE);
  working = [];
  await pass(9 * MINUTE);
  expect(did).toEqual(["get 1.1.0"]);
  await pass(2 * MINUTE);
  expect(did).toEqual(["get 1.1.0", "change 1.1.0"]);
});

test("a computer that was just woken is in use", async () => {
  updates.used();
  await pass(2 * MINUTE);
  jest.setSystemTime(Date.now() + 8 * 60 * MINUTE);
  await pass(5 * MINUTE);
  expect(did).toEqual(["get 1.1.0"]);
  await pass(6 * MINUTE);
  expect(did).toContain("change 1.1.0");
});

test("where it is not to do so by itself, it only says that there is one", async () => {
  isAutomatic = false;
  await pass(60 * MINUTE);
  expect(did).toEqual([]);
  expect(updates.now.next).toBe("1.1.0");
  expect(await updates.change(false)).toEqual([]);
  await pass(1);
  expect(did).toEqual(["get 1.1.0", "change 1.1.0"]);
});

test("it asks before it breaks into a chat, also into one that began while it was on its way", async () => {
  isAutomatic = false;
  await pass(2 * MINUTE);
  const chat = { sessionId: "s", title: "Fix it" };
  working = [chat];
  expect(await updates.change(false)).toEqual([chat]);
  expect(did).toEqual([]);
  working = [];
  void updates.change(false);
  working = [chat];
  await pass(1);
  expect(did).toEqual(["get 1.1.0"]);
  expect(updates.now.stage).toBe("ready");
  expect(await updates.change(true)).toEqual([]);
  expect(did).toEqual(["get 1.1.0", "change 1.1.0"]);
});

test("one that has not looked yet does so when it is told to update, and two who tell it start one update", async () => {
  let looked = 0;
  updater.newest = async () => {
    looked++;
    return "1.1.0";
  };
  expect(await Promise.all([updates.change(false), updates.change(false)])).toEqual([[], []]);
  await pass(1);
  expect(looked).toBe(1);
  expect(did).toEqual(["get 1.1.0", "change 1.1.0"]);
});

test("told to update, it says why it cannot", async () => {
  updater.newest = async () => undefined;
  await expect(updates.change(true)).rejects.toThrow("There is no newer version");
  updater.newest = async () => {
    throw new Error("the answer was 503");
  };
  await expect(updates.change(true)).rejects.toThrow("Nobody could be asked for a newer version: the answer was 503");
  expect(did).toEqual([]);
});

test("a version that did not start is not tried again by itself, but the one after it is", async () => {
  updates.stop();
  updater.refused = { version: "1.1.0", why: "It crashed" };
  begin();
  await pass(60 * MINUTE);
  expect(did).toEqual([]);
  expect(updates.now.failed).toEqual({ why: "It crashed", isBack: true });
  updater.newest = async () => "1.1.1";
  await pass(5 * 60 * MINUTE);
  expect(did).toEqual(["get 1.1.1", "change 1.1.1"]);
});

test("what could not be got is tried again an hour later", async () => {
  updater.get = async (version) => {
    did.push(`get ${version}`);
    throw new Error("The line is down");
  };
  await pass(50 * MINUTE);
  expect(did).toEqual(["get 1.1.0"]);
  expect(updates.now).toMatchObject({ stage: "found", failed: { why: "The line is down", isBack: false } });
  await pass(20 * MINUTE);
  expect(did).toEqual(["get 1.1.0", "get 1.1.0"]);
});

test("one that ends the terminals too waits until nothing runs in them, and asks first when it is told to", async () => {
  const terminal = { sessionId: "s", title: "Terminal in Fix it" };
  inTerminals = [terminal];
  await pass(30 * MINUTE);
  expect(did).toEqual(["get 1.1.0"]);
  expect(await updates.change(false)).toEqual([terminal]);
  inTerminals = [];
  await pass(9 * MINUTE);
  expect(did).toEqual(["get 1.1.0"]);
  await pass(2 * MINUTE);
  expect(did).toEqual(["get 1.1.0", "change 1.1.0"]);
});

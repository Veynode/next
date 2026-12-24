import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { McpConfigStore } from "../mcp/config";
import { keyIn, readJson } from "./json-file";

let home: string;
beforeEach(() => void (home = mkdtempSync(join(tmpdir(), "veynode-json-"))));
afterEach(() => rmSync(home, { recursive: true, force: true }));

test("a file with a mistake in it is still there after the next change", () => {
  const warn = spyOn(console, "warn").mockImplementation(() => {});
  writeFileSync(join(home, "computers.json"), "{}");
  // Of another account, as after `sudo`.
  chmodSync(join(home, "computers.json"), 0);
  expect(readJson(join(home, "computers.json"))).toBeUndefined();
  const mistaken = '{ "one": { "url": "http://one", "headers": { "key": "secret" } }, }';
  writeFileSync(join(home, "mcp-servers.json"), mistaken);
  new McpConfigStore(home).set("two", { url: "http://two", headers: {} });
  expect(Object.keys(new McpConfigStore(home).all())).toEqual(["two"]);
  const aside = readdirSync(home).find((name) => name.startsWith("mcp-servers.json.broken-"))!;
  expect(readFileSync(join(home, aside), "utf8")).toBe(mistaken);
  warn.mockRestore();
});

test("a key stays the same, but one that a crash has left empty is made anew", () => {
  const file = join(home, "key");
  writeFileSync(file, "");
  const key = keyIn(file, "hex");
  expect(key).toMatch(/^[\da-f]{64}$/);
  expect(keyIn(file, "hex")).toBe(key);
});

test("a server that is not written as one is left out, and the others are there with all they had", () => {
  const warn = spyOn(console, "warn").mockImplementation(() => {});
  const file = join(home, "mcp-servers.json");
  const good = { url: "http://one", headers: {}, switchedOff: true, signIn: { tokens: { access_token: "secret" } } };
  const kept = JSON.stringify({
    ...{ one: good, noHeaders: { url: "http://two" }, noEnv: { command: "node a.js", env: null } },
    ...{ empty: null, mcpServers: { three: { command: "node", args: ["b.js"] } } },
  });
  writeFileSync(file, kept);
  const configs = {
    one: good,
    noHeaders: { url: "http://two", headers: {} },
    noEnv: { command: "node a.js", env: {} },
  };
  expect(new McpConfigStore(home).all()).toEqual(configs as never);
  // It is said and kept once.
  expect(new McpConfigStore(home).all()).toEqual(configs as never);
  const aside = readdirSync(home).filter((name) => name.startsWith("mcp-servers.json.broken-"));
  expect(aside.map((name) => readFileSync(join(home, name), "utf8"))).toEqual([kept]);
  warn.mockRestore();
});

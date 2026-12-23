import { afterEach, expect, spyOn, test } from "bun:test";
import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { McpConfigStore } from "../mcp/config";
import { readJson } from "./json-file";

const home = mkdtempSync(join(tmpdir(), "veynode-json-"));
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

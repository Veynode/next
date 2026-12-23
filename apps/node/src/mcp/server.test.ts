import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { McpServer } from "./server";

/** It leaves one request without an answer, and writes down which process got it. */
const SILENT = `
const [, , unanswered, asked] = process.argv;
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method } = JSON.parse(line);
  if (method === unanswered) return require("node:fs").writeFileSync(asked, String(process.pid));
  console.log(JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } }));
});
`;

/** It has one tool, which takes its time. */
const SLOW = `
const say = (id, result) => console.log(JSON.stringify({ jsonrpc: "2.0", id, result }));
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params } = JSON.parse(line);
  if (method === "initialize")
    return say(id, { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "slow", version: "1" } });
  if (method === "tools/call") return setTimeout(() => say(id, { content: [{ type: "text", text: String(process.pid) }] }), 100);
  if (id !== undefined) console.log(JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } }));
});
`;

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "veynode-server-"));
  writeFileSync(join(home, "silent.cjs"), SILENT);
  writeFileSync(join(home, "slow.cjs"), SLOW);
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

// The first goes to a process of its own, which only finds out what the server speaks.
test.each(["server/discover", "initialize"])("a server that never answers %s can be ended at once", async (method) => {
  const asked = join(home, "asked");
  const command = [process.execPath, join(home, "silent.cjs"), method, asked].map((word) => `"${word}"`).join(" ");
  const server = new McpServer("silent", { command, env: {} }, () => undefined);
  const connecting = server.client().then(
    () => "connected",
    () => "ended",
  );
  const pid = () => (existsSync(asked) ? Number(readFileSync(asked, "utf8")) : 0);
  while (!pid()) await Bun.sleep(5);

  await server.close();
  expect(await connecting).toBe("ended");
  expect(server.info.status).toBe("off");
  expect(() => process.kill(pid(), 0)).toThrow();
});

test("a server that may rest ends when nothing is asked of it, not in the middle of a call, and starts again", async () => {
  const command = `"${process.execPath}" "${join(home, "slow.cjs")}"`;
  const server = new McpServer("slow", { command, env: {} }, () => undefined, { idleMs: 20 });
  const pid = async () => {
    const [said] = (await server.call("tool", {})).content;
    return said?.type === "text" ? Number(said.text) : 0;
  };
  // Shorter than the call takes, which is done all the same.
  const first = await pid();
  while (server.info.status !== "off") await Bun.sleep(5);
  const second = await pid();
  expect(second).not.toBe(first);
  // An agent has used it, and it may keep something for that one.
  const agent = {};
  server.hold(agent);
  // The first one's rest: as long as this one would have had.
  const other = new McpServer("other", { command, env: {} }, () => undefined, { idleMs: 20 });
  await other.call("tool", {});
  while (other.info.status !== "off") await Bun.sleep(5);
  expect(await pid()).toBe(second);
  server.letGo(agent);
  while (server.info.status !== "off") await Bun.sleep(5);
  await server.close();
});

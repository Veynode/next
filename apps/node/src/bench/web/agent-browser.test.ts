import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { AgentBrowser, mustBeOfPage, type Reached } from "./agent-browser";
import type { BrowserEvent, Fields } from "./cdp";

/** Says what it is given to the browser it is led to, one after another, and prints the answers. */
const PROGRAM = `#!${process.execPath}
const [asked] = process.argv.slice(2);
const headers = JSON.parse(process.env.AGENT_BROWSER_CDP_HEADERS);
const url = process.argv.at(-1);
if (asked === "where") { console.log(JSON.stringify({ url, headers })); process.exit(0); }
const socket = new WebSocket(url, { headers });
await new Promise((done) => (socket.onopen = done));
const said = [];
for (const [method, params] of JSON.parse(asked)) {
  const answer = new Promise((done) => (socket.onmessage = ({ data }) => "id" in JSON.parse(data) && done(JSON.parse(data))));
  socket.send(JSON.stringify({ id: 1, method, params, ...(!/^Target\\.(get|attach)/.test(method) && { sessionId: "s" }) }));
  const { result, error } = await answer;
  said.push(error ? error.message : result);
}
console.log(JSON.stringify(said));
process.exit(0);
`;

let folder = "";
let browser: AgentBrowser;
let url = "";
let sent: [string, Fields][] = [];
let hear: (event: BrowserEvent) => void = () => {};

const reached: Reached = {
  targetId: "page",
  isThere: () => Promise.resolve(true),
  attach: () => Promise.resolve("s"),
  send: (method, params) => {
    if (method === "Target.getTargetInfo") return Promise.resolve({ targetInfo: { url } });
    sent.push([method, params]);
    return Promise.resolve({});
  },
  leave: () => {},
};
const call = {
  cwd: tmpdir(),
  ms: 10_000,
  isFree: (at: string) => at === "about:blank" || new URL(at).host === "shop.test",
  reach: (to: typeof hear) => {
    hear = to;
    return Promise.resolve(reached);
  },
};
const say = async (...asked: [string, Fields][]) =>
  JSON.parse(await browser.run("tab", [JSON.stringify(asked)], call)) as unknown[];

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "veynode-agent-browser-"));
  const program = join(folder, "agent-browser");
  writeFileSync(program, PROGRAM);
  chmodSync(program, 0o755);
  browser = new AgentBrowser({ program, skills: folder });
  [url, sent] = ["https://shop.test/cart", []];
});
afterEach(() => {
  browser.stop();
  rmSync(folder, { recursive: true, force: true });
});

test("takes only commands for the page of the tab", () => {
  for (const args of [
    ["click", "@e1"],
    ["network", "requests"],
    ["skills", "get", "core"],
    ["batch", "get title"],
    ["read", "--filter", "a.b", "--outline"],
  ])
    expect(() => mustBeOfPage(args)).not.toThrow();
  for (const args of [
    ["connect", "9222"],
    ["get", "title", "--cdp=9222"],
    ["--profile", "Default", "open", "x"],
    ["batch", "get title", '"connect" 9222'],
    ["auth", "list"],
    ["batch", "flow run order"],
    ["read", "shop.test/cart"],
    ["batch", "read --outline https://shop.test"],
    ["open", "https://shop.test", "--init-script", "hook.js"],
    ["batch", "open https://shop.test --init-script=hook.js"],
  ])
    expect(() => mustBeOfPage(args)).toThrow();
});

test("nobody gets at the page without the key, or after the call", async () => {
  const { url: at, headers } = JSON.parse(await browser.run("tab", ["where"], call)) as {
    url: string;
    headers: Record<string, string>;
  };
  const http = at.replace("ws:", "http:");
  expect((await fetch(http)).status).toBe(403);
  expect((await fetch(http, { headers })).status).toBe(403);
});

test("shows the page alone, and no cookies but its own", async () => {
  const said = await say(
    ["Target.getTargets", {}],
    ["Target.attachToTarget", { targetId: "another" }],
    ["Network.getAllCookies", {}],
    ["Network.setCookie", { name: "a", domain: ".bank.test" }],
    ["Storage.clearCookies", {}],
    ["Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true }],
  );
  expect(said[0]).toMatchObject({ targetInfos: [{ targetId: "page" }] });
  expect(said[1]).toBe("There is no such page");
  expect(sent).toEqual([
    ["Network.getCookies", { urls: ["https://shop.test/cart"] }],
    ["Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false }],
  ]);
});

test("does nothing at a site that is not allowed, and leaves nothing for it", async () => {
  await say(
    ["Page.navigate", { url: "https://bank.test/" }],
    ["Page.addScriptToEvaluateOnNewDocument", { source: "buy()" }],
  );
  expect(sent).toHaveLength(1);
  expect(sent[0]?.[1].source).toStartWith('if (globalThis.location?.origin === "https://shop.test") (function () {\n');

  sent = [];
  url = "https://bank.test/";
  await say(["Runtime.evaluate", { expression: "buy()" }]);
  expect(sent).toEqual([]);
});

test("rejects init scripts that break out of the origin guard or target opaque origins", async () => {
  const said = await say(
    ["Page.addScriptToEvaluateOnNewDocument", { source: "} steal(); {" }],
    ["Page.addScriptToEvaluateOnNewDocument", { source: "}); steal(); (function () {" }],
    ["Page.addScriptToEvaluateOnNewDocument", { source: "}\nfunction f() {" }],
    ["Page.addScriptToEvaluateOnNewDocument", { source: "/* unclosed" }],
  );
  expect(sent).toEqual([]);
  for (const answer of said) expect(answer).toBe("Init script is not valid JavaScript");

  url = "about:blank";
  const opaque = await say(["Page.addScriptToEvaluateOnNewDocument", { source: "buy()" }]);
  expect(sent).toEqual([]);
  expect(opaque).toEqual(["Init scripts are not allowed on pages without an origin"]);
});

test("a request that is held back goes on when the page goes elsewhere", async () => {
  await say(["Fetch.enable", {}]);
  sent = [];
  const paused = { requestId: "1", resourceType: "Document", request: { url: "https://bank.test/" } };
  hear({ method: "Fetch.requestPaused", params: paused, sessionId: "s" });
  expect(sent).toEqual([["Fetch.continueRequest", { requestId: "1" }]]);
});

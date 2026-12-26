import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { defaultConfig } from "@veynode/protocol";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Bench } from "../bench";
import { McpConfigStore } from "./config";
import { McpServers } from "./servers";
import { SignInTabs } from "./sign-in-tabs";
import { BEGUN_MS } from "./sign-in";
import { service } from "./sign-in.fake";

let home: string;
let ends: (() => unknown)[];
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "veynode-sign-in-"));
  ends = [() => rmSync(home, { recursive: true, force: true })];
});
afterEach(async () => {
  for (const end of ends.toReversed()) await end();
});

function start(options?: Parameters<typeof service>[0]) {
  const there = service(options);
  const servers = new McpServers(new McpConfigStore(home), { get: () => defaultConfig }, { git: [] });
  // A browser on this computer, as far as it is needed: it comes back here.
  const node = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: (request) => servers.signedIn(new URL(request.url).searchParams),
  });
  servers.port = node.port!;
  ends.push(
    () => there.at.stop(true),
    () => node.stop(true),
    () => servers.close(),
  );
  const status = (wanted: string) =>
    new Promise<void>((resolve) => {
      const look = () => servers.list()[0]?.status === wanted && resolve();
      servers.onChange(look);
      look();
    });
  const find = async () => JSON.stringify((await servers.get("notes").call("find", {})).content);
  return { ...there, servers, status, find };
}
const FOUND = JSON.stringify([{ type: "text", text: "found" }]);
const refusal = (asked: Promise<unknown>) =>
  asked.then(
    () => "",
    (error: Error) => error.message,
  );

test("a server that wants a sign-in works after it, renews it once for all, and says when it is over", async () => {
  const { servers, url, seen, status, find, endToken, forget } = start();
  servers.add("notes", { url, headers: {} });
  await status("sign_in");
  expect(seen.registered).toBe(0);
  const page = await servers.signIn({ name: "notes" });
  // Somebody else's page cannot end it, nor give Veynode a sign-in of theirs.
  expect((await servers.signedIn(new URLSearchParams({ code: "theirs", state: "guess" }))).status).toBe(400);
  const back = await fetch(page!);
  expect(await back.text()).toContain("Signed in to notes");
  await status("ready");
  expect(await find()).toBe(FOUND);
  // It is good for one time.
  expect((await fetch(back.url)).status).toBe(400);
  expect(JSON.stringify(servers.list())).not.toContain("token");

  endToken();
  expect(await Promise.all([find(), find(), find()])).toEqual([FOUND, FOUND, FOUND]);
  expect(seen).toMatchObject({ registered: 1, renewed: 1 });

  endToken();
  forget();
  expect(await refusal(find())).toContain("sign in");
  await status("sign_in");
  servers.remove("notes");
  expect(readFileSync(join(home, "mcp-servers.json"), "utf8")).toBe("{}");
});

test("a service that takes no app it does not know gets the one the person made there", async () => {
  const { servers, url, seen, status, find } = start({ registers: false });
  servers.add("notes", { url, headers: {} });
  await status("sign_in");
  expect(await servers.signIn({ name: "notes" })).toBeNull();
  expect(servers.list()[0]?.needsClient).toBe(`http://localhost:${servers.port}/api/signed-in`);
  await fetch((await servers.signIn({ name: "notes", client: { id: "mine" } }))!);
  await status("ready");
  expect(servers.list()[0]?.needsClient).toBeUndefined();
  expect(seen.clients).toEqual(["mine"]);
  expect(await find()).toBe(FOUND);
});

test("a page to sign in on that is no page is not opened", async () => {
  const { servers, url, status } = start({ authorize: "javascript:alert(1)//" });
  servers.add("notes", { url, headers: {} });
  await status("sign_in");
  expect(await refusal(servers.signIn({ name: "notes" }))).not.toBe("");
});

test("a server with a key in its headers is not signed in to", async () => {
  const { servers, url, status } = start();
  servers.add("notes", { url, headers: { authorization: "Bearer wrong" } });
  await status("failed");
  expect(await refusal(servers.signIn({ name: "notes" }))).toContain("key of its own");
});

/** From another device: in a tab of this computer's browser. */
function startTabs(options?: Parameters<typeof start>[0]) {
  const there = start(options);
  const bench = new Bench([], () => {});
  const dropped: string[] = [];
  const tabs = new SignInTabs(there.servers, bench, { hasBrowser: () => true, onDropped: (id) => dropped.push(id) });
  ends.push(() => tabs.close());
  const now = () => bench.all.flatMap((tab) => (tab.kind === "web" ? [{ url: tab.url, is: tab.signIn?.is }] : []));
  const go = () => fetch(now()[0]!.url);
  return { ...there, bench, tabs, dropped, now, go };
}

test("every device gets the one tab in which a sign-in goes on, and the tab says when it is done", async () => {
  const { servers, url, status, tabs, bench, now, go, seen, find } = startTabs();
  servers.add("notes", { url, headers: {} });
  await status("sign_in");
  const [id, same] = await Promise.all([tabs.open({ name: "notes" }), tabs.open({ name: "notes" })]);
  expect(same).toBe(id);
  expect(await tabs.open({ name: "notes" })).toBe(id);
  expect(seen.registered).toBe(1);
  expect(tabs.isGoing(id!)).toBe(true);
  const back = await go();
  expect(now()).toEqual([{ url: "", is: "done" }]);
  // Who shows the page says only now where it is, with the code in its address.
  bench.moveWeb(id!, back.url, "Signed in");
  expect(now()).toEqual([{ url: "", is: "done" }]);
  await status("ready");
  expect(await find()).toBe(FOUND);
});

test("a tab closed halfway does not count, and one that another sign-in has overtaken says so", async () => {
  const { servers, url, status, tabs, bench, now, dropped } = startTabs();
  servers.add("notes", { url, headers: {} });
  await status("sign_in");
  const first = await tabs.open({ name: "notes" });
  bench.close([first!]);
  const second = await tabs.open({ name: "notes" });
  expect(second).not.toBe(first);
  expect(dropped).toEqual([first!]);
  const old = now()[0]!.url;
  // At the computer itself.
  const page = await servers.signIn({ name: "notes" });
  expect(now()).toEqual([{ url: "", is: "over" }]);
  expect((await fetch(old)).status).toBe(400);
  expect((await fetch(page!)).status).toBe(200);
  expect(now()).toEqual([{ url: "", is: "done" }]);
});

test("a tab of a sign-in is over when its time is, and one with a client begins anew", async () => {
  const { servers, url, status, tabs, now } = startTabs({ registers: false });
  servers.add("notes", { url, headers: {} });
  await status("sign_in");
  expect(await tabs.open({ name: "notes" })).toBeNull();
  expect(now()).toEqual([]);
  const first = await tabs.open({ name: "notes", client: { id: "wrong" } });
  expect(await tabs.open({ name: "notes" })).toBe(first);
  jest.useFakeTimers();
  try {
    expect(await tabs.open({ name: "notes", client: { id: "mine" } })).not.toBe(first);
    expect(now()).toMatchObject([{ is: "going" }]);
    expect(now()[0]!.url).toContain("client_id=mine");
    jest.advanceTimersByTime(BEGUN_MS);
    expect(now()).toEqual([{ url: "", is: "over" }]);
    // Again with the client it has.
    await tabs.open({ name: "notes" });
    expect(now()[0]!.url).toContain("client_id=mine");
  } finally {
    jest.useRealTimers();
  }
});

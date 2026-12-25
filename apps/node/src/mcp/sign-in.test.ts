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

/** An MCP server that wants a sign-in, and the service that gives it, as most are: one that knows no newer revision. */
function service({ registers = true, authorize = "/authorize" } = {}) {
  const seen = { registered: 0, renewed: 0, clients: [] as (string | null)[] };
  /** The one access token that is good, and the one refresh token. */
  let good = "";
  let refresh = "";
  let challenge = "";
  const give = () => {
    good = crypto.randomUUID();
    refresh = crypto.randomUUID();
    return Response.json({ access_token: good, refresh_token: refresh, token_type: "Bearer", expires_in: 3600 });
  };
  const at = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      const { origin, pathname, searchParams } = new URL(request.url);
      if (pathname === "/.well-known/oauth-protected-resource/mcp")
        return Response.json({ resource: `${origin}/mcp`, authorization_servers: [origin] });
      if (pathname === "/.well-known/oauth-authorization-server")
        return Response.json({
          issuer: origin,
          authorization_endpoint: new URL(authorize, origin).href,
          token_endpoint: `${origin}/token`,
          response_types_supported: ["code"],
          code_challenge_methods_supported: ["S256"],
          token_endpoint_auth_methods_supported: ["none", "client_secret_post"],
          ...(registers && { registration_endpoint: `${origin}/register` }),
        });
      if (pathname === "/register") {
        seen.registered++;
        return Response.json({ ...((await request.json()) as object), client_id: `client-${seen.registered}` });
      }
      if (pathname === "/authorize") {
        seen.clients.push(searchParams.get("client_id"));
        challenge = searchParams.get("code_challenge") ?? "";
        const back = new URL(searchParams.get("redirect_uri")!);
        back.searchParams.set("code", "the-code");
        back.searchParams.set("state", searchParams.get("state")!);
        return Response.redirect(back.href);
      }
      if (pathname === "/token") {
        const form = new URLSearchParams(await request.text());
        if (form.get("grant_type") === "refresh_token") {
          if (form.get("refresh_token") !== refresh) return Response.json({ error: "invalid_grant" }, { status: 400 });
          seen.renewed++;
          return give();
        }
        const verifier = new Bun.CryptoHasher("sha256").update(form.get("code_verifier") ?? "").digest("base64url");
        if (form.get("code") !== "the-code" || verifier !== challenge)
          return Response.json({ error: "invalid_grant" }, { status: 400 });
        return give();
      }
      if (pathname !== "/mcp") return new Response(null, { status: 404 });
      if (!good || request.headers.get("authorization") !== `Bearer ${good}`)
        return new Response(null, { status: 401, headers: { "www-authenticate": `Bearer error="invalid_token"` } });
      if (request.method !== "POST") return new Response(null, { status: 405 });
      const { id, method, params } = (await request.json()) as { id?: number; method: string; params: object };
      if (id === undefined) return new Response(null, { status: 202 });
      const said: Record<string, object> = {
        initialize: { ...params, capabilities: { tools: {} }, serverInfo: { name: "notes", version: "1" } },
        "tools/list": { tools: [{ name: "find", inputSchema: { type: "object" } }] },
        "tools/call": { content: [{ type: "text", text: "found" }] },
      };
      const result = said[method];
      return Response.json({ jsonrpc: "2.0", id, ...(result ? { result } : { error: { code: -32601, message: "" } }) });
    },
  });
  return {
    at,
    seen,
    url: `http://127.0.0.1:${at.port}/mcp`,
    endToken: () => (good = "ended"),
    forget: () => (refresh = ""),
  };
}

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

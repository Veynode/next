import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { freePort } from "../bench/desktop";
import { Usage } from "./arguments";
import { keepGateway, ownGateway, usualGateway } from "./own-gateway";

const home = mkdtempSync(join(tmpdir(), "veynode-own-gateway-"));
afterAll(() => rmSync(home, { recursive: true }));
const other = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response() });
const taken = String(other.port);
afterAll(() => other.stop());

test("what start is told of a gateway is kept, and what it is not told stays", async () => {
  expect(await keepGateway(home, { gateway: true, "gateway-port": taken }, {}).catch(String)).toContain("is taken");
  expect(ownGateway(home)).toBeUndefined();

  const closed = { VEYNODE_ACCOUNT_OPEN_SIGNUP: "0", VEYNODE_ACCOUNT_HOST: "0.0.0.0" };
  const port = freePort();
  expect(await keepGateway(home, { gateway: true, "gateway-port": String(port) }, closed)).toBe(true);
  const kept = { port, host: "0.0.0.0", isOpen: false, trustsProxy: false, url: `http://127.0.0.1:${port}` };
  expect(ownGateway(home)).toEqual(kept);
  expect(await keepGateway(home, {}, {})).toBe(false);
  expect(await keepGateway(home, { gateway: true }, {})).toBe(false);
  const url = "https://gateway.example.com";
  expect(await keepGateway(home, { gateway: true, "gateway-url": `${url}/` }, {})).toBe(true);
  expect(ownGateway(home)).toEqual({ ...kept, url });
  expect(usualGateway(home, {})).toBe(url);
  expect(usualGateway(home, { VEYNODE_ACCOUNT_URL: "other.example.com" })).toBe("https://other.example.com");

  expect(await keepGateway(home, { "no-gateway": true }, {})).toBe(true);
  expect(ownGateway(home)).toBeUndefined();
});

test("an address or a port that cannot work is refused before anything is kept", async () => {
  for (const wrong of [
    { "gateway-port": "24871" },
    { gateway: true, "gateway-port": "70000" },
    { gateway: true, "gateway-url": "https://example.com/veynode" },
    { gateway: true, "no-gateway": true },
  ])
    expect(await keepGateway(home, wrong, {}).catch((error: unknown) => error)).toBeInstanceOf(Usage);
  expect(ownGateway(home)).toBeUndefined();
});

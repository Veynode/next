import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { gatewayApp, webApp } from "./web";

const folder = mkdtempSync(join(tmpdir(), "veynode-web-"));
afterAll(() => rmSync(folder, { recursive: true }));
await Bun.write(join(folder, "404.html"), "<html><head></head></html>");
await Bun.write(join(folder, "gateway-policy"), "default-src 'none'; frame-src 'self'\n");
await Bun.write(join(folder, "assets/index-1.js"), "script");

test("every address of the app has its document, and a missing file is not that", async () => {
  for (const path of ["/", "/s/a-chat", "/settings/agents"])
    expect(await (await webApp(folder, path)).text()).toBe("<html><head></head></html>");
  expect(await (await webApp(folder, "/assets/index-1.js")).text()).toBe("script");
  // Its Apps have hosts of their own, and an App leads its frame nowhere else.
  const page = await webApp(folder, "/");
  expect(page.headers.get("content-security-policy")).toBe("default-src 'none'; frame-src http://*.localhost:*");
  // The service worker would keep a document as that script for good.
  expect((await webApp(folder, "/assets/index-0.js")).status).toBe(404);
});

test("a page of a gateway knows that it is one, and loads only what the build allows it", async () => {
  const page = await gatewayApp(folder, "/reset");
  expect(await page.text()).toContain('<meta name="veynode-gateway">');
  expect(page.headers.get("content-security-policy")).toBe("default-src 'none'; frame-src 'self'");
  const script = await gatewayApp(folder, "/assets/index-1.js");
  expect([await script.text(), script.headers.get("content-security-policy")]).toEqual([
    "script",
    "default-src 'none'; frame-src 'self'",
  ]);
  expect((await gatewayApp(folder, "/assets/index-0.js")).status).toBe(404);
});

test("a gateway packs what gets smaller, for a browser that can unpack it", async () => {
  for (const [path, type] of [
    ["/", "text/html"],
    ["/assets/index-1.js", "text/javascript"],
  ] as const) {
    const plain = await gatewayApp(folder, path);
    expect(plain.headers.get("content-encoding")).toBeNull();
    // Twice: it is packed once.
    for (const packed of [await gatewayApp(folder, path, "gzip, br"), await gatewayApp(folder, path, "gzip")]) {
      expect(packed.headers.get("content-encoding")).toBe("gzip");
      expect(packed.headers.get("content-type")).toStartWith(type);
      expect(new TextDecoder().decode(Bun.gunzipSync(await packed.arrayBuffer()))).toBe(await plain.clone().text());
    }
  }
  await Bun.write(join(folder, "icon-192.png"), "picture");
  expect((await gatewayApp(folder, "/icon-192.png", "gzip")).headers.get("content-encoding")).toBeNull();
  expect((await gatewayApp(folder, "/assets/index-0.js", "gzip")).status).toBe(404);
});

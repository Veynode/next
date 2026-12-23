import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { webApp } from "./web";

const folder = mkdtempSync(join(tmpdir(), "veynode-web-"));
afterAll(() => rmSync(folder, { recursive: true }));
await Bun.write(join(folder, "404.html"), "document");
await Bun.write(join(folder, "assets/index-1.js"), "script");

test("every address of the app has its document, and a missing file is not that", async () => {
  for (const path of ["/", "/s/a-chat", "/settings/agents"])
    expect(await (await webApp(folder, path)).text()).toBe("document");
  expect(await (await webApp(folder, "/assets/index-1.js")).text()).toBe("script");
  // The service worker would keep a document as that script for good.
  expect((await webApp(folder, "/assets/index-0.js")).status).toBe(404);
});

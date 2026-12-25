import { expect, test } from "bun:test";

import { download } from "./download";

test("a download is asked for again when the server is out, and not when there is nothing", async () => {
  const answers = [503, 429, 200, 404, 200, 502, 500];
  const server = Bun.serve({ port: 0, fetch: () => new Response("it", { status: answers.shift()! }) });
  const url = String(server.url);
  expect(await (await download(url, [0, 0])).text()).toBe("it");
  await expect(download(url, [0, 0])).rejects.toThrow("404");
  answers.shift();
  await expect(download(url, [0])).rejects.toThrow("500");
  await server.stop(true);
});

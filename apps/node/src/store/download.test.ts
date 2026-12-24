import { expect, test } from "bun:test";

import { bytesAt } from "./download";

test("a mirror hears the name and the password of its address, which fetch leaves out", async () => {
  const wanted = `Basic ${btoa("me@example.com:a:secret")}`;
  const mirror = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: ({ headers }) =>
      headers.get("authorization") === wanted ? new Response("here") : new Response(null, { status: 401 }),
  });
  try {
    const url = new URL(`http://me%40example.com:a%3Asecret@127.0.0.1:${mirror.port}/`);
    expect(new TextDecoder().decode(await bytesAt(url))).toBe("here");
    url.password = "";
    await expect(bytesAt(url)).rejects.toThrow("the answer was 401");
  } finally {
    await mirror.stop(true);
  }
});

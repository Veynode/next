import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { bytesAt, fileFrom } from "./download";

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

test("what only trickles, or is not the right file, comes from the next place", async () => {
  const right = new Uint8Array(1000).fill(7);
  const asked: string[] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: ({ url }) => {
      const { pathname } = new URL(url);
      asked.push(pathname);
      if (pathname === "/wrong") return new Response(new Uint8Array(1000));
      if (pathname === "/right") return new Response(right);
      return new Response(new ReadableStream({ start: (stream) => stream.enqueue(right.slice(0, 10)) }));
    },
  });
  const folder = mkdtempSync(join(tmpdir(), "veynode-download-"));
  try {
    const file = join(folder, "file");
    const sha256 = new Bun.CryptoHasher("sha256").update(right).digest("hex");
    const urls = ["/trickle", "/wrong", "/right"].map((path) => new URL(path, server.url));
    await fileFrom(urls, file, { sha256, bytes: 1000 }, undefined, { ms: 50, bytes: 500 });
    expect(asked).toEqual(["/trickle", "/wrong", "/right"]);
    expect(await Bun.file(file).bytes()).toEqual(right);
    await expect(fileFrom([urls[1]!], file, { sha256, bytes: 1000 })).rejects.toThrow("not what was published");
  } finally {
    await server.stop(true);
    rmSync(folder, { recursive: true });
  }
});

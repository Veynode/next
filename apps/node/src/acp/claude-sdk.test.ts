import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { claudeSdk } from "./claude-sdk";

const packed = await new Bun.Archive({ "package/sdk.mjs": "export {};", "package/LICENSE.md": "Anthropic's" }).bytes();
const wanted = {
  version: "1.2.3",
  integrity: `sha512-${new Bun.CryptoHasher("sha512").update(packed).digest("base64")}`,
};

let folder: string;
let asked: string[];
let login: string | null;
let answer: () => Response;
let npm: ReturnType<typeof Bun.serve>;
const before = process.env.VEYNODE_REGISTRY;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "veynode-sdk-"));
  asked = [];
  answer = () => new Response(packed);
  npm = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch({ url, headers }) {
      asked.push(new URL(url).pathname);
      login = headers.get("authorization");
      return answer();
    },
  });
  process.env.VEYNODE_REGISTRY = `http://127.0.0.1:${npm.port}/`;
});
afterEach(async () => {
  if (before === undefined) delete process.env.VEYNODE_REGISTRY;
  else process.env.VEYNODE_REGISTRY = before;
  await npm.stop(true);
  rmSync(folder, { recursive: true });
});

test("the SDK is got once, for all who wait for it, and takes the place of an older one", async () => {
  mkdirSync(join(folder, "1.2.2"));
  const [file, same] = await Promise.all([claudeSdk(folder, wanted), claudeSdk(folder, wanted)]);
  expect(await claudeSdk(folder, wanted)).toBe(file);
  expect(same).toBe(file);
  expect(readFileSync(file, "utf8")).toBe("export {};");
  expect(asked).toEqual(["/@anthropic-ai/claude-agent-sdk/-/claude-agent-sdk-1.2.3.tgz"]);
  expect(readdirSync(folder)).toEqual(["1.2.3"]);
  expect(readdirSync(join(folder, "1.2.3")).toSorted()).toEqual(["LICENSE.md", "sdk.mjs"]);
});

test("something else than what was published is not kept, and the next one asks again", async () => {
  answer = () => new Response("something else");
  await expect(claudeSdk(folder, wanted)).rejects.toThrow("this is not what Anthropic published");
  answer = () => new Response(null, { status: 503 });
  await expect(claudeSdk(folder, wanted)).rejects.toThrow("the answer was 503");
  expect(existsSync(join(folder, "1.2.3"))).toBe(false);
  answer = () => new Response(packed);
  expect(existsSync(await claudeSdk(folder, wanted))).toBe(true);
});

test("a mirror gets the name and password of its address, and a chat does not show them", async () => {
  process.env.VEYNODE_REGISTRY = `http://me%40example.com:a%3Asecret@127.0.0.1:${npm.port}`;
  answer = () => new Response(null, { status: 503 });
  const said = await claudeSdk(folder, wanted).catch((error: Error) => error.message);
  expect(login).toBe(`Basic ${btoa("me@example.com:a:secret")}`);
  expect(said).toContain(`from http://127.0.0.1:${npm.port}/`);
  expect(said).not.toContain("secret");
});

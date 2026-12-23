import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Uploads } from "./uploads";

let folder: string;
let uploads: Uploads;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "veynode-uploads-"));
  uploads = new Uploads(() => Promise.resolve(folder));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const send = async (name: string, ...parts: string[]) => {
  const id = await uploads.start(name, parts.join("").length);
  for (const part of parts) await uploads.part(id, btoa(part));
  return (await uploads.end(id)).name;
};

test("a file comes in parts, stays in the folder, and replaces none", async () => {
  expect(await send("a.txt", "one ", "two")).toBe("a.txt");
  expect(await send("../../a.txt", "other")).toBe("a 2.txt");
  expect(await send("..", "")).toBe("file");
  expect(readdirSync(folder).toSorted()).toEqual(["a 2.txt", "a.txt", "file"]);
  expect(readFileSync(join(folder, "a.txt"), "utf8")).toBe("one two");
});

test("what has not come in full is not kept", async () => {
  const id = await uploads.start("a.txt", 5);
  await uploads.part(id, btoa("one"));
  await expect(uploads.end(id)).rejects.toThrow("in full");
  await expect(uploads.part(id, btoa("more"))).rejects.toThrow("larger");
  await uploads.leave();
  expect(readdirSync(folder)).toEqual([]);
});

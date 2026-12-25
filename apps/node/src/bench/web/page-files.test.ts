import type { WebDownload } from "@veynode/protocol";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";

import { PageFiles, plainName } from "./page-files";

let folder: string;
beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), "veynode-files-"))));
afterEach(() => rmSync(folder, { recursive: true, force: true }));
const written = (text: string) => Buffer.from(text).toString("base64");

test("a name leads to no other folder", () => {
  expect(["../../.ssh/config", "C:\\a\\b.txt", "..", "a\u0000b?.pdf", ""].map(plainName)).toEqual([
    "config",
    "b.txt",
    "file",
    "a_b_.pdf",
    "file",
  ]);
  expect(plainName(`${"x".repeat(300)}.pdf`)).toHaveLength(120);
  expect(plainName(`${"x".repeat(300)}.pdf`)).toEndWith(".pdf");
});

test("a file comes in parts, and is only for the page it was given to", async () => {
  const files = new PageFiles(join(folder, "files"));
  const [mine, other] = [{}, {}];
  await files.take(mine, { id: "1", name: "../a.txt", data: written("one ") });
  await files.take(mine, { id: "1", name: "../a.txt", data: written("two") });
  const [path = ""] = files.given(mine, ["1"]);
  expect([basename(path), readFileSync(path, "utf8")]).toEqual(["a.txt", "one two"]);
  expect(() => files.given(other, ["1"])).toThrow();
  await expect(files.take(other, { id: "1", name: "a.txt", data: "" })).rejects.toThrow();
  await expect(files.take(mine, { id: "../1", name: "a.txt", data: "" })).rejects.toThrow();
});

test("a download is read by who watches its page until it is dropped, and one too large is not kept", async () => {
  const files = new PageFiles(join(folder, "files"));
  const page = {};
  const told: WebDownload[] = [];
  files.begin(page, "d1", "report.pdf", (one) => told.push(one));
  const at = join(files.downloads, "d1");
  writeFileSync(at, "hello");
  expect(files.went("d1", { received: 5, bytes: 5, state: "here" })).toBeTrue();
  expect(told.map(({ state }) => state)).toEqual(["coming", "here"]);
  expect(await files.part(page, "d1", 2)).toEqual({ data: written("llo"), bytes: 5 });
  await expect(files.part({}, "d1", 0)).rejects.toThrow();
  files.drop(page, "d1");
  expect(files.of(page)).toEqual([]);

  files.begin(page, "d2", "disk.iso", (one) => told.push(one));
  expect(files.went("d2", { received: 1, bytes: 9e9, state: "coming" })).toBeFalse();
  expect(told.at(-1)?.state).toBe("large");
  expect(files.went("unknown", { received: 1, state: "coming" })).toBeFalse();
  expect(existsSync(dirname(at))).toBeTrue();
});

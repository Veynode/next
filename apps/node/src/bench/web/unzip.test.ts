import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, statSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { unzip } from "./unzip";

let folder: string;
beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), "veynode-zip-"))));
afterEach(() => rmSync(folder, { recursive: true }));

// What packs it is on every Mac and on most of the rest.
test.if(Bun.which("zip") !== null)("files, programs and links come out of a zip as they went in", async () => {
  const from = join(folder, "from");
  mkdirSync(join(from, "Current"), { recursive: true });
  const long = "Electron ".repeat(10_000);
  await Bun.write(join(from, "Current/long.txt"), long);
  await Bun.write(join(from, "Current/run"), "#!/bin/sh");
  chmodSync(join(from, "Current/run"), 0o755);
  symlinkSync("Current/run", join(from, "run"));
  expect(Bun.spawnSync(["zip", "-qry", "../a.zip", "."], { cwd: from }).exitCode).toBe(0);
  const zip = readFileSync(join(folder, "a.zip"));

  await unzip(zip, join(folder, "to"));
  expect(readFileSync(join(folder, "to/Current/long.txt"), "utf8")).toBe(long);
  expect(statSync(join(folder, "to/Current/run")).mode & 0o777).toBe(0o755);
  expect(statSync(join(folder, "to/Current/long.txt")).mode & 0o111).toBe(0);
  expect(readlinkSync(join(folder, "to/run"))).toBe("Current/run");
  await expect(unzip(zip.subarray(0, 100), join(folder, "half"))).rejects.toThrow("not a zip");
});

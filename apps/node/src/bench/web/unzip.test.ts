import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { unzip } from "./unzip";

let folder: string;
beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), "veynode-zip-"))));
afterEach(() => rmSync(folder, { recursive: true }));

/** Builds a minimal stored zip archive with arbitrary entry names and Unix modes. */
function makeZip(entries: { name: string; content?: string; mode?: number }[]): Uint8Array {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const { name, content = "", mode = 0o100644 } of entries) {
    const nameBytes = encoder.encode(name);
    const data = encoder.encode(content);
    const local = new Uint8Array(30 + nameBytes.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(data, 30 + nameBytes.length);
    locals.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(38, (mode & 0xffff) << 16, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centrals.push(central);
    offset += local.length;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  return Buffer.concat([...locals, ...centrals, end]);
}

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

test("rejects entries that escape the destination folder", async () => {
  const to = join(folder, "sub", "to");
  for (const name of [
    "../outside.txt",
    "/../outside.txt",
    "/../../outside.txt",
    "a/../../outside.txt",
    "\\..\\outside.txt",
    "a\\..\\..\\outside.txt",
    "/abs.txt",
    "C:\\abs.txt",
    ".",
  ]) {
    await expect(unzip(makeZip([{ name, content: "no" }]), to)).rejects.toThrow("broken");
  }
  expect(existsSync(join(folder, "outside.txt"))).toBe(false);
  expect(existsSync(join(folder, "sub", "outside.txt"))).toBe(false);
});

test("rejects symlinks that point outside the destination folder or loop", async () => {
  const to = join(folder, "sub", "to");
  const link = 0o120777;
  for (const entries of [
    [{ name: "abs", content: "/etc/hosts", mode: link }],
    [{ name: "rel", content: "../outside.txt", mode: link }],
    [{ name: "dir/rel", content: "../../outside.txt", mode: link }],
    [
      { name: "dir/up", content: "..", mode: link },
      { name: "dir/out", content: "up/../outside.txt", mode: link },
    ],
    [
      { name: "a", content: "b", mode: link },
      { name: "b", content: "a", mode: link },
    ],
  ]) {
    await expect(unzip(makeZip(entries), to)).rejects.toThrow("broken");
  }
  // Relative symlink chains that stay inside the destination still work.
  await unzip(
    makeZip([
      { name: "Versions/A/bin", content: "ok" },
      { name: "Versions/Current", content: "A", mode: link },
      { name: "bin", content: "Versions/Current/bin", mode: link },
    ]),
    join(folder, "valid"),
  );
  expect(readFileSync(join(folder, "valid", "bin"), "utf8")).toBe("ok");
});

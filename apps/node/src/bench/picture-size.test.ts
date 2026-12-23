import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { sizeOnDisk } from "./picture-size";

let folder: string;
beforeAll(() => void (folder = mkdtempSync(join(tmpdir(), "veynode-size-"))));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const four = (number: number) => [number >>> 24, (number >> 16) & 255, (number >> 8) & 255, number & 255];
const png = (width: number, height: number) =>
  Buffer.from([
    0x89,
    ...Buffer.from("PNG\r\n\x1a\n"),
    ...four(13),
    ...Buffer.from("IHDR"),
    ...four(width),
    ...four(height),
  ]);
const file = (name: string, bytes: Uint8Array | string) => {
  writeFileSync(join(folder, name), bytes);
  return join(folder, name);
};

test("reads how large a picture is from where a photo says it, after all that a camera writes", () => {
  expect(sizeOnDisk(file("a.png", png(800, 300)))).toEqual({ width: 800, height: 300 });
  const much = Buffer.alloc(65_535 + 2);
  much.set([0xff, 0xe2, 0xff, 0xff]);
  const photo = Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    much,
    much,
    Buffer.from([0xff, 0xc0, 0, 17, 8, 1, 0x2c, 2, 0x58, 3]),
  ]);
  expect(sizeOnDisk(file("b.jpg", photo))).toEqual({ width: 600, height: 300 });
  // Before each part may be more of what it begins with.
  const filled = Buffer.concat([photo.subarray(0, 2), Buffer.from([0xff, 0xff]), photo.subarray(2)]);
  expect(sizeOnDisk(file("j.jpg", filled))).toEqual({ width: 600, height: 300 });
});

/** What a camera and its programs write before the picture itself, in parts of 64 KB. */
const part = (marker: number, says = "") => {
  const bytes = Buffer.alloc(65_535 + 2);
  bytes.set([0xff, marker, 0xff, 0xff, ...Buffer.from(says)]);
  return bytes;
};

test("does not say of a photo that it is none because it writes more than anybody reads", () => {
  const parts = Array.from({ length: 20 }, () => part(0xe1));
  const frame = Buffer.from([0xff, 0xc0, 0, 17, 8, 1, 0x2c, 2, 0x58, 3]);
  expect(sizeOnDisk(file("h.jpg", Buffer.concat([Buffer.from([0xff, 0xd8]), ...parts, frame])))).toBeNull();
});

test("a photo that was made to take long does not", () => {
  // Thousands of small parts, each of which says where a camera's 65,535 words on it are: in the same place.
  const each = 18;
  const count = 20_000;
  const words = 2 + count * each + 100;
  const bytes = Buffer.alloc(1024 * 1024);
  bytes.set([0xff, 0xd8]);
  for (let n = 0; n < count; n++) {
    const at = 2 + n * each;
    bytes.set([0xff, 0xe1, 0, each - 2, ...Buffer.from("Exif\0\0MM"), 0, 42, ...four(words - at - 10)], at);
  }
  bytes.set([0xff, 0xc0, 0, 17, 8, 1, 0x2c, 2, 0x58, 3], 2 + count * each);
  bytes.set([0xff, 0xff], words);
  const start = performance.now();
  expect(sizeOnDisk(file("i.jpg", bytes))).toEqual({ width: 600, height: 300 });
  expect(performance.now() - start).toBeLessThan(500);
});

test("says why there is none to show, and does not wait for what is no file", () => {
  expect(sizeOnDisk(join(folder, "none.png"))).toEqual({ why: "missing" });
  expect(sizeOnDisk(file("c.png", "version https://git-lfs.github.com/spec/v1"))).toEqual({ why: "format" });
  expect(sizeOnDisk(file("d.png", png(20_000, 20_000)))).toEqual({ why: "size" });
  const heavy = file("e.png", png(8, 8));
  truncateSync(heavy, 17 * 1024 * 1024);
  expect(sizeOnDisk(heavy)).toEqual({ why: "size" });
  const pipe = join(folder, "f.png");
  Bun.spawnSync(["mkfifo", pipe]);
  expect(sizeOnDisk(pipe)).toEqual({ why: "format" });
  expect(sizeOnDisk(file("g.avif", "\0\0\0 ftypavif"))).toBeNull();
});

import { type FileContent, pictureSize } from "@veynode/protocol";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { appendFileSync, mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { isInside, readFile, readPart } from "./file";

type Picture = Extract<FileContent, { kind: "picture" }>;

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "file-"));
  mkdirSync(join(home, "work"));
});
afterEach(() => rmSync(home, { recursive: true }));

test("a file is told once per version, and again when it changed or went", async () => {
  const path = join(home, "a.ts");
  expect(await readFile(path)).toEqual({ kind: "missing", version: "missing" });
  writeFileSync(path, "one");
  const first = await readFile(path);
  expect(first).toMatchObject({ kind: "text", text: "one", cut: false });
  const { version } = first as { version: string };
  expect(await readFile(path, version)).toBeNull();
  writeFileSync(path, "three");
  expect(await readFile(path, version)).toMatchObject({ text: "three" });
  rmSync(path);
  expect(await readFile(path, version)).toEqual({ kind: "missing", version: "missing" });
});

test("a long text is cut between two characters, and what is no text is not sent", async () => {
  const path = join(home, "long.txt");
  // The limit is in the middle of a character of three bytes.
  writeFileSync(path, "文".repeat(400_000));
  expect(await readFile(path)).toMatchObject({
    text: "文".repeat(Math.floor((1024 * 1024) / 3)),
    cut: true,
    bytes: 1_200_000,
  });
  writeFileSync(path, new Uint8Array([80, 75, 0, 4]));
  // It can still be saved, and that a page may refuse for its size.
  expect(await readFile(path)).toMatchObject({ kind: "other", why: "format", bytes: 4 });
  await expect(readFile(home)).rejects.toThrow("not a file");
});

test("of a picture a smaller copy will do, which is the same version", async () => {
  const path = join(home, "a.png");
  // As a photo, of which no two points are alike.
  const noise = crypto.getRandomValues(new Uint8Array(3 * 200 * 100));
  const bmp = Buffer.alloc(54);
  bmp.write("BM");
  bmp.writeUInt32LE(54, 10);
  bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(200, 18);
  bmp.writeInt32LE(100, 22);
  bmp.writeUInt16LE(1, 26);
  bmp.writeUInt16LE(24, 28);
  writeFileSync(path, await new Bun.Image(Buffer.concat([bmp, noise])).png().buffer());
  const whole = (await readFile(path)) as Picture;
  const copy = (await readFile(path, undefined, { width: 50, height: 50 })) as Picture;
  expect(pictureSize(whole.data)).toEqual({ width: 200, height: 100 });
  expect(pictureSize(copy.data)).toEqual({ width: 50, height: 25 });
  expect(copy).toMatchObject({ version: whole.version, of: { width: 200, height: 100 } });
  expect(await readFile(path, undefined, { width: 500, height: 500 })).toMatchObject({ kind: "picture" });
});

test("a picture that moves is sent as it is, or stands still if that is much", async () => {
  const path = join(home, "a.gif");
  const gif = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
  const within = { width: 50, height: 50 };
  writeFileSync(path, gif);
  expect(await readFile(path, undefined, within)).toMatchObject({ mimeType: "image/gif" });
  writeFileSync(path, Buffer.concat([gif, Buffer.alloc(1024 * 1024)]));
  expect(await readFile(path, undefined, within)).toMatchObject({ mimeType: "image/webp" });
});

test("a picture that no copy is smaller than is sent as it is", async () => {
  const path = join(home, "a.jpg");
  // Noise, in the simplest format there is.
  const side = 1400;
  const noise = crypto.getRandomValues(Buffer.alloc(54 + 3 * side * side).subarray(0, 60_000));
  const pixels = Buffer.alloc(54 + 3 * side * side, noise);
  pixels.fill(0, 0, 54);
  pixels.write("BM");
  for (const [at, value] of [
    [2, pixels.length],
    [10, 54],
    [14, 40],
    [18, side],
    [22, side],
    [26, 1 | (24 << 16)],
  ] as const)
    pixels.writeUInt32LE(value, at);
  const jpeg = await new Bun.Image(pixels).jpeg({ quality: 70 }).buffer();
  expect(jpeg.length).toBeGreaterThan(1024 * 1024);
  writeFileSync(path, jpeg);
  const read = await readFile(path, undefined, { width: 1440, height: 8000 });
  expect(read).toMatchObject({ kind: "picture", of: { width: side, height: side } });
});

test("a picture that is much to draw, or that is none, is only for who asks for all of it", async () => {
  const path = join(home, "a.png");
  const within = { width: 50, height: 50 };
  const gif = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
  const png = Buffer.from(await new Bun.Image(gif).png().buffer());
  writeFileSync(path, png);
  expect(await readFile(path, undefined, within)).toMatchObject({ kind: "picture" });
  png.writeUInt32BE(10_000, 16);
  png.writeUInt32BE(10_000, 20);
  png.writeUInt32BE(Bun.hash.crc32(png.subarray(12, 29)), 29);
  writeFileSync(path, png);
  expect(await readFile(path, undefined, within)).toMatchObject({ kind: "other", why: "size" });
  expect(await readFile(path)).toMatchObject({ kind: "picture" });
  writeFileSync(path, "version https://git-lfs.github.com/spec/v1");
  expect(await readFile(path, undefined, within)).toMatchObject({ kind: "other" });
});

test("a link out of the folder does not lead into it", async () => {
  const work = join(home, "work");
  writeFileSync(join(home, "secret"), "");
  symlinkSync(join(home, "secret"), join(work, "link"));
  symlinkSync(work, join(home, "same"));
  expect(await isInside(join(work, "new", "a.ts"), work)).toBeTrue();
  expect(await isInside(join(home, "same", "a.ts"), work)).toBeTrue();
  expect(await isInside(join(work, "..a.ts"), work)).toBeTrue();
  for (const path of [join(work, "link"), join(home, "secret"), join(home, "work-2", "a.ts"), work])
    expect(await isInside(path, work)).toBeFalse();
});

test("a video is told as one, and comes in parts until it changes", async () => {
  const path = join(home, "a.mov");
  const all = Buffer.alloc(1024 * 1024 + 5, "ab");
  writeFileSync(path, all);
  const file = await readFile(path);
  if (file?.kind !== "media") throw new Error("It is no video");
  expect(file).toMatchObject({ mimeType: "video/quicktime", bytes: all.length });
  const first = await readPart(path, file.version, 0);
  const rest = await readPart(path, file.version, first.length);
  expect(Buffer.concat([first, rest]).equals(all)).toBeTrue();
  writeFileSync(path, "another");
  await expect(readPart(path, file.version, 0)).rejects.toThrow("has changed");
});

test("a log that is written to is saved as it was, but not one that was made anew", async () => {
  const path = join(home, "server.log");
  const all = "a line\n".repeat(200_000);
  writeFileSync(path, all);
  const { version } = (await readFile(path))!;
  const first = await readPart(path, version, 0, true);
  appendFileSync(path, "one more\n");
  await expect(readPart(path, version, first.length)).rejects.toThrow("has changed");
  const rest = await readPart(path, version, first.length, true);
  expect(Buffer.concat([first, rest]).toString()).toBe(all);
  writeFileSync(path, "anew\n");
  await expect(readPart(path, version, first.length, true)).rejects.toThrow("has changed");
  // Made while the one before is there still: after that, it could get its place on the disk.
  writeFileSync(join(home, "other"), all + all);
  renameSync(join(home, "other"), path);
  await expect(readPart(path, version, first.length, true)).rejects.toThrow("has changed");
});

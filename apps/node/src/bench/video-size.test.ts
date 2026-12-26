import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { videoOnDisk } from "./video-size";
import { mp4Of } from "./web/mp4";

const folder = mkdtempSync(join(tmpdir(), "vn-video-"));
afterAll(() => rmSync(folder, { recursive: true }));
const look = (bytes: Uint8Array) => {
  const path = join(folder, "a");
  writeFileSync(path, bytes);
  return videoOnDisk(path);
};

const mp4 = mp4Of({
  ...{ width: 640, height: 360, config: new Uint8Array([1]), data: new Uint8Array(9), end: 2500 },
  frames: [{ at: 0, size: 9, isKey: true }],
});

test("an MP4 says how large and how long it is, also one that was filmed upright", () => {
  expect(look(mp4)).toEqual({ width: 640, height: 360, seconds: 2.5 });
  const turned = Buffer.from(mp4);
  const matrix = turned.indexOf("tkhd") + 4 + 40;
  for (const [i, value] of [0, 0x10000, 0, -0x10000, 0].entries()) turned.writeInt32BE(value, matrix + i * 4);
  expect(look(turned)).toEqual({ width: 360, height: 640, seconds: 2.5 });
});

test("a WebM does too, where the length of what is around it is not known", () => {
  const info = [0x15, 0x49, 0xa9, 0x66, 0x8e, 0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40, 0x44, 0x89, 0x84];
  // 1500 as a float of four bytes.
  info.push(0x44, 0xbb, 0x80, 0x00);
  info[4] = 0x80 | (info.length - 5);
  const video = [0xe0, 0x88, 0xb0, 0x82, 0x05, 0x00, 0xba, 0x82, 0x02, 0xd0];
  const track = [0xae, 0x80 | video.length, ...video];
  const tracks = [0x16, 0x54, 0xae, 0x6b, 0x80 | track.length, ...track];
  const segment = [0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
  const webm = [0x1a, 0x45, 0xdf, 0xa3, 0x80, ...segment, ...info, ...tracks, 0x1f, 0x43, 0xb6, 0x75, 0x80];
  expect(look(new Uint8Array(webm))).toEqual({ width: 1280, height: 720, seconds: 1.5 });
});

test("of one that is cut off or is none there is nothing to say", () => {
  expect(look(mp4.slice(0, 200))).toBeUndefined();
  expect(look(new Uint8Array(500))).toBeUndefined();
  expect(videoOnDisk(join(folder, "gone.mp4"))).toBeUndefined();
});

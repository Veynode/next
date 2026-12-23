import { expect, test } from "bun:test";

import { namedPictureOf, pictureName, pictureSize, withoutPicture } from "./pictures";

const base64 = (...parts: (string | number[])[]) =>
  Buffer.concat(
    parts.map((part) => (typeof part === "string" ? Buffer.from(part, "latin1") : Buffer.from(part))),
  ).toString("base64");

const png = (width: number, height: number) =>
  base64("\x89PNG\r\n\x1a\n", [0, 0, 0, 13], "IHDR", [0, 0, width >> 8, width & 255, 0, 0, height >> 8, height & 255]);
const exif = (orientation: number) => [
  [0xff, 0xe1, 0, 34],
  "Exif\0\0MM\0*",
  [0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0],
];
const jpeg = (...before: (string | number[])[]) =>
  base64([0xff, 0xd8], ...before, [0xff, 0xc4, 0, 3, 0], [0xff, 0xc2, 0, 17, 8, 1, 0x2c, 2, 0x58, 3]);

test("reads the size from the first bytes", () => {
  expect(pictureSize(png(800, 300))).toEqual({ width: 800, height: 300 });
  expect(pictureSize(base64("GIF89a", [0x20, 3, 0x2c, 1]))).toEqual({ width: 800, height: 300 });
  expect(pictureSize(base64("RIFF\0\0\0\0WEBPVP8 ", Array(10).fill(0), [0x20, 3, 0x2c, 1]))).toEqual({
    width: 800,
    height: 300,
  });
  expect(pictureSize(base64("RIFF\0\0\0\0WEBPVP8L\0\0\0\0\x2f", [0x1f, 0xc3, 0x4a, 0]))).toEqual({
    width: 800,
    height: 300,
  });
  expect(pictureSize(base64("RIFF\0\0\0\0WEBPVP8X", Array(8).fill(0), [0x1f, 3, 0, 0x2b, 1, 0]))).toEqual({
    width: 800,
    height: 300,
  });
  expect(pictureSize(jpeg())).toEqual({ width: 600, height: 300 });
});

test("a photo that lies on its side is turned, as the browser does", () => {
  expect(pictureSize(jpeg(...exif(1)))).toEqual({ width: 600, height: 300 });
  expect(pictureSize(jpeg(...exif(6)))).toEqual({ width: 300, height: 600 });
});

test("what is no picture, or broken, has no size", () => {
  for (const data of ["", "AAAA", base64("<svg/>"), base64([0xff, 0xd8, 0xff, 0xe0, 0, 4]), png(0, 0)])
    expect(pictureSize(data)).toBeUndefined();
});

test("a large picture is left out by its name, which whoever has it can tell, and its size", () => {
  const block = (data: string) => ({ type: "image" as const, mimeType: "image/png", data });
  const large = png(800, 300) + base64(crypto.getRandomValues(new Uint8Array(30_000)) as unknown as number[]);
  const left = withoutPicture(block(large));
  expect(left).toMatchObject({ type: "image", mimeType: "image/png", data: "" });
  expect(namedPictureOf(left)).toEqual({ name: pictureName(large), width: 800, height: 300 });
  expect(withoutPicture(block(png(800, 300)))).toEqual(block(png(800, 300)));
  // Another one of the same length, as two screenshots of one page may be.
  const other = `${large.slice(0, -30)}${"A".repeat(30)}`;
  expect(pictureName(other)).not.toBe(pictureName(large));
});

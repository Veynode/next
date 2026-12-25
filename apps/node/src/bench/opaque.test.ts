import { expect, test } from "bun:test";
import { deflateSync } from "node:zlib";

import { opaqueBox } from "./opaque";

const WIDTH = 9;
const HEIGHT = 8;

/** A PNG with a line of each kind that there is, of a window in its shadow. */
function pictured(alphaAt: (x: number, y: number) => number): Buffer {
  const all = Array.from({ length: HEIGHT }, (_, y) =>
    Array.from({ length: WIDTH }, (_, x) => [x * 40, y * 30, (x * y * 7) % 256, alphaAt(x, y)]).flat(),
  );
  const paeth = (a: number, b: number, c: number) => {
    const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  const lines = all.flatMap((line, y) => {
    const kind = y % 5;
    const written = line.map((value, i) => {
      const [a, b, c] = [line[i - 4] ?? 0, all[y - 1]?.[i] ?? 0, (i >= 4 && all[y - 1]?.[i - 4]) || 0];
      return (value - [0, a, b, (a + b) >> 1, paeth(a, b, c)][kind]!) & 255;
    });
    return [kind, ...written];
  });
  const chunk = (name: string, data: Buffer) => {
    const size = Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    return Buffer.concat([size, Buffer.from(name), data, Buffer.alloc(4)]);
  };
  const head = Buffer.from([0, 0, 0, WIDTH, 0, 0, 0, HEIGHT, 8, 6, 0, 0, 0]);
  const packed = deflateSync(Buffer.from(lines));
  const parts = [chunk("IHDR", head), chunk("IDAT", packed.subarray(0, 20)), chunk("IDAT", packed.subarray(20))];
  return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), ...parts, chunk("IEND", Buffer.alloc(0))]);
}

test("a window is found in its shadow, and one without a shadow is left as it is", () => {
  const isIn = (x: number, y: number) => x >= 2 && x <= 6 && y >= 1 && y <= 5;
  expect(opaqueBox(pictured((x, y) => (isIn(x, y) ? 255 : 100)))).toEqual({ x: 2, y: 1, width: 5, height: 5 });
  expect(opaqueBox(pictured(() => 255))).toBeUndefined();
  expect(opaqueBox(pictured(() => 0))).toBeUndefined();
});

import { inflateSync } from "node:zlib";

export type PixelBox = { x: number; y: number; width: number; height: number };

/** The shadow of a window lets more through than this, and hardly any window does. */
const SOLID = 180;

/**
 * Where a PNG is not clear, seen from its middle: the window in a picture that has its shadow around it. Undefined where
 * it has no clear edges, or is not written as macOS does it.
 */
export function opaqueBox(png: Buffer): PixelBox | undefined {
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  // 8 bits for each of red, green, blue and alpha, and the lines in their order.
  if (png[24] !== 8 || png[25] !== 6 || png[28] !== 0) return undefined;
  const parts: Buffer[] = [];
  for (let at = 8; at < png.length;) {
    const size = png.readUInt32BE(at);
    if (png.toString("latin1", at + 4, at + 8) === "IDAT") parts.push(png.subarray(at + 8, at + 8 + size));
    at += size + 12;
  }
  const lines = inflateSync(Buffer.concat(parts));
  const stride = width * 4;
  const middle = (height >> 1) * (stride + 1) + 1;
  let [top, bottom] = [-1, -1];
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1) + 1;
    unfilter(lines, start, stride, lines[start - 1]!, y > 0);
    if (lines[start + (width >> 1) * 4 + 3]! < SOLID) continue;
    if (top < 0) top = y;
    bottom = y;
  }
  let [left, right] = [-1, -1];
  for (let x = 0; x < width; x++) {
    if (lines[middle + x * 4 + 3]! < SOLID) continue;
    if (left < 0) left = x;
    right = x;
  }
  const box = { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
  if (top < 0 || left < 0 || (box.width === width && box.height === height)) return undefined;
  return box;
}

/** A line of a PNG says how it differs from what is before it and above it. */
function unfilter(lines: Uint8Array, start: number, stride: number, kind: number, hasAbove: boolean): void {
  if (kind === 0) return;
  const up = stride + 1;
  for (let i = start; i < start + stride; i++) {
    const left = i >= start + 4 ? lines[i - 4]! : 0;
    const above = hasAbove ? lines[i - up]! : 0;
    if (kind === 1) lines[i]! += left;
    else if (kind === 2) lines[i]! += above;
    else if (kind === 3) lines[i]! += (left + above) >> 1;
    else {
      const corner = hasAbove && i >= start + 4 ? lines[i - up - 4]! : 0;
      const [a, b, c] = [Math.abs(above - corner), Math.abs(left - corner), Math.abs(left + above - 2 * corner)];
      lines[i]! += a <= b && a <= c ? left : b <= c ? above : corner;
    }
  }
}

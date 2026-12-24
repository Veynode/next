import { expect, test } from "bun:test";

import { mp4Of } from "./mp4";

test("a player finds each frame, and when it is shown", () => {
  const file = mp4Of({
    ...{ width: 1600, height: 1000, config: Uint8Array.of(1, 2, 3), end: 1000 },
    frames: [
      { at: 0, size: 2, isKey: true },
      { at: 100, size: 3, isKey: false },
      { at: 700, size: 1, isKey: true },
    ],
    data: Uint8Array.of(11, 12, 21, 22, 23, 31),
  });
  const view = new DataView(file.buffer, file.byteOffset, file.length);
  /** What is in the box at the end of this path. */
  const inside = (...path: string[]): number[] => {
    let [from, to] = [0, file.length];
    for (const type of path) {
      while (new TextDecoder().decode(file.subarray(from + 4, from + 8)) !== type) from += view.getUint32(from);
      [from, to] = [from + 8, from + view.getUint32(from)];
    }
    return Array.from({ length: (to - from) >> 2 }, (_, index) => view.getUint32(from + index * 4));
  };
  const table = (type: string) => inside("moov", "trak", "mdia", "minf", "stbl", type);
  expect(table("stts")).toEqual([0, 3, 1, 9_000, 1, 54_000, 1, 27_000]);
  expect(table("stsz")).toEqual([0, 0, 3, 2, 3, 1]);
  expect(table("stss")).toEqual([0, 2, 1, 3]);
  const [from] = table("stco").slice(2);
  expect([...file.subarray(from)]).toEqual([11, 12, 21, 22, 23, 31]);
});

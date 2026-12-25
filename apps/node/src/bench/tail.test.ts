import { expect, test } from "bun:test";

import { Tail } from "./tail";

const bytes = (text: string) => new TextEncoder().encode(text);
const all = (tail: Tail) => new TextDecoder().decode(tail.read(tail.start, Infinity));

test("it keeps the end, from the start of a line, and positions stay what they were", () => {
  const tail = new Tail(1000);
  const line = `${"价".repeat(33)}\n`;
  for (let i = 0; i < 30_000; i++) tail.append(bytes(line));
  expect(tail.end).toBe(1000 + 30_000 * 100);
  expect(tail.end - tail.start).toBeGreaterThan(500_000);
  expect(tail.end - tail.start).toBeLessThan(2_000_000);
  expect(all(tail).startsWith(line)).toBe(true);
  expect(new TextDecoder().decode(tail.read(tail.end - 4, 3))).toBe("价");
});

test("the modes of what was dropped are switched on again, and it knows when a picture is torn", () => {
  const tail = new Tail(0);
  tail.append(bytes("\x1b[?2004h\x1b[?1049;25h\x1b[?25l\x1b[?2026h"));
  expect(tail.opening).toBe("\x1bc");
  expect(tail.torn).toBe(false);
  const picture = bytes(`\x1b[H${"x".repeat(97)}`);
  for (let i = 0; i < 30_000; i++) tail.append(picture);
  expect(tail.opening).toBe("\x1bc\x1b[?2004h\x1b[?1049h\x1b[?25l");
  expect(tail.torn).toBe(true);
  tail.append(bytes("\x1b[?1049l"));
  expect(tail.torn).toBe(false);
});

test("it finds the last place of a mark, also of one that came in two parts, but not one from before", () => {
  const tail = new Tail(1000);
  tail.append(bytes("<> a <"));
  expect(tail.lastOf(bytes("<>"), 1000)).toBe(1000);
  expect(tail.lastOf(bytes("<>"), 1002)).toBe(-1);
  tail.append(bytes("> b"));
  expect(tail.lastOf(bytes("<>"), 1006)).toBe(1005);
  tail.append(bytes("<><>"));
  expect(tail.lastOf(bytes("<>"), 1009)).toBe(1011);
  expect(tail.lastOf(bytes("<>"), 1009, 1012)).toBe(1009);
});

test("it knows with which size each piece was printed, also once the first ones are dropped", () => {
  const tail = new Tail(10, { cols: 80, rows: 24 });
  tail.resize({ cols: 70, rows: 24 });
  tail.append(bytes("ab"));
  // Nothing was printed between these.
  tail.resize({ cols: 60, rows: 24 });
  tail.resize({ cols: 50, rows: 24 });
  expect(tail.sizeAt(10)).toEqual({ cols: 70, rows: 24, until: 12 });
  expect(tail.sizeAt(12)).toEqual({ cols: 50, rows: 24, until: Infinity });
  for (let i = 0; i < 30_000; i++) tail.append(bytes(`${"x".repeat(99)}\n`));
  tail.resize({ cols: 40, rows: 24 });
  expect(tail.sizeAt(tail.start)).toEqual({ cols: 50, rows: 24, until: tail.end });
});

test("it knows all sizes of an edge that is dragged to and fro", () => {
  const tail = new Tail(0, { cols: 200, rows: 24 });
  for (let cols = 199; cols > 0; cols--) {
    tail.append(bytes("x"));
    tail.resize({ cols, rows: 24 });
  }
  expect(tail.sizeAt(0)).toEqual({ cols: 200, rows: 24, until: 1 });
});

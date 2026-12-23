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

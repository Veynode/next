import { afterEach, beforeEach, expect, jest, test } from "bun:test";

import { Speech } from "./speech";

beforeEach(() => void jest.useFakeTimers());
afterEach(() => void jest.useRealTimers());

/** 20 ms of sound. */
const spoken = (nth: number) => {
  const message = new Uint8Array(20 + 1920);
  message[20] = nth;
  return message;
};

test("speech that comes in heaps is passed on evenly, in its order and without a gap", () => {
  const passed: { nth: number; at: number }[] = [];
  let at = 0;
  const speech = new Speech((message) => passed.push({ nth: message[20]!, at }));
  let nth = 0;
  for (; at < 1500; at += 5) {
    // A heap of 240 ms each 240 ms.
    if (at % 240 === 0 && at < 960) for (let i = 0; i < 12; i++) speech.add(spoken(nth++));
    jest.advanceTimersByTime(5);
  }
  expect(passed.map((one) => one.nth)).toEqual(Array.from({ length: 48 }, (_, i) => i));
  const gaps = passed.slice(1).map((one, i) => one.at - passed[i]!.at);
  expect(Math.max(...gaps)).toBeLessThanOrEqual(25);
});

test("after a long silence of the line only the last of what was said is heard", () => {
  const passed: number[] = [];
  const speech = new Speech((message) => passed.push(message[20]!));
  for (let nth = 0; nth < 40; nth++) speech.add(spoken(nth));
  jest.advanceTimersByTime(2000);
  expect(passed.at(-1)).toBe(39);
  expect(passed.length).toBeLessThan(20);
  speech.add(spoken(40));
  speech.end();
  jest.advanceTimersByTime(2000);
  expect(passed).not.toContain(40);
});

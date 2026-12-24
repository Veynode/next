import { afterEach, expect, jest, test } from "bun:test";

import { codeOf, ended } from "./programs";

afterEach(() => {
  jest.useRealTimers();
});

test("a program that was told to end is killed when it takes too long, and is not waited for if Bun misses its end", async () => {
  jest.useFakeTimers();
  const kill = jest.fn();
  let isOver = false;
  void ended({ exited: new Promise(() => {}), kill, pid: 1 }, 3000).then(() => (isOver = true));
  jest.advanceTimersByTime(2999);
  expect(kill).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1);
  expect(kill).toHaveBeenCalledWith("SIGKILL");
  jest.advanceTimersByTime(1000);
  await Promise.resolve();
  expect(isOver).toBe(true);
});

test("a program that ends in time is not killed", async () => {
  jest.useFakeTimers();
  const kill = jest.fn();
  await ended({ exited: Promise.resolve(0), kill, pid: 1 }, 3000);
  jest.advanceTimersByTime(5000);
  expect(kill).not.toHaveBeenCalled();
});

test("how a program ended is not waited for without an end if Bun misses it", async () => {
  jest.useFakeTimers();
  expect(await codeOf({ exited: Promise.resolve(3) })).toBe(3);
  const missed = codeOf({ exited: new Promise(() => {}) });
  jest.advanceTimersByTime(1000);
  expect(await missed).toBeUndefined();
});

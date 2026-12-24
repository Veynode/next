import { afterEach, beforeEach, expect, jest, test } from "bun:test";

import { Awake } from "./awake";

let holds: number;
let isHeard: boolean;
let awake: Awake;
beforeEach(() => {
  jest.useFakeTimers();
  holds = 0;
  isHeard = true;
  awake = new Awake(
    () => {
      holds++;
      return () => void holds--;
    },
    () => isHeard,
  );
});
afterEach(() => jest.useRealTimers());

const minutes = (count: number) => jest.advanceTimersByTime(count * 60_000);

test("a computer whose agent waits for the person stays awake for half an hour, and not longer", () => {
  awake.set("a", false, true);
  minutes(29);
  awake.set("a", false, true);
  expect(holds).toBe(1);
  minutes(2);
  expect(holds).toBe(0);
  // Another question has its own time.
  awake.set("a", false);
  awake.set("a", false, true);
  expect(holds).toBe(1);
  awake.set("a", false);
  expect(holds).toBe(0);
});

test("it may sleep at once when nobody is told, but not while another agent works", () => {
  isHeard = false;
  awake.set("b", true);
  awake.set("a", false, true);
  expect(holds).toBe(1);
  awake.set("b", false);
  expect(holds).toBe(0);
});

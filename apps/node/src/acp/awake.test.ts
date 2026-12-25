import { PREVENT_SLEEP, type PreventSleep } from "@veynode/protocol";
import { afterEach, beforeEach, expect, jest, test } from "bun:test";

import { Awake, keepRunning } from "./awake";

let holds: number;
let isHeard: boolean;
let chosen: PreventSleep;
let awake: Awake;
beforeEach(() => {
  jest.useFakeTimers();
  holds = 0;
  isHeard = true;
  chosen = "waiting";
  awake = new Awake(
    () => {
      holds++;
      return () => void holds--;
    },
    () => chosen,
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

test("each choice holds it off for what it says, at once when it is chosen", () => {
  /** With each choice, one after the other: is it held off now? */
  const held = () =>
    PREVENT_SLEEP.filter((one) => {
      chosen = one;
      awake.settle();
      return holds === 1;
    });
  expect(held()).toEqual(["always"]);
  awake.set("a", true);
  expect(held()).toEqual(["working", "waiting", "always"]);
  // Asks the person.
  awake.set("a", false, true);
  expect(held()).toEqual(["waiting", "always"]);
  minutes(31);
  expect(held()).toEqual(["always"]);
  // Something is due soon.
  awake.set("a", false, false, true);
  expect(held()).toEqual(["waiting", "always"]);
  awake.set("a", false);
  expect(held()).toEqual(["always"]);
  chosen = "never";
  awake.settle();
  expect(holds).toBe(0);
});

test("a program that holds it off and ends by itself is started again, but not over and over", async () => {
  const ends: (() => void)[] = [];
  let killed = 0;
  const letGo = keepRunning(() => {
    const { promise, resolve } = Promise.withResolvers<number>();
    ends.push(() => resolve(0));
    return { exited: promise, kill: () => void killed++ };
  });
  const endLast = async () => {
    ends.at(-1)!();
    await Promise.resolve();
  };
  minutes(5);
  await endLast();
  expect(ends).toHaveLength(2);
  // This one ended as soon as it was started.
  await endLast();
  expect(ends).toHaveLength(2);
  minutes(1);
  expect(ends).toHaveLength(3);
  // Not once it was let go, neither what runs nor what is to be started.
  await endLast();
  letGo();
  minutes(5);
  expect(ends).toHaveLength(3);
  expect(killed).toBe(1);
});

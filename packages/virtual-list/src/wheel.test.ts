import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { wheelFling } from "./wheel";

let now = 0;
beforeEach(() => {
  jest.useFakeTimers();
  now = 1000;
  jest.spyOn(performance, "now").mockImplementation(() => now);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const pass = (ms: number): void => {
  now += ms;
  jest.advanceTimersByTime(ms);
};

/** An area that scrolls, and what a trackpad does to it: true for every event that was still the fling. */
function scrolling(widthWhileHidden = 300) {
  const said = { value: "auto", priority: "" };
  const area = {
    style: {
      getPropertyValue: () => said.value,
      getPropertyPriority: () => said.priority,
      setProperty: (_: string, value: string, priority = "") => Object.assign(said, { value, priority }),
    },
    get clientWidth() {
      return said.value === "hidden" ? widthWhileHidden : 300;
    },
  } as unknown as HTMLElement;
  const fling = wheelFling(area);
  const wheel = (...events: number[]): boolean[] =>
    events.map((deltaY) => {
      pass(16);
      return fling.heard({ timeStamp: now, deltaY });
    });
  return { fling, wheel, overflow: () => said.value };
}

test("what is left of a fling is ended, and the next one is the person's", () => {
  const { fling, wheel, overflow } = scrolling();
  expect(wheel(-90, -80)).toEqual([false, false]);
  fling.end();
  expect(wheel(-70, -60, -50)).toEqual([true, true, true]);
  expect(overflow()).toBe("hidden");
  pass(200);
  expect(overflow()).toBe("auto");
  expect(wheel(-10)).toEqual([false]);
});

test("the person scrolls on before the fling is over: the other way, or stronger", () => {
  const other = scrolling();
  other.wheel(-90);
  other.fling.end();
  expect(other.wheel(-80, 5)).toEqual([true, false]);
  expect(other.overflow()).toBe("auto");

  const stronger = scrolling();
  stronger.wheel(-90);
  stronger.fling.end();
  // One strong event is two that came as one.
  expect(stronger.wheel(-20, -50, -18, -50, -60, -70)).toEqual([true, true, true, true, true, false]);
  expect(stronger.overflow()).toBe("auto");
});

test("an area that nobody scrolls, or that would get wider, is left alone", () => {
  const still = scrolling();
  still.wheel(-90);
  pass(200);
  still.fling.end();
  expect(still.overflow()).toBe("auto");

  const wider = scrolling(315);
  wider.wheel(-90);
  wider.fling.end();
  expect(wider.overflow()).toBe("auto");
  expect(wider.wheel(-80)).toEqual([false]);
});

import { expect, test } from "bun:test";

import { nextRun } from "./next-run";

const at = (iso: string) => Date.parse(iso);
const next = (...[when, zone, after]: [Parameters<typeof nextRun>[0], string, string]) => {
  const found = nextRun(when, zone, at(after));
  return found === undefined ? undefined : new Date(found).toISOString();
};
const WEEKDAYS = { kind: "daily" as const, days: [1, 2, 3, 4, 5], time: "09:00" };

test("a day's time is that of its zone, and the weekend is left out", () => {
  expect(next(WEEKDAYS, "Australia/Sydney", "2026-12-24T21:00:00Z")).toBe("2026-12-24T22:00:00.000Z");
  // It is Friday there, at that very time.
  expect(next(WEEKDAYS, "Australia/Sydney", "2026-12-24T22:00:00Z")).toBe("2026-12-27T22:00:00.000Z");
  expect(next({ ...WEEKDAYS, days: [7] }, "UTC", "2026-12-27T09:00:00Z")).toBe("2027-01-03T09:00:00.000Z");
});

test("it stays at nine when the clocks are changed, and a time they leave out comes once", () => {
  const daily = { ...WEEKDAYS, days: [1, 2, 3, 4, 5, 6, 7] };
  expect(next(daily, "Europe/Berlin", "2026-03-28T08:00:00Z")).toBe("2026-03-29T07:00:00.000Z");
  expect(next(daily, "Europe/Berlin", "2026-10-24T07:00:00Z")).toBe("2026-10-25T08:00:00.000Z");
  const night = { ...daily, time: "02:30" };
  const first = nextRun(night, "Europe/Berlin", at("2026-03-28T12:00:00Z"))!;
  expect(new Date(first).toISOString().slice(0, 10)).toBe("2026-03-29");
  expect(new Date(nextRun(night, "Europe/Berlin", first)!).toISOString()).toBe("2026-03-30T00:30:00.000Z");
});

test("every hour is by the clocks of the zone, and never the same hour again", () => {
  const hourly = { kind: "hourly" as const, minute: 0 };
  expect(next(hourly, "Asia/Kolkata", "2026-12-25T10:00:00Z")).toBe("2026-12-25T10:30:00.000Z");
  expect(next(hourly, "UTC", "2026-12-25T10:00:00Z")).toBe("2026-12-25T11:00:00.000Z");
  expect(next({ ...hourly, minute: 15 }, "America/New_York", "2026-12-25T10:14:59.500Z")).toBe(
    "2026-12-25T10:15:00.000Z",
  );
});

test("once is over after it", () => {
  const once = { kind: "once" as const, date: "2026-12-26", time: "08:00" };
  expect(next(once, "Europe/Berlin", "2026-12-25T10:00:00Z")).toBe("2026-12-26T07:00:00.000Z");
  expect(next(once, "Europe/Berlin", "2026-12-26T07:00:00Z")).toBeUndefined();
});

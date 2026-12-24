import { expect, test } from "bun:test";

import { limitsOf, readQuota } from "./quota";

const resetsAt = "2026-12-27T21:00:00.000Z";

test("each limit is known by the plan's meter or by its own pool, and one that is off is left out", () => {
  const weekly = { meterId: "seven_day", label: "Weekly limit", resetsAt };
  expect(
    limitsOf([
      {
        poolId: "plan",
        label: "Plan usage",
        meters: [
          { meterId: "five_hour", label: "5-hour limit", usedPercent: 100, status: "exceeded" },
          { ...weekly, usedPercent: 0.4 },
        ],
      },
      { poolId: "model", label: "Fable weekly", meters: [{ ...weekly, usedPercent: 0 }] },
      { poolId: "extra", label: "Extra usage", state: "unavailable", meters: [{ meterId: "cap", usedPercent: 3 }] },
    ]),
  ).toEqual([
    { name: "5-hour limit", percent: 100, reached: true },
    { name: "Weekly limit", percent: 0.4, resetsAt: Date.parse(resetsAt) },
    { name: "Fable weekly", percent: 0, resetsAt: Date.parse(resetsAt) },
  ]);
});

test("a limit without a percentage is worked out, or says its amount", () => {
  expect(
    limitsOf([
      { poolId: "codex", meters: [{ meterId: "primary", label: "30d limit" }] },
      {
        poolId: "credits",
        label: "Credits",
        meters: [
          { meterId: "balance", remaining: 0, unit: "credits" },
          { meterId: "cap", label: "Monthly spend limit", used: 5, limit: 20, unit: "USD" },
        ],
      },
      { poolId: "extra", label: "Extra usage", meters: [{ meterId: "cap", used: 12.4, limit: null, unit: "USD" }] },
    ]),
  ).toEqual([
    { name: "Credits", amount: { value: 0, is: "left", unit: "credits" } },
    { name: "Monthly spend limit, Credits", percent: 25 },
    { name: "Extra usage", amount: { value: 12.4, is: "used", unit: "USD" } },
  ]);
});

test("an agent that does not tell of its limits is not asked", async () => {
  const request = () => Promise.reject(new Error("Method not found"));
  expect(await readQuota({ agent: { request }, capabilities: {} })).toBeNull();
});

import { expect, test } from "bun:test";

import { poolsOf } from "./antigravity-quota";
import { limitsOf } from "./quota";

const usage = (groups: object[]) => JSON.stringify({ status: "SUCCESS", command: { name: "usage", data: { groups } } });
const weekly = { id: "gemini-weekly", name: "Weekly Limit Remaining", window: "weekly" };
const short = { id: "3p-5h", name: "Five Hour Limit Remaining", window: "5h" };

test("what is left becomes what is used, each limit with the name of its models", () => {
  const reset_time = "2026-12-27T01:41:42Z";
  const printed = usage([
    {
      name: "Gemini Models",
      buckets: [
        { ...weekly, remaining_fraction: 0.7336, reset_time },
        { ...short, remaining_fraction: 0 },
      ],
    },
    {
      name: "Claude and GPT models",
      buckets: [
        { ...weekly, remaining_fraction: 0.5, reset_time: "1970-01-01T00:00:00Z" },
        { ...short, remaining_fraction: 1 },
        { id: "other", name: "Other Remaining", remaining_fraction: 1, disabled: true },
      ],
    },
  ]);
  expect(limitsOf(poolsOf(`A new version is there\n${printed}\n`))).toEqual([
    { name: "Weekly Limit, Gemini Models", percent: 26.6, resetsAt: Date.parse(reset_time) },
    { name: "Five Hour Limit, Gemini Models", percent: 100, reached: true },
    { name: "Weekly Limit, Claude and GPT models", percent: 50 },
    { name: "Five Hour Limit, Claude and GPT models", percent: 0 },
  ]);
});

test("an answer that is an error, or none, is not taken for an account without limits", () => {
  expect(() => poolsOf(JSON.stringify({ status: "ERROR", error: "Sign in first" }))).toThrow("Sign in first");
  expect(() => poolsOf("")).toThrow("did not say");
});

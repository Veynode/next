import type { ContentBlock, Goal, SessionUpdate } from "@veynode/protocol";
import { expect, test } from "bun:test";

import { goalAfter, goalIn, suggestionIn } from "./goal";

const update = (_meta: object) => ({ sessionUpdate: "session_info_update", _meta }) as SessionUpdate;
const said = (goal: object | null) => update({ jetbrains: { air: { goal } } });
const asked = (text: string): ContentBlock[] => [{ type: "text", text }];
const goal: Goal = { objective: "All tests pass", status: "active" };

test("a goal is there until it is reached or cleared", () => {
  expect(goalIn(said({ objective: "All tests pass", status: "active" }))).toEqual(goal);
  expect(goalIn(said({ objective: "x", status: "paused", tokensUsed: 9, timeUsedSeconds: 8 }))).toEqual({
    ...{ objective: "x", status: "paused", canPause: true, seconds: 8, tokens: 9 },
  });
  expect(goalIn(said({ objective: "x", status: "complete" }))).toBeNull();
  expect(goalIn(said(null))).toBeNull();
  expect(goalIn(update({ codex: {} }))).toBeUndefined();
});

test("Claude Code has reached its goal when the turn ends well, and has it still when it was stopped", () => {
  const after = (words: string, went: "well" | "stopped" | "failed" = "well", goesOn = false) =>
    goalAfter(goal, { asked: asked(words), went, goesOn });
  expect(after("/goal All tests pass")).toBeNull();
  expect(after("Go on")).toBeNull();
  expect(after("/goal All tests pass", "well", true)).toBeUndefined();
  expect(after("/goal")).toBeUndefined();
  expect(after("/compact")).toBeUndefined();
  expect(after("Go on", "stopped")).toMatchObject({ status: "paused" });
  expect(after("Go on", "failed")).toMatchObject({ status: "paused" });
  expect(goalAfter({ ...goal, canPause: true }, { asked: [], went: "well", goesOn: false })).toBeUndefined();
});

test("a suggestion is taken back with an empty list", () => {
  expect(suggestionIn(update({ promptSuggestions: { suggestions: [{ text: " add tests " }] } }))).toBe("add tests");
  expect(suggestionIn(update({ promptSuggestions: { suggestions: [] } }))).toBeNull();
  expect(suggestionIn(update({}))).toBeUndefined();
});

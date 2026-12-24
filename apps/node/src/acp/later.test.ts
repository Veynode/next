import { afterEach, beforeEach, expect, jest, test } from "bun:test";

import type { KeptLater } from "../store/session-store";
import { Later } from "./later";

const MINUTE = 60_000;
const START = Date.parse("2026-12-24T09:00:00Z");
/** What it did, and after how many minutes. */
let done: [what: string, minutes: number][];
const now = () => Math.round((Date.now() - START) / MINUTE);
const pass = (minutes: number) => jest.advanceTimersByTime(minutes * MINUTE);
const make = (kept: KeptLater = { prompts: [] }) =>
  new Later(kept, {
    onChange: () => {},
    onWait: () => {},
    onPrompts: (due) => void done.push([due.map(({ id }) => id).join(), now()]),
    onGoOn: () => void done.push(["goes on", now()]),
  });
const prompt = (id: string, minutes: number) => ({ id, content: [], at: START + minutes * MINUTE });

beforeEach(() => {
  done = [];
  jest.useFakeTimers({ now: START });
});
afterEach(() => {
  jest.useRealTimers();
});

test("each prompt goes at its time, and one that was taken back does not", () => {
  const later = make();
  for (const one of [prompt("b", 90), prompt("a", 5), prompt("c", 7)]) later.add(one);
  expect(later.prompts.map(({ id }) => id)).toEqual(["a", "c", "b"]);
  expect(later.take("c")).toMatchObject({ id: "c" });
  pass(120);
  expect(done).toEqual([
    ["a", 5],
    ["b", 90],
  ]);
  expect(later.prompts).toEqual([]);
});

test("what was missed goes together once the computer is back, whether it slept or the node was off", () => {
  const later = make();
  for (const one of [prompt("a", 5), prompt("b", 30)]) later.add(one);
  // A timer stands still meanwhile.
  jest.setSystemTime(START + 60 * MINUTE);
  pass(1);
  expect(done).toEqual([["a,b", 61]]);
  later.close();
  // The turn that ran ends after that.
  later.add(prompt("c", 70));
  pass(20);
  expect(done).toHaveLength(1);
  make(later.kept);
  pass(0);
  expect(done.at(-1)).toEqual(["c", 81]);
});

test("after a limit it goes on by itself three times, and what is written for before that waits as well", () => {
  const later = make();
  later.limited(START + 10 * MINUTE);
  expect(later.goesOnAt).toBeNull();
  later.add(prompt("a", 5));
  later.goOnAfter(START + 10 * MINUTE);
  pass(9);
  expect(done).toEqual([]);
  pass(2);
  expect(done).toEqual([
    ["goes on", 11],
    ["a", 11],
  ]);
  for (const minutes of [20, 30]) {
    later.limited(START + minutes * MINUTE);
    pass(10);
  }
  expect(done.slice(2).map(([what]) => what)).toEqual(["goes on", "goes on"]);
  later.limited(START + 60 * MINUTE);
  expect(later.goesOnAt).toBeNull();
});

test("it does not go on once the person said something else, nor over and over at a time that is past", () => {
  const later = make();
  later.goOnAfter(START + 10 * MINUTE);
  later.stay();
  pass(30);
  expect(done).toEqual([]);
  later.goOnAfter(START);
  expect(later.goesOnAt).toBeGreaterThan(Date.now());
});

test("the computer stays awake for what comes in the next hours, and not for days", () => {
  const later = make();
  later.goOnAfter(START + 3 * 24 * 60 * MINUTE);
  expect(later.isSoon).toBe(false);
  pass(3 * 24 * 60 - 60);
  expect(later.isSoon).toBe(true);
});

import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import type { SessionEntry } from "@veynode/protocol";

import { LiveLog } from "./live-log";
import { Log } from "./log";

beforeEach(() => void jest.useFakeTimers());
afterEach(() => void jest.useRealTimers());

const says = (text: string): SessionEntry => ({
  type: "update",
  update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text } },
});

test("what an agent says goes together, and what somebody waits for goes at once, in the order it came", () => {
  const log = new Log("/nowhere/events.jsonl");
  const sent: string[] = [];
  const live = new LiveLog(
    (id, entries) => void sent.push(`${id}: ${entries.map(({ seq, until }) => `${seq}-${until ?? seq}`).join(" ")}`),
    () => log,
  );
  const add = (entry: SessionEntry) => {
    const event = { seq: log.seq + 1, at: 0, ...entry };
    log.add(event);
    live.add("s", event);
  };
  for (const words of ["a", "b", "c"]) add(says(words));
  expect(sent).toEqual([]);
  jest.advanceTimersByTime(100);
  expect(sent).toEqual(["s: 1-3"]);

  add(says("d"));
  add({ type: "turn_end", stopReason: "end_turn" });
  expect(sent).toEqual(["s: 1-3", "s: 4-4 5-5"]);
  jest.advanceTimersByTime(100);
  expect(sent).toHaveLength(2);

  add(says("e"));
  live.forget("s");
  jest.advanceTimersByTime(100);
  expect(sent).toHaveLength(2);
});

test("what a session said last goes nowhere when it is gone by then", () => {
  const log = new Log("/nowhere/events.jsonl");
  const sent: string[] = [];
  let isThere = true;
  const live = new LiveLog(
    (id) => void sent.push(id),
    () => (isThere ? log : undefined),
  );
  live.add("s", { seq: 1, at: 0, ...says("a") });
  isThere = false;
  jest.advanceTimersByTime(100);
  expect(sent).toEqual([]);
});

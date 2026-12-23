import { afterEach, beforeEach, expect, jest, test } from "bun:test";

import { configured, type Draft, Drafts } from "./drafts";
import type { Sessions } from "./sessions";

beforeEach(() => void jest.useFakeTimers());
afterEach(() => void jest.useRealTimers());

const params = { agent: "a", cwd: "/w", config: { model: "x", mode: "plan" } };

test("a page that is back soon gets its draft once, and otherwise it ends", () => {
  const there = new Set(["1", "2", "3"]);
  const sessions = {
    isDraft: (id: string) => there.has(id),
    get: (id: string) => ({ session: { id } }),
    dropDraft: (id?: string) => void (id && there.delete(id)),
  } as unknown as Sessions;
  const drafts = new Drafts(sessions);

  // What was set meanwhile counts, in the order the page has it.
  const draft: Draft = configured({ id: "1", params }, { sessionId: "1", configId: "model", value: "y" });
  drafts.leave(draft);
  expect(drafts.take(params)).toBeUndefined();
  const now = { ...params, config: { mode: "plan", model: "y" } };
  expect(drafts.take(now)?.id).toBe("1");
  expect(drafts.take(now)).toBeUndefined();

  // Its first prompt comes over another connection: only for who has it, or while nobody does.
  expect([drafts.claim("1", undefined), drafts.claim("1", "1")]).toEqual([false, true]);
  drafts.leave({ id: "1", params: now });
  expect([drafts.claim("1", undefined), drafts.take(now)]).toEqual([true, undefined]);

  drafts.leave({ id: "2", params });
  drafts.leave({ id: "3", params });
  expect([...there]).toEqual(["1", "3"]);
  jest.advanceTimersByTime(61_000);
  expect([...there]).toEqual(["1"]);
  expect(drafts.take(params)).toBeUndefined();
});

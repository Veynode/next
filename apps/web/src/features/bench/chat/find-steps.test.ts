import { expect, test } from "bun:test"
import { emptyTimeline, type Timeline, type TimelineItem } from "@veynode/chat/log"

import { beginAt, lastSaid, outOfView, stepFrom } from "./find-steps"

const found = [4, 20, 57].map((seq) => ({ seq, at: 0 }))

test("begins with the last one the reader has come to, and with the newest above all of them", () => {
  expect(beginAt(found, 56)).toBe(1)
  expect(beginAt(found, 57)).toBe(2)
  expect(beginAt(found, 3)).toBe(2)
  expect(beginAt([], 3)).toBe(-1)
})

test("goes round at both ends", () => {
  expect(stepFrom(3, 2, 1)).toBe(0)
  expect(stepFrom(3, 0, -1)).toBe(2)
  expect(stepFrom(1, 0, 1)).toBe(0)
})

test("finds the nearest place that is out of view, also where the second of two columns begins higher", () => {
  const view = { top: 100, bottom: 500 }
  const at = (...tops: number[]) => tops.map((top) => ({ top, bottom: top + 20 }))
  expect(outOfView(at(-300, 40, 200, 490, 900), view, 1)).toBe(3)
  expect(outOfView(at(-300, 40, 200, 490, 900), view, -1)).toBe(1)
  expect(outOfView(at(900, 700), view, 1)).toBe(1)
  expect(outOfView(at(120, 300), view, 1)).toBeUndefined()
  expect(outOfView([{ top: 0, bottom: 0 }], view, -1)).toBeUndefined()
})

test("asks again when an answer is complete, and not for each of its words", () => {
  const text = (seq: number, said: string) =>
    ({ id: `t${seq}`, seq, kind: "text", messageId: null, text: said }) as const
  const call = { id: "c", seq: 9, kind: "tool" } as TimelineItem
  const log = (running: boolean, ...items: TimelineItem[]): Timeline => ({ ...emptyTimeline, running, items })
  const before = lastSaid(log(true, text(2, "a"), text(5, "b")))
  expect(lastSaid(log(true, text(2, "a"), text(5, "b c")))).toBe(before)
  const then = lastSaid(log(true, text(2, "a"), text(5, "b c"), call))
  expect(then).not.toBe(before)
  expect(lastSaid(log(false, text(2, "a"), text(5, "b c"), call))).toBe(then)
})

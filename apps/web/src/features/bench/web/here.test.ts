import { PAGE_RESTS_MS } from "@veynode/protocol"
import { afterEach, beforeEach, expect, jest, test } from "bun:test"
import { getDefaultStore } from "jotai"

import type { NodeStore } from "../../../data/node"
import { drawHere, pageHere, pagesHereAtom } from "./here"

beforeEach(() => void jest.useFakeTimers())
afterEach(() => void jest.useRealTimers())

const DRAWN = { width: 1, height: 1, scale: 1, corners: { left: false, right: false }, isTouched: false }
const isThere = (id: string) =>
  getDefaultStore()
    .get(pagesHereAtom)
    .some(({ tabId }) => tabId === id)
const later = async (ms: number) => {
  jest.advanceTimersByTime(ms)
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

test("a page in this window ends once nobody has looked at it for a while, and nothing goes on in it", async () => {
  const live = pageHere({} as NodeStore, "session", { id: "a", url: "https://a.test/" })
  let isInUse = true
  live.isInUse = async () => isInUse
  drawHere("a", DRAWN)
  await later(2 * PAGE_RESTS_MS)
  drawHere("a", undefined)
  await later(PAGE_RESTS_MS - 1)
  // Seen in between, so it begins anew.
  drawHere("a", DRAWN)
  drawHere("a", undefined)
  await later(PAGE_RESTS_MS - 1)
  expect(isThere("a")).toBe(true)
  await later(1)
  expect(isThere("a")).toBe(true)
  isInUse = false
  await later(PAGE_RESTS_MS)
  expect(isThere("a")).toBe(false)
})

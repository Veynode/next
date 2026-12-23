import { expect, test } from "bun:test"

import { newsSince, seenIn } from "./news"

const rows = (ids: string, news = ids) => [...ids].map((id) => ({ id, news: news.includes(id) }))

test("what came since is news, older rows that are loaded are not", () => {
  const seen = seenIn(rows("cde", "ce"))
  expect(newsSince(rows("cde", "ce"), seen)).toBe(0)
  expect(newsSince(rows("abcdefg", "abcefg"), seen)).toBe(2)
  // A step that was there asks something now.
  expect(newsSince(rows("cde", "cde"), seen)).toBe(1)
  expect(newsSince(rows("abc"), seenIn([]))).toBe(0)
  expect(newsSince(rows("xyz"), seen)).toBe(0)
})

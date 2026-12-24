import { expect, test } from "bun:test"

import { firstHeight, heightInTalk, MOST, TRIAL } from "./inline"

test("an App is as high as it says, up to a point, and one that fills its place or is far higher is not shown", () => {
  expect([198, 455.2, MOST, 600].map(heightInTalk)).toEqual([198, 456, MOST, MOST])
  expect([0, TRIAL, 859, 1985].map(heightInTalk)).toEqual([null, null, null, null])
})

test("a small App may grow until it had its result and its time, and any other gets its height at once", () => {
  const start = { said: 84, seen: true, hasResult: true, calls: false, ms: 400 }
  expect(firstHeight(start)).toBe("wait")
  expect(firstHeight({ ...start, said: 382 })).toBe(382)
  expect(firstHeight({ ...start, said: 883 })).toBeNull()
  expect(firstHeight({ ...start, ms: 60_000 })).toBeNull()
  expect(firstHeight({ ...start, ms: 60_000, hasResult: false })).toBe("wait")
  expect(firstHeight({ ...start, ms: 60_000, seen: false })).toBe("wait")
})

test("an App without a height waits to be seen, and one that asks its server for its answer", () => {
  const start = { said: undefined, seen: true, hasResult: true, calls: false, ms: 2000 }
  expect(firstHeight(start)).toBeNull()
  expect(firstHeight({ ...start, seen: false })).toBe("wait")
  expect(firstHeight({ ...start, said: 300, calls: true })).toBe("wait")
  expect(firstHeight({ ...start, said: 300, calls: true, ms: 4000 })).toBe(300)
})

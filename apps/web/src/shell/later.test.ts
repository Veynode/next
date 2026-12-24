import { afterEach, expect, jest, test } from "bun:test"

import { later, loadTheRest } from "./later"

const before = Object.getOwnPropertyDescriptor(globalThis, "document")
afterEach(() => {
  jest.useRealTimers()
  if (before) Object.defineProperty(globalThis, "document", before)
  else Reflect.deleteProperty(globalThis, "document")
})

test("the code of the other pages waits for what the first one shows, but not for ever", async () => {
  jest.useFakeTimers()
  let isWaiting = true
  const document = { querySelector: () => (isWaiting ? {} : null) }
  Object.defineProperty(globalThis, "document", { value: document, configurable: true })
  const load = jest.fn(async () => () => null)
  later(load, null)
  const pass = async (ms: number) => {
    for (let i = 0; i < ms; i += 100) {
      jest.advanceTimersByTime(100)
      await Promise.resolve()
    }
  }

  void loadTheRest()
  await pass(3000)
  expect(load).not.toHaveBeenCalled()
  isWaiting = false
  await pass(200)
  expect(load).toHaveBeenCalledTimes(1)

  isWaiting = true
  const other = jest.fn(async () => () => null)
  later(other, null)
  void loadTheRest()
  await pass(9000)
  expect(other).not.toHaveBeenCalled()
  await pass(2000)
  expect(other).toHaveBeenCalledTimes(1)
})

import { afterEach, beforeEach, expect, jest, test } from "bun:test"

import { DesktopStore } from "./desktop"
import { Disconnected } from "./link"

beforeEach(() => void jest.useFakeTimers())
afterEach(() => void jest.useRealTimers())

/** A page with a screen of a node that answers as `node.answer` says. */
function setup({ control = true } = {}) {
  const asked: [method: string, params: Record<string, unknown>][] = []
  const heard: unknown[] = []
  const node = { answer: (): Promise<unknown> => Promise.resolve({ display: "1" }) }
  const store = new DesktopStore(
    (method, params) => {
      asked.push([method, params])
      return (method === "desktop/open" ? node.answer() : Promise.resolve(null)) as Promise<never>
    },
    () => {},
  )
  const open = () =>
    store.open(
      { control },
      {
        opened: () => heard.push("opened"),
        paused: () => heard.push("paused"),
        closed: (end) => heard.push(end),
        hear: () => {},
      },
    )
  const screen = open()
  const channel = asked[0]![1].channel as number
  const opens = () => asked.filter(([method]) => method === "desktop/open").length
  /** So much time passes, and what was asked is answered. */
  const pass = async (ms: number) => {
    jest.advanceTimersByTime(ms)
    for (let i = 0; i < 5; i++) await Promise.resolve()
  }
  return { store, screen, open, node, asked, heard, opens, channel, pass }
}

test("a screen whose stream ends goes on: on its channel, with its display", async () => {
  const { store, screen, asked, heard, channel, pass } = setup()
  await pass(0)
  screen.shown()
  await pass(3000)
  asked.length = 0
  store.ended(channel, false)
  await pass(250)
  expect(asked).toEqual([["desktop/open", { channel, control: true, display: "1" }]])
  expect(heard).toEqual(["opened", "paused", "opened"])
})

test("it goes on while each stream shows something for a while, and is over after some that did not", async () => {
  const { store, screen, asked, heard, opens, channel, pass } = setup()
  await pass(0)
  const lasts = async (ms: number, isShown = true) => {
    if (isShown) screen.shown()
    await pass(ms)
    store.ended(channel, false)
    await pass(4000)
  }
  for (let i = 0; i < 20; i++) await lasts(3000)
  expect(opens()).toBe(21)
  for (let i = 0; i < 2; i++) await lasts(500)
  expect(opens()).toBe(23)
  await lasts(3500, false)
  expect(opens()).toBe(24)
  await lasts(3500, false)
  expect(opens()).toBe(24)
  expect(heard.at(-1)).toEqual({ error: "The screen is not shared any more" })
  expect(asked.at(-1)).toEqual(["channel/close", { channel }])
})

test("a page does not take back the control, and one that only watches goes on with the display that was chosen", async () => {
  const [one, other] = [setup(), setup({ control: false })]
  for (const { store, channel, pass } of [one, other]) {
    await pass(0)
    store.ended(channel, true)
    await pass(60_000)
  }
  expect(one.heard).toEqual(["opened", { taken: true }])
  expect(one.opens()).toBe(1)
  expect(other.heard).toEqual(["opened", "paused", "opened"])
})

test("a computer that cannot show its screen says why: at once, and after a pause when it was asked some times", async () => {
  const { store, open, node, heard, opens, channel, pass } = setup()
  await pass(0)
  node.answer = () => Promise.reject(new Error("No permission to record"))
  store.ended(channel, false)
  for (let i = 0; i < 9; i++) await pass(4000)
  expect(heard).toEqual(["opened", ...Array(4).fill("paused"), { error: "No permission to record" }])
  expect(opens()).toBe(5)
  open()
  await pass(0)
  expect(opens()).toBe(6)
  expect(heard.at(-1)).toEqual({ error: "No permission to record" })
})

test("a lost connection is no error, and a page that has gone asks for nothing more", async () => {
  const { store, screen, node, heard, opens, channel, pass } = setup()
  await pass(0)
  node.answer = () => Promise.reject(new Disconnected())
  store.ended(channel, false)
  await pass(60_000)
  expect(heard).toEqual(["opened", "paused"])
  expect(opens()).toBe(2)
  store.ended(channel, false)
  screen.close()
  await pass(60_000)
  expect(opens()).toBe(2)
})

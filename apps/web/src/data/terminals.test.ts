import { expect, test } from "bun:test"
import { packOutput } from "@veynode/protocol"

import { Disconnected } from "./link"
import { TerminalStore } from "./terminals"

function setup() {
  const asked: [method: string, params: Record<string, unknown>][] = []
  const store = new TerminalStore(
    async (method, params) => {
      asked.push([method, params])
      return null as never
    },
    () => {},
  )
  const shown: string[] = []
  const terminal = store.get("s", "t")
  terminal.screen = {
    show: ({ bytes }) => shown.push(new TextDecoder().decode(bytes)),
    fit: () => {},
    themeChanged: () => {},
    end: () => shown.push("(end)"),
  }
  const print = (channel: number, position: number, bytes: Uint8Array) =>
    store.hear(channel, packOutput({ position, cols: 80, rows: 24, answers: true, bytes }))
  return { store, terminal, asked, shown, print }
}
const bytes = (text: string) => new TextEncoder().encode(text)

test("after a lost connection it goes on where it was, and hears nothing of the channel before", async () => {
  const { store, terminal, asked, shown, print } = setup()
  await terminal.open({ cols: 80, rows: 24 })
  expect(asked).toEqual([["terminal/open", { sessionId: "s", tabId: "t", channel: 1, after: 0, cols: 80, rows: 24 }]])
  print(1, 5003, bytes("one"))
  terminal.resize({ cols: 90, rows: 30 })
  store.online()
  expect(asked.at(-1)).toEqual([
    "terminal/open",
    { sessionId: "s", tabId: "t", channel: 2, after: 5003, cols: 90, rows: 30 },
  ])
  print(1, 5006, bytes("old"))
  print(2, 5006, bytes("two"))
  expect(shown).toEqual(["one", "two"])
  // Nobody looks at it any more: the next connection does not open it.
  terminal.close()
  const before = asked.length
  store.online()
  expect(asked).toHaveLength(before)
})

test("one that is opened without a connection is opened by the next one, and what the node refuses is told", async () => {
  const asked: string[] = []
  let answer: () => Promise<never> = () => Promise.reject(new Disconnected())
  const store = new TerminalStore(
    (method) => {
      asked.push(method)
      return answer()
    },
    () => {},
  )
  const terminal = store.get("s", "t")
  const fitted: number[] = []
  terminal.screen = {
    show: () => {},
    fit: ({ rows }) => void fitted.push(rows),
    themeChanged: () => {},
    end: () => {},
  }
  await terminal.open({ cols: 80, rows: 24 })
  terminal.resize({ cols: 80, rows: 21 })
  await Bun.sleep(0)
  expect(fitted).toEqual([24, 21])
  answer = () => Promise.reject(new Error("There is no such terminal"))
  store.online()
  expect(asked).toEqual(["terminal/open", "terminal/resize", "terminal/open"])
  await expect(terminal.open({ cols: 80, rows: 24 })).rejects.toThrow("no such terminal")
})

test("the node hears how much is dealt with, and a terminal goes with its tab", async () => {
  const { store, terminal, asked, shown, print } = setup()
  await terminal.open({ cols: 80, rows: 24 })
  print(1, 40_000, new Uint8Array(40_000))
  expect(asked).toHaveLength(1)
  print(1, 80_000, new Uint8Array(40_000))
  expect(asked.at(-1)).toEqual(["channel/ack", { channel: 1, bytes: 80_000 }])
  store.keep("other", [])
  store.keep("s", [{ id: "t" }])
  expect(shown).not.toContain("(end)")
  store.keep("s", [])
  expect(shown.at(-1)).toBe("(end)")
  expect(store.get("s", "t")).not.toBe(terminal)
})

test("only the few that were left last keep what they drew, and none that a page is about to show is let go", async () => {
  const { store } = setup()
  const ended: string[] = []
  const show = async (id: string) => {
    const terminal = store.get("s", id)
    terminal.screen ??= { show: () => {}, fit: () => {}, themeChanged: () => {}, end: () => void ended.push(id) }
    await terminal.open({ cols: 80, rows: 24 })
    return terminal
  }
  const all = await Promise.all(["a", "b", "c", "d", "e"].map(show))
  // Covered by another page, not left.
  for (const one of all) one.close()
  expect(ended).toEqual([])
  for (const one of all.slice(0, 3)) one.leave()
  expect(ended).toEqual([])
  // The next page is drawn before this one is taken away.
  expect(store.get("s", "a")).toBe(all[0]!)
  all[3]!.leave()
  expect(ended).toEqual([])
  all[4]!.leave()
  expect(ended).toEqual(["b"])
  expect(store.get("s", "b")).not.toBe(all[1]!)
  // One that is gone is not kept for being left once more.
  all[1]!.leave()
  expect(ended).toEqual(["b"])
})

test("a terminal whose tab goes to another session is that one's, and goes on where it was", async () => {
  const { store, terminal, asked, shown, print } = setup()
  await terminal.open({ cols: 80, rows: 24 })
  print(1, 5003, bytes("one"))
  store.adopt("global", [{ id: "t" }])
  store.keep("s", [])
  expect(store.get("global", "t")).toBe(terminal)
  await terminal.open({ cols: 80, rows: 24 })
  expect(asked.at(-1)).toMatchObject(["terminal/open", { sessionId: "global", tabId: "t", after: 5003 }])
  expect(shown).toEqual(["one"])
  store.keep("global", [])
  expect(shown).toEqual(["one", "(end)"])
})

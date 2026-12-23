import { afterEach, beforeEach, expect, jest, test } from "bun:test"
import { nothingUnsent } from "@veynode/chat/log"

import { type Box, keepUnsent, wouldLoseUnsent } from "./kept-unsent"
import { unsent } from "./unsent"

const DAY = 24 * 60 * 60 * 1000
const file = { name: "a.txt", size: 1, content: { type: "file" as const, name: "a.txt", data: "YQ==" } }

let kept: Map<string, unknown>
let written: string[]
let isFull: (key: string) => boolean
let ends: (() => void)[]
/** What the other tabs were told, and how one of them tells this one. */
let told: string[]
let tellHere: (chats: string[]) => void
const box: Box = {
  all: async () => [...structuredClone(kept)],
  read: async (keys) => keys.map((key) => structuredClone(kept.get(key))),
  async change(values) {
    if (values.some(([key]) => isFull(key))) throw new Error("QuotaExceededError")
    for (const [key, value] of values) {
      if (value === undefined) kept.delete(key)
      else kept.set(key, structuredClone(value))
    }
    written.push(...values.flatMap(([key, value]) => (value === undefined ? [] : [key])))
  },
  empty: async () => kept.clear(),
  tell: (chats) => void told.push(...chats),
  hear(listener) {
    tellHere = listener
    return () => {}
  },
}

/** Everything in memory is gone, and a page is loaded. */
async function reload(now?: () => number): Promise<void> {
  for (const end of ends.splice(0)) end()
  unsent.clear()
  told = []
  ends.push(await keepUnsent(box, now))
}

async function settle(): Promise<void> {
  jest.advanceTimersByTime(1000)
  for (let i = 0; i < 50; i++) await Promise.resolve()
}

beforeEach(() => {
  jest.useFakeTimers()
  kept = new Map()
  written = []
  isFull = () => false
  ends = []
})
afterEach(() => {
  for (const end of ends) end()
  unsent.clear()
  jest.useRealTimers()
})

test("words and files are there again in a page that is loaded again, until they are sent", async () => {
  await reload()
  unsent.change("a", (now) => ({ ...now, text: "for a", attached: [file] }))
  expect(wouldLoseUnsent()).toBe(true)
  await settle()
  expect(wouldLoseUnsent()).toBe(false)
  await reload()
  expect(unsent.of("a")).toEqual({ ...nothingUnsent, text: "for a", attached: [file] })
  expect(wouldLoseUnsent()).toBe(false)
  unsent.drop("a")
  await settle()
  expect(kept.size).toBe(0)
  await reload()
  expect(unsent.of("a")).toBe(nothingUnsent)
})

test("the files are not written again with every word", async () => {
  await reload()
  unsent.change("a", (now) => ({ ...now, attached: [file] }))
  await settle()
  unsent.change("a", (now) => ({ ...now, text: "more" }))
  await settle()
  expect(written).toEqual(["words a", "files a", "words a"])
  unsent.change("a", (now) => ({ ...now, attached: [] }))
  await settle()
  await reload()
  expect(unsent.of("a")).toEqual({ ...nothingUnsent, text: "more" })
})

test("what was written while it was read is newer", async () => {
  kept.set("words a", { text: "old", at: Date.now() })
  const reading = reload()
  unsent.change("a", (now) => ({ ...now, text: "new" }))
  await reading
  expect(unsent.of("a").text).toBe("new")
  await settle()
  expect(kept.get("words a")).toMatchObject({ text: "new" })
})

test("what was not sent for a month is forgotten, and what cannot be read", async () => {
  kept.set("words old", { text: "old", at: 0 })
  kept.set("files old", [file])
  kept.set("words strange", "of another version")
  kept.set("words young", { text: "young", at: 20 * DAY })
  kept.set("files young", [{ name: "b" }, file])
  await reload(() => 40 * DAY)
  expect([...unsent.all().keys()]).toEqual(["young"])
  expect(unsent.of("young").attached).toEqual([file])
  expect([...kept.keys()]).toEqual(["words young", "files young"])
})

test("one that was sent while storage was full does not come back", async () => {
  await reload()
  unsent.change("a", (now) => ({ ...now, text: "sent" }))
  await settle()
  isFull = () => true
  unsent.drop("a")
  await settle()
  isFull = () => false
  unsent.change("b", (now) => ({ ...now, text: "next" }))
  await settle()
  expect([...kept.keys()]).toEqual(["words b"])
})

test("one that is too large keeps no other out", async () => {
  await reload()
  isFull = (key) => key === "files a"
  unsent.change("a", (now) => ({ ...now, text: "for a", attached: [file] }))
  unsent.change("b", (now) => ({ ...now, text: "for b" }))
  await settle()
  expect([...kept.keys()]).toEqual(["words b"])
  expect(wouldLoseUnsent()).toBe(true)
})

test("another tab has the same, unless something newer was written here", async () => {
  await reload()
  unsent.change("a", (now) => ({ ...now, text: "from here" }))
  await settle()
  expect(told).toEqual(["a"])
  kept.set("words a", { text: "from there", at: Date.now() })
  tellHere(["a"])
  await settle()
  expect(unsent.of("a").text).toBe("from there")
  // It was sent there, but the person goes on writing here.
  kept.delete("words a")
  unsent.change("a", (now) => ({ ...now, text: "newer" }))
  tellHere(["a"])
  await settle()
  expect([unsent.of("a").text, kept.get("words a")]).toMatchObject(["newer", { text: "newer" }])
  // Nothing was sent back and forth.
  expect(told).toEqual(["a", "a"])
  kept.delete("words a")
  tellHere(["a"])
  await settle()
  expect([unsent.of("a"), kept.size]).toEqual([nothingUnsent, 0])
})

test("nothing is left for who uses this browser next, also of what this page does not know", async () => {
  await reload()
  kept.set("words of another tab", { text: "secret", at: Date.now() })
  unsent.clear()
  await settle()
  expect(kept.size).toBe(0)
})

test("a message on its way is there again in a page that is loaded before it has arrived", async () => {
  await reload()
  const sent = { text: "sent", attached: [file] }
  unsent.change("a", () => ({ ...nothingUnsent, sending: [sent] }))
  unsent.change("a", (now) => ({ ...now, text: "next" }))
  await settle()
  expect(wouldLoseUnsent()).toBe(true)
  await reload()
  expect(unsent.of("a")).toEqual({ ...nothingUnsent, text: "sent\nnext", attached: [file] })
  unsent.change("a", (now) => ({ ...now, text: "next", attached: [], sending: [sent] }))
  unsent.change("a", (now) => ({ ...now, sending: [] }))
  await settle()
  await reload()
  expect(unsent.of("a").text).toBe("next")
})

import { afterEach, beforeEach, expect, jest, test } from "bun:test"
import { haveRead, haveSent, nothingUnsent } from "@veynode/chat/log"

import { type Box, filesKey, idOf, keepUnsent, wordsKey, wouldLoseUnsent } from "./kept-unsent"
import { unsent } from "./unsent"

const DAY = 24 * 60 * 60 * 1000
const reading = { name: "photo.jpg", giveUp: () => {} }
const file = { name: "a.txt", size: 1, content: { type: "file" as const, name: "a.txt", data: "YQ==" } }

let kept: Map<string, unknown>
let written: string[]
let isFull: (key: string) => boolean
let ends: (() => void)[]
/** What the other tabs were told, and how one of them tells this one. */
let told: string[]
let tellHere: (chats: string[]) => void
/** While something is read. */
let reads: () => Promise<void>
const box: Box = {
  tab: "",
  isOpen: async (tab) => tab === box.tab || tab === "still there",
  async all() {
    const all = [...structuredClone(kept)]
    await reads()
    return all
  },
  async read(chat) {
    const both = [wordsKey(chat), filesKey(chat)].map((key) => structuredClone(kept.get(key)))
    await reads()
    return both
  },
  async change(chat, known, { words, files, going }) {
    if (idOf(kept.get(wordsKey(chat))) !== known) return false
    const puts: [string, unknown][] = []
    if (words) puts.push([wordsKey(chat), words])
    if (files) puts.push([filesKey(chat), files])
    if (going?.[1]) puts.push([going[0], going[1]])
    if (puts.some(([key]) => isFull(key))) throw new Error("QuotaExceededError")
    if (words === null) for (const key of [wordsKey(chat), filesKey(chat)]) kept.delete(key)
    if (going?.[1] === null) kept.delete(going[0])
    for (const [key, value] of puts) {
      kept.set(key, structuredClone(value))
      written.push(key)
    }
    return true
  },
  empty: async () => kept.clear(),
  tell: (chats) => void told.push(...chats),
  hear(listener) {
    tellHere = listener
    return () => {}
  },
}
/** Another tab has this for a chat now. */
function there(chat: string, text: string, files: unknown[] = []): void {
  if (text || files.length > 0) {
    kept.set(wordsKey(chat), { text, at: Date.now(), id: `there ${Math.random()}` })
    kept.set(filesKey(chat), files)
  } else for (const key of [wordsKey(chat), filesKey(chat)]) kept.delete(key)
  tellHere([chat])
}

/** Everything in memory is gone, and a page is loaded. */
async function reload(now?: () => number): Promise<void> {
  for (const end of ends.splice(0)) end()
  unsent.clear()
  told = []
  box.tab = `tab ${Math.random()}`.replace(" ", "-")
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
  reads = async () => {}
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

test("what was written while it was read comes behind it", async () => {
  kept.set("words a", { text: "old", at: Date.now() })
  kept.set("files a", [file])
  const reading = reload()
  unsent.change("a", (now) => ({ ...now, text: "new" }))
  await reading
  expect(unsent.of("a")).toEqual({ ...nothingUnsent, text: "old\nnew", attached: [file] })
  await settle()
  expect(kept.get("words a")).toMatchObject({ text: "old\nnew" })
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

test("files that are too large keep no words out, neither theirs nor those of another chat", async () => {
  await reload()
  isFull = (key) => key === "files a"
  unsent.change("a", (now) => ({ ...now, text: "for a", attached: [file] }))
  unsent.change("b", (now) => ({ ...now, text: "for b" }))
  await settle()
  expect([...kept.keys()]).toEqual(["words a", "words b"])
  expect(wouldLoseUnsent()).toBe(true)
  unsent.drop("a")
  await settle()
  expect([...kept.keys()]).toEqual(["words b"])
})

test("words that another tab changes are not mixed with those here, where a photo had no room", async () => {
  await reload()
  isFull = (key) => key === "files a"
  unsent.change("a", (now) => ({ ...now, text: "Fix header", attached: [file] }))
  await settle()
  for (const text of ["Fix heade", "Fix head"]) {
    there("a", text)
    await settle()
    expect(unsent.of("a")).toEqual({ ...nothingUnsent, text, attached: [file] })
  }
  // It was sent there.
  there("a", "")
  await settle()
  expect(unsent.of("a")).toEqual({ ...nothingUnsent, attached: [file] })
  isFull = () => false
  unsent.change("a", (now) => ({ ...now, text: "And this" }))
  await settle()
  expect(kept.get("files a")).toEqual([file])
  expect(wouldLoseUnsent()).toBe(false)
})

test("what another tab does while everything is read is not missed", async () => {
  kept.set("words a", { text: "sent there", at: Date.now() })
  let go = () => {}
  reads = () => new Promise((resolve) => (go = resolve))
  const loading = reload()
  await settle()
  reads = async () => {}
  there("a", "")
  go()
  await loading
  await settle()
  expect([kept.size, unsent.all().size]).toEqual([0, 0])
})

test("another tab has the same, and none takes away what was written in the other", async () => {
  await reload()
  unsent.change("a", (now) => ({ ...now, text: "from here" }))
  await settle()
  expect(told).toEqual(["a"])
  there("a", "from there")
  await settle()
  expect(unsent.of("a").text).toBe("from there")
  // Nothing was sent back and forth.
  expect(told).toEqual(["a"])
  // Both write before they hear of each other.
  unsent.change("a", (now) => ({ ...now, text: "newer", reading: [reading] }))
  there("a", "other", [file])
  await settle()
  expect(unsent.of("a")).toEqual({ ...nothingUnsent, text: "other\nnewer", attached: [file], reading: [reading] })
  expect(kept.get("words a")).toMatchObject({ text: "other\nnewer" })
  unsent.change("a", (now) => ({ ...now, reading: [] }))
  await settle()
  there("a", "")
  await settle()
  expect([unsent.of("a"), kept.size]).toEqual([nothingUnsent, 0])
})

test("a message that arrives takes nothing with it that was written in another tab meanwhile", async () => {
  await reload()
  const sent = { text: "sent", attached: [] }
  unsent.change("a", (now) => ({ ...now, text: "sent" }))
  await settle()
  unsent.change("a", () => ({ ...nothingUnsent, sending: [sent] }))
  await settle()
  // Nor is it a draft there, to be sent once more.
  expect(kept.has("words a")).toBe(false)
  expect(told).toEqual(["a", "a"])
  there("a", "the next one", [file])
  await settle()
  unsent.change("a", (now) => haveSent(now, sent, true))
  await settle()
  expect(unsent.of("a")).toEqual({ ...nothingUnsent, text: "the next one", attached: [file] })
  expect(kept.get("words a")).toMatchObject({ text: "the next one" })
})

test("nor does the first message of a chat", async () => {
  await reload()
  unsent.change("new", (now) => ({ ...now, text: "first task" }))
  await settle()
  unsent.change("new", (now) => ({ ...now, starting: true }))
  await settle()
  expect(kept.has("words new")).toBe(false)
  there("new", "second task", [file])
  await settle()
  expect(unsent.of("new").text).toBe("first task")
  unsent.drop("new")
  await settle()
  expect(unsent.of("new")).toEqual({ ...nothingUnsent, text: "second task", attached: [file] })
  expect(kept.get("words new")).toMatchObject({ text: "second task" })
})

test("nothing is left for who uses this browser next, also of what this page does not know", async () => {
  await reload()
  kept.set("words of another tab", { text: "secret", at: Date.now() })
  const sent = { text: "on its way", attached: [] }
  unsent.change("a", () => ({ ...nothingUnsent, sending: [sent], reading: [reading] }))
  unsent.clear()
  // Signing out ends the connection, and a photo is made smaller only now.
  unsent.change("a", (now) => haveSent(now, sent, false))
  unsent.change("a", (now) => haveRead(now, reading, [file]))
  await settle()
  expect([kept.size, unsent.all().size]).toEqual([0, 0])
  // Before it was read.
  kept.set("words a", { text: "secret", at: Date.now() })
  const loading = reload()
  unsent.clear()
  await loading
  await settle()
  expect([kept.size, unsent.all().size]).toEqual([0, 0])
  // While what another tab wrote is read.
  let go = () => {}
  reads = () => new Promise((resolve) => (go = resolve))
  there("a", "secret")
  await settle()
  unsent.clear()
  go()
  await settle()
  expect([kept.size, unsent.all().size]).toEqual([0, 0])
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
  expect([...kept.keys()]).toEqual(["words a", "files a"])
  unsent.change("a", (now) => ({ ...now, text: "next", attached: [], sending: [sent] }))
  await settle()
  unsent.change("a", (now) => ({ ...now, sending: [] }))
  await settle()
  await reload()
  expect(unsent.of("a").text).toBe("next")
  // The tab that sends one is still there, and tells when it does not arrive.
  kept.set("going there", { chat: "a", tab: "still there", at: Date.now(), ...sent })
  await reload()
  expect(unsent.of("a").text).toBe("next")
})

import { nothingUnsent, sendingBack, type Unsent } from "@veynode/chat/log"
import { clear, createStore, entries, getMany, promisifyRequest, type UseStore } from "idb-keyval"

import { HOSTED } from "./hosted"
import { unsent } from "./unsent"

/** Where what is not sent is kept, under keys that are strings. All tabs of this browser have the same. */
export type Box = {
  all(): Promise<[string, unknown][]>
  read(keys: string[]): Promise<unknown[]>
  /** All of these or none. One without a value goes. */
  change(values: [key: string, value: unknown][]): Promise<void>
  empty(): Promise<void>
  /** Tells the other tabs which chats have something else now, and hears it from them. */
  tell(chats: string[]): void
  hear(listener: (chats: string[]) => void): () => void
}

/** Not with every key that is pressed. */
const SETTLE_MS = 300
/** What nobody has sent for so long is not wanted any more, or its chat is gone. */
const MOST_MS = 30 * 24 * 60 * 60 * 1000

/** Apart from the files, which may be some MB, and stay as they are while the person writes. */
const wordsKey = (chat: string) => `words ${chat}`
const filesKey = (chat: string) => `files ${chat}`
const keysOf = (chat: string) => [wordsKey(chat), filesKey(chat)]
type Words = { text: string; at: number }

/** IndexedDB, not `localStorage`: there is room for photos. */
function browserBox(): Box {
  const name = HOSTED ? "veynode-next-unsent" : "veynode-unsent"
  let opened: UseStore | undefined
  const store = () => (opened ??= createStore(name, "unsent"))
  const tabs = new BroadcastChannel(name)
  return {
    all: async () => await entries<string, unknown>(store()),
    read: (keys) => getMany(keys, store()),
    change: (values) =>
      store()("readwrite", (box) => {
        for (const [key, value] of values) {
          if (value === undefined) box.delete(key)
          else box.put(value, key)
        }
        return promisifyRequest(box.transaction)
      }),
    empty: () => clear(store()),
    tell: (chats) => tabs.postMessage(chats),
    hear(listener) {
      tabs.onmessage = ({ data }) => listener(data as string[])
      return () => tabs.close()
    },
  }
}

/** What there is of each chat that is certain to be kept. */
const kept = new Map<string, Unsent>()

/** Whether a page that is loaded again would not have all of it: some was only just written, or storage is off. */
export const wouldLoseUnsent = (): boolean =>
  [...unsent.all()].some(
    ([chat, now]) => now.starting || now.reading + now.sending.length > 0 || kept.get(chat) !== now,
  )

/**
 * Brings back what was written and not sent when this browser's page was last there, and keeps it from now on: iOS ends
 * a page that is out of sight whenever it wants the memory, and says nothing. A chat has the same in every tab.
 */
export async function keepUnsent(box: Box = browserBox(), now = Date.now): Promise<() => void> {
  kept.clear()
  const before = new Map<string, Unsent>()
  try {
    const found = new Map(await box.all())
    const old: string[] = []
    for (const [key, words] of found) {
      if (!key.startsWith("words ")) continue
      const chat = key.slice("words ".length)
      const read = readUnsent(words, found.get(filesKey(chat)))
      if (!read || now() - (words as Words).at > MOST_MS) old.push(...keysOf(chat))
      else before.set(chat, read)
    }
    if (old.length > 0) await box.change(old.map((key) => [key, undefined]))
  } catch {
    // Storage is off. Then it is there until the page goes, as before.
    return () => {}
  }
  for (const [chat, words] of before) {
    kept.set(chat, words)
    // What the person wrote while it was read is newer.
    unsent.change(chat, (is) => (is.text || is.attached.length + is.reading > 0 ? is : words))
  }

  /** One after the other, so `kept` is always what storage has. */
  let last: Promise<unknown> = Promise.resolve()
  const next = (work: () => Promise<unknown>) => (last = last.then(work).catch(() => undefined))

  let timer: ReturnType<typeof setTimeout> | undefined
  const keep = () => {
    clearTimeout(timer)
    timer = undefined
    void next(async () => {
      const all = unsent.all()
      const changed: string[] = []
      // First what goes: there may be no room for the others before.
      for (const chat of new Set([...[...kept.keys()].filter((one) => !all.has(one)), ...all.keys()])) {
        const [was, is] = [kept.get(chat), all.get(chat)]
        if (was === is) continue
        const values = changesOf(chat, was, is, now())
        try {
          // Each by itself: one that is too large keeps no other out.
          if (values.length > 0) await box.change(values)
        } catch {
          // It is full. The next change tries this one again.
          continue
        }
        if (is) kept.set(chat, is)
        else kept.delete(chat)
        if (values.length > 0) changed.push(chat)
      }
      if (changed.length > 0) box.tell(changed)
    })
  }
  /** Another tab has written or sent something. */
  const follow = async (chats: string[]) => {
    for (const chat of chats) {
      const found = readUnsent(...((await box.read(keysOf(chat))) as [unknown, unknown]))
      const is = unsent.all().get(chat)
      // What was written here since is newer, and is kept next.
      if (is !== kept.get(chat) || is?.starting || is?.sending.length) continue
      if (found) kept.set(chat, found)
      else kept.delete(chat)
      unsent.change(chat, () => found ?? nothingUnsent)
    }
  }
  const ends = [
    unsent.follow(() => (timer ??= setTimeout(keep, SETTLE_MS))),
    unsent.onClear(() => void next(() => box.empty().then(() => kept.clear()))),
    box.hear((chats) => void next(() => follow(chats))),
  ]
  // The last moment at which a page on a phone is sure to run.
  const onHidden = () => document.hidden && keep()
  globalThis.document?.addEventListener("visibilitychange", onHidden)
  keep()
  return () => {
    for (const end of ends) end()
    clearTimeout(timer)
    globalThis.document?.removeEventListener("visibilitychange", onHidden)
  }
}

/** What is another one in storage. A message on its way is not sent yet: only a page that is still there will know. */
function changesOf(chat: string, was: Unsent | undefined, is: Unsent | undefined, at: number): [string, unknown][] {
  const [before, after] = [was && sendingBack(was), is && sendingBack(is)]
  if (!after || (after.text === "" && after.attached.length === 0))
    return before ? keysOf(chat).map((key) => [key, undefined]) : []
  const isSame = before?.text === after.text
  const hasSame =
    (before?.attached ?? []).length === after.attached.length &&
    after.attached.every((one, i) => one === before?.attached[i])
  return [
    ...(isSame && hasSame ? [] : [[wordsKey(chat), { text: after.text, at }] as [string, unknown]]),
    ...(hasSame ? [] : [[filesKey(chat), after.attached] as [string, unknown]]),
  ]
}

const KINDS = ["text", "image", "file", "path"]

/** It may be from another version of Veynode, before this one or after it. */
function readUnsent(words: unknown, files: unknown): Unsent | undefined {
  const { text, at } = (words ?? {}) as Partial<Words>
  if (typeof text !== "string" || typeof at !== "number") return undefined
  const attached = (Array.isArray(files) ? (files as Unsent["attached"]) : []).filter(
    (one) => typeof one?.name === "string" && typeof one.size === "number" && KINDS.includes(one.content?.type),
  )
  return text || attached.length > 0 ? { ...nothingUnsent, text, attached } : undefined
}

import type { Unsent } from "@veynode/chat/log"
import { createStore, delMany, entries, setMany, type UseStore } from "idb-keyval"

import { HOSTED } from "./hosted"
import { unsent } from "./unsent"

/** Where what is not sent is kept, under keys that are strings. */
export type Box = {
  all(): Promise<[string, unknown][]>
  change(set: [string, unknown][], remove: string[]): Promise<void>
}

/** Not with every key that is pressed. */
const SETTLE_MS = 300
/** What nobody has sent for so long is not wanted any more, or its chat is gone. */
const MOST_MS = 30 * 24 * 60 * 60 * 1000

/** Apart from the files, which may be some MB, and stay as they are while the person writes. */
const wordsKey = (chat: string) => `words ${chat}`
const filesKey = (chat: string) => `files ${chat}`
type Words = { text: string; at: number }

/** IndexedDB, not `localStorage`: there is room for photos. */
function browserBox(): Box {
  let opened: UseStore | undefined
  const store = () => (opened ??= createStore(HOSTED ? "veynode-next-unsent" : "veynode-unsent", "unsent"))
  return {
    all: async () => await entries<string, unknown>(store()),
    async change(set, remove) {
      if (set.length > 0) await setMany(set, store())
      if (remove.length > 0) await delMany(remove, store())
    },
  }
}

/** What there is of each chat that is certain to be kept. */
let kept: ReadonlyMap<string, Unsent> = new Map()

/** Whether a page that is loaded again would not have all of it: some was only just written, or storage is off. */
export const wouldLoseUnsent = (): boolean =>
  [...unsent.all()].some(([chat, now]) => now.starting || kept.get(chat) !== now)

/**
 * Brings back what was written and not sent when this browser's page was last there, and keeps it from now on: iOS ends
 * a page that is out of sight whenever it wants the memory, and says nothing.
 */
export async function keepUnsent(box: Box = browserBox(), now = Date.now): Promise<() => void> {
  const before = new Map<string, Unsent>()
  try {
    const found = new Map(await box.all())
    const old: string[] = []
    for (const [key, words] of found) {
      if (!key.startsWith("words ")) continue
      const chat = key.slice("words ".length)
      const read = readUnsent(words, found.get(filesKey(chat)))
      if (!read || now() - (words as Words).at > MOST_MS) old.push(wordsKey(chat), filesKey(chat))
      else before.set(chat, read)
    }
    if (old.length > 0) await box.change([], old)
  } catch {
    // Storage is off. Then it is there until the page goes, as before.
    return () => {}
  }
  // What the person wrote while it was read is newer.
  for (const [chat, words] of before) unsent.change(chat, (is) => (is.text || is.attached.length > 0 ? is : words))
  /** What storage was told last, which it may still be at. */
  let told: ReadonlyMap<string, Unsent> = before
  kept = before

  let timer: ReturnType<typeof setTimeout> | undefined
  const keep = async () => {
    clearTimeout(timer)
    timer = undefined
    const all = unsent.all()
    const set: [string, unknown][] = []
    const remove: string[] = []
    for (const [chat, { text, attached }] of all) {
      const last = told.get(chat)
      if (last?.text !== text || last.attached !== attached) set.push([wordsKey(chat), { text, at: now() }])
      if (last ? last.attached !== attached : attached.length > 0) set.push([filesKey(chat), attached])
    }
    for (const chat of told.keys()) if (!all.has(chat)) remove.push(wordsKey(chat), filesKey(chat))
    told = all
    if (set.length + remove.length === 0) return
    try {
      await box.change(set, remove)
      kept = all
    } catch {
      // It is full. The next change tries this one again.
      told = kept
    }
  }
  const stop = unsent.follow(() => (timer ??= setTimeout(() => void keep(), SETTLE_MS)))
  // The last moment at which a page on a phone is sure to run.
  const onHidden = () => document.hidden && void keep()
  globalThis.document?.addEventListener("visibilitychange", onHidden)
  void keep()
  return () => {
    stop()
    clearTimeout(timer)
    globalThis.document?.removeEventListener("visibilitychange", onHidden)
  }
}

const KINDS = ["text", "image", "file", "path"]

/** It may be from another version of Veynode, before this one or after it. */
function readUnsent(words: unknown, files: unknown): Unsent | undefined {
  const { text, at } = (words ?? {}) as Partial<Words>
  if (typeof text !== "string" || typeof at !== "number") return undefined
  const attached = (Array.isArray(files) ? (files as Unsent["attached"]) : []).filter(
    (one) => typeof one?.name === "string" && typeof one.size === "number" && KINDS.includes(one.content?.type),
  )
  return text || attached.length > 0 ? { text, attached, starting: false } : undefined
}

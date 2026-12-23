import { nothingUnsent, sendingBack, type Unsent } from "@veynode/chat/log"
import { clear, createStore, entries, getMany, type UseStore } from "idb-keyval"

import { HOSTED } from "./hosted"
import { unsent } from "./unsent"

type Files = Unsent["attached"]
/** `id`: new with each change, also of the files. So a tab knows whether another one has written since. */
export type Words = { text: string; at: number; id?: string }

/** Where what is not sent is kept, for each chat its words and its files. All tabs of this browser have the same. */
export type Box = {
  all(): Promise<[key: string, value: unknown][]>
  read(chat: string): Promise<unknown[]>
  /**
   * All of it or nothing, and not when the words there are not those with the id `known`: then it answers false.
   * Undefined words take the files with them, undefined files stay as they are.
   */
  change(chat: string, known: string | undefined, words: Words | undefined, files?: Files): Promise<boolean>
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
export const wordsKey = (chat: string) => `words ${chat}`
export const filesKey = (chat: string) => `files ${chat}`
/** Those of an older version have none. */
export const idOf = (words: unknown): string | undefined => {
  const { id, at } = (words ?? {}) as Partial<Words>
  return typeof id === "string" ? id : typeof at === "number" ? String(at) : undefined
}

/** IndexedDB, not `localStorage`: there is room for photos. */
function browserBox(): Box {
  const name = HOSTED ? "veynode-next-unsent" : "veynode-unsent"
  let opened: UseStore | undefined
  const store = () => (opened ??= createStore(name, "unsent"))
  const tabs = new BroadcastChannel(name)
  return {
    all: async () => await entries<string, unknown>(store()),
    read: (chat) => getMany([wordsKey(chat), filesKey(chat)], store()),
    change: (chat, known, words, files) =>
      store()(
        "readwrite",
        (box) =>
          new Promise((resolve, reject) => {
            let isDone = false
            const there = box.get(wordsKey(chat))
            there.onsuccess = () => {
              if (idOf(there.result) !== known) return
              isDone = true
              if (words) box.put(words, wordsKey(chat))
              else for (const key of [wordsKey(chat), filesKey(chat)]) box.delete(key)
              if (words && files) box.put(files, filesKey(chat))
            }
            const { transaction } = box
            transaction.oncomplete = () => resolve(isDone)
            transaction.onabort = transaction.onerror = () => reject(transaction.error)
          }),
      ),
    empty: () => clear(store()),
    tell: (chats) => tabs.postMessage(chats),
    hear(listener) {
      tabs.onmessage = ({ data }) => listener(data as string[])
      return () => tabs.close()
    },
  }
}

/** What storage has of a chat, as far as this tab knows. `as`: what it is here, if that is all of it. */
type Kept = { id: string | undefined; text: string; attached: Files; as?: Unsent | undefined }
const kept = new Map<string, Kept>()

/** Whether a page that is loaded again would not have all of it: some was only just written, or storage is off. */
export const wouldLoseUnsent = (): boolean =>
  [...unsent.all()].some(
    ([chat, now]) => now.starting || now.reading.length + now.sending.length > 0 || kept.get(chat)?.as !== now,
  )

/**
 * Brings back what was written and not sent when this browser's page was last there, and keeps it from now on: iOS ends
 * a page that is out of sight whenever it wants the memory, and says nothing. A chat has the same in every tab, and
 * none takes away what was written in another.
 */
export async function keepUnsent(box: Box = browserBox(), now = Date.now): Promise<() => void> {
  kept.clear()
  /** Another tab has changed these while their first prompt is on its way, and what is shown cannot change. */
  const missed = new Set<string>()
  /** One after the other, so `kept` is always what storage had last. */
  let last: Promise<unknown> = Promise.resolve()
  const next = (work: () => Promise<unknown>) => (last = last.then(work).catch(() => undefined))

  /** What storage has for a chat is not what this tab knew: now it is here too, with what was written here since. */
  const takeOver = (chat: string, found: Omit<Kept, "as"> | undefined) => {
    const is = unsent.all().get(chat)
    if (is?.starting) return void missed.add(chat)
    missed.delete(chat)
    const isUntouched = kept.get(chat)?.as === is
    const there = found ?? { id: undefined, text: "", attached: [] }
    const { text, attached } = isUntouched || !is ? there : together(there, is)
    const both = { ...(is ?? nothingUnsent), text, attached }
    // What is on its way from here is not to come back there as a draft, unless it does not arrive.
    if (found || both.sending.length > 0) kept.set(chat, { ...there, as: isSame(there, both) ? both : undefined })
    else kept.delete(chat)
    unsent.change(chat, () => both)
  }
  const look = async (chat: string) => {
    const found = readKept(...((await box.read(chat)) as [unknown, unknown]))
    if (missed.has(chat) || found?.id !== kept.get(chat)?.id) takeOver(chat, found)
  }

  /** Writes what one chat has here. Answers whether the other tabs have something to hear. */
  const write = async (chat: string, is: Unsent | undefined): Promise<boolean> => {
    const was = kept.get(chat)
    if (missed.has(chat) && !is?.starting) {
      await look(chat)
      return false
    }
    if (is ? was?.as === is : !was) return false
    // A message on its way is not sent yet: only a page that is still there will know.
    const all = sendingBack(is ?? nothingUnsent)
    if (isSame(was, all)) {
      if (was && is) was.as = is
      else kept.delete(chat)
      return false
    }
    const id = `${now()} ${Math.random()}`
    const words = all.text || all.attached.length > 0 ? { text: all.text, at: now(), id } : undefined
    const files = hasSameFiles(was, all) ? undefined : all.attached
    const put = async (these: Files | undefined) => {
      if (!(await box.change(chat, was?.id, words, these))) {
        await look(chat)
        return false
      }
      if (words) kept.set(chat, { id, text: all.text, attached: these ?? was?.attached ?? [], as: undefined })
      else kept.delete(chat)
      return true
    }
    try {
      const isDone = await put(files)
      const there = kept.get(chat)
      if (isDone && there) there.as = is
      return isDone
    } catch (error) {
      // There is no room for its files. The words are short, and what goes needs none.
      if (!words || !files || was?.text === all.text) throw error
      return await put(undefined)
    }
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  const keep = () => {
    clearTimeout(timer)
    timer = undefined
    void next(async () => {
      const all = unsent.all()
      const changed: string[] = []
      // First what goes: there may be no room for the others before.
      for (const chat of new Set([...[...kept.keys()].filter((one) => !all.has(one)), ...all.keys()])) {
        // Each by itself: one that is too large keeps no other out. The next change tries it again.
        if (await write(chat, unsent.all().get(chat)).catch(() => false)) changed.push(chat)
      }
      if (changed.length > 0) box.tell(changed)
    })
  }

  let isEmptied = false
  const ends = [
    unsent.onClear(() => {
      isEmptied = true
      void next(async () => {
        await box.empty()
        kept.clear()
        missed.clear()
      })
    }),
  ]
  const end = () => {
    for (const one of ends) one()
    clearTimeout(timer)
  }
  let isOn = true
  await next(async () => {
    try {
      const all = new Map(await box.all())
      const found = new Map<string, Kept>()
      for (const [key, words] of all) {
        if (!key.startsWith("words ")) continue
        const chat = key.slice("words ".length)
        const there = readKept(words, all.get(filesKey(chat)))
        if (there && now() - (words as Words).at <= MOST_MS) found.set(chat, there)
        else await box.change(chat, idOf(words), undefined)
      }
      // Somebody signed out meanwhile.
      if (!isEmptied) for (const [chat, there] of found) takeOver(chat, there)
    } catch {
      // Storage is off. Then it is there until the page goes, as before.
      isOn = false
    }
  })
  if (!isOn) {
    end()
    return () => {}
  }
  // The last moment at which a page on a phone is sure to run.
  const onHidden = () => document.hidden && keep()
  globalThis.document?.addEventListener("visibilitychange", onHidden)
  ends.push(
    unsent.follow(() => (timer ??= setTimeout(keep, SETTLE_MS))),
    box.hear(
      (chats) =>
        void next(async () => {
          for (const chat of chats) await look(chat)
        }),
    ),
    () => globalThis.document?.removeEventListener("visibilitychange", onHidden),
  )
  keep()
  return end
}

type Some = { text: string; attached: Files }

/** What was written in another tab, and then what was written here. One that only goes on with the other has it all. */
function together(there: Some, here: Some): Some {
  const [one, other] = [there.text, here.text]
  const text = one.startsWith(other) ? one : other.startsWith(one) ? other : `${one}\n${other}`
  const isHere = (file: Files[number]) => here.attached.some((mine) => isSameFile(mine, file))
  return { text, attached: [...there.attached.filter((file) => !isHere(file)), ...here.attached] }
}

const isSame = (one: Some | undefined, other: Some) => (one?.text ?? "") === other.text && hasSameFiles(one, other)
function hasSameFiles(one: Some | undefined, other: Some): boolean {
  const files = one?.attached ?? []
  return files.length === other.attached.length && files.every((file, i) => file === other.attached[i])
}
/** Another tab has copies of its own. */
const isSameFile = (one: Files[number], other: Files[number]): boolean =>
  one.name === other.name &&
  one.size === other.size &&
  Object.entries(one.content).every(([key, value]) => (other.content as Record<string, unknown>)[key] === value)

const KINDS = ["text", "image", "file", "path"]

/** It may be from another version of Veynode, before this one or after it. */
function readKept(words: unknown, files: unknown): Kept | undefined {
  const { text, at } = (words ?? {}) as Partial<Words>
  if (typeof text !== "string" || typeof at !== "number") return undefined
  const attached = (Array.isArray(files) ? (files as Files) : []).filter(
    (one) => typeof one?.name === "string" && typeof one.size === "number" && KINDS.includes(one.content?.type),
  )
  return text || attached.length > 0 ? { id: idOf(words), text, attached } : undefined
}

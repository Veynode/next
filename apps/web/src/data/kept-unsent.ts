import { nothingUnsent, sendingBack, type Unsent } from "@veynode/chat/log"
import { clear, createStore, entries, getMany, type UseStore } from "idb-keyval"

import { HOSTED } from "./hosted"
import { isEdit, unsent } from "./unsent"

type Files = Unsent["attached"]
type Some = { text: string; attached: Files }
/** `id`: new with each change, also of the files. So a tab knows whether another one has written since. */
type Words = { text: string; at: number; id?: string | undefined }
/** What a tab is sending. No other one shows it, and a page that is loaded after that tab has gone brings it back. */
type Going = Some & { chat: string; tab: string; at: number }
/** What is not named stays as it is, and what is null goes: the words with their files. */
type Change = { words?: Words | null; files?: Files; going?: [key: string, value: Going | null] }

/** Where what is not sent is kept, for each chat its words and its files. All tabs of this browser have the same. */
export type Box = {
  /** This tab, which no other one ever was, and whether one is still there. */
  tab: string
  isOpen(tab: string): Promise<boolean>
  all(): Promise<[key: string, value: unknown][]>
  read(chat: string): Promise<unknown[]>
  /** All of it or nothing, and not when the words there are not those with the id `known`: then it answers false. */
  change(chat: string, known: string | undefined, change: Change): Promise<boolean>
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
const goingKey = (tab: string, chat: string) => `going ${tab} ${chat}`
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
  const tab = crypto.randomUUID()
  const lockOf = (one: string) => `${name} ${one}`
  // Held until the page is gone, however it goes.
  void navigator.locks?.request(lockOf(tab), () => new Promise(() => {}))
  return {
    tab,
    // Where nobody can tell, it is gone: rather twice than lost.
    isOpen: async (one) => (await navigator.locks?.query())?.held?.some((lock) => lock.name === lockOf(one)) ?? false,
    all: async () => await entries<string, unknown>(store()),
    read: (chat) => getMany([wordsKey(chat), filesKey(chat)], store()),
    change: (chat, known, { words, files, going }) =>
      store()(
        "readwrite",
        (box) =>
          new Promise((resolve, reject) => {
            let isDone = false
            const there = box.get(wordsKey(chat))
            there.onsuccess = () => {
              if (idOf(there.result) !== known) return
              isDone = true
              // First what goes: there may be no room for the others before.
              if (words === null) for (const key of [wordsKey(chat), filesKey(chat)]) box.delete(key)
              if (going?.[1] === null) box.delete(going[0])
              if (words) box.put(words, wordsKey(chat))
              if (files) box.put(files, filesKey(chat))
              if (going?.[1]) box.put(going[1], going[0])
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

const NOTHING: Some = { text: "", attached: [] }

/**
 * What storage has of a chat, as far as this tab knows. `as`: what it is here, if nothing was written here since;
 * `noRoom`: those of its files that storage did not take.
 */
type Kept = Some & { id: string | undefined; going: Some; as?: Unsent | undefined; noRoom: Files }
const kept = new Map<string, Kept>()

/** Whether a page that is loaded again would not have all of it: some was only just written, or storage is off. */
export const wouldLoseUnsent = (): boolean =>
  [...unsent.all()].some(([chat, now]) => {
    const there = kept.get(chat)
    const isBusy = now.starting || now.reading.length + now.sending.length > 0
    return isBusy || there?.as !== now || there.noRoom.length > 0
  })

/** What is to be sent some day, and what is on its way. The first prompt of a chat stays in the composer meanwhile. */
function partsOf(is: Unsent = nothingUnsent): { draft: Some; going: Some } {
  if (is.starting) return { draft: NOTHING, going: is }
  return { draft: is, going: sendingBack({ ...is, ...NOTHING }) }
}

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

  /** How often everything was emptied: what was being read then is nobody's any more. */
  let emptied = 0

  /** What storage has for a chat is not what this tab knew: now it is here too, with what was written here since. */
  const takeOver = (chat: string, there: Words & Some) => {
    const is = unsent.all().get(chat)
    if (is?.starting) return void missed.add(chat)
    missed.delete(chat)
    const was = kept.get(chat)
    const noRoom = was?.noRoom ?? []
    const isUntouched = was?.as === is
    const { text, attached } =
      isUntouched || !is ? { text: there.text, attached: [...there.attached, ...noRoom] } : together(there, is)
    const both = { ...(is ?? nothingUnsent), text, attached }
    const going = was?.going ?? NOTHING
    const isAll = isSame(there, { text, attached: attached.filter((file) => !noRoom.includes(file)) })
    const as = isAll && isSame(going, partsOf(both).going) ? both : undefined
    kept.set(chat, { id: there.id, text: there.text, attached: there.attached, going, as, noRoom })
    unsent.change(chat, () => both)
    if (!unsent.all().has(chat) && isEmpty(going)) kept.delete(chat)
  }
  const look = async (chat: string) => {
    const before = emptied
    const found = readKept(...((await box.read(chat)) as [unknown, unknown]))
    if (emptied !== before) return
    if (missed.has(chat) || found?.id !== kept.get(chat)?.id)
      takeOver(chat, found ?? { ...NOTHING, at: 0, id: undefined })
  }

  /** Writes what one chat has here. Answers whether the other tabs have something to hear. */
  const write = async (chat: string, is: Unsent | undefined): Promise<boolean> => {
    const was = kept.get(chat)
    if (missed.has(chat) && !is?.starting) {
      await look(chat)
      return false
    }
    if (is ? was?.as === is && was.noRoom.length === 0 : !was) return false
    const { draft, going } = partsOf(is)
    const isDraftSame = isSame(was, draft)
    const isGoingSame = isSame(was?.going, going)
    const id = isDraftSame ? was?.id : isEmpty(draft) ? undefined : `${now()} ${Math.random()}`

    const put = async (files: Files, goingFiles: Files) => {
      const change: Change = {}
      if (!isDraftSame) change.words = id === undefined ? null : { text: draft.text, at: now(), id }
      if (change.words && !hasSameFiles(was, { ...draft, attached: files })) change.files = files
      if (!isGoingSame) {
        const one = { chat, tab: box.tab, at: now(), text: going.text, attached: goingFiles }
        change.going = [goingKey(box.tab, chat), isEmpty(going) ? null : one]
      }
      if ((change.words !== undefined || change.going) && !(await box.change(chat, was?.id, change))) {
        await look(chat)
        return false
      }
      const noRoom = draft.attached.filter((file) => !files.includes(file))
      if (is || !isEmpty(going))
        kept.set(chat, {
          id,
          text: draft.text,
          attached: files,
          going: { ...going, attached: goingFiles },
          as: is,
          noRoom,
        })
      else kept.delete(chat)
      return change.words !== undefined
    }
    try {
      return await put(draft.attached, going.attached)
    } catch (error) {
      // There is no room for its files. The words are short, and what is there already needs none.
      const files = draft.attached.filter((file) => was?.attached.includes(file))
      const isNews = was?.text !== draft.text || !hasSameFiles(was, { ...draft, attached: files }) || !isGoingSame
      if (!isNews) throw error
      return await put(files, [])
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
        if (isEdit(chat)) continue
        // Each by itself: one that is too large keeps no other out. The next change tries it again.
        if (await write(chat, unsent.all().get(chat)).catch(() => false)) changed.push(chat)
      }
      if (changed.length > 0) box.tell(changed)
    })
  }

  const ends = [
    // From the start: another tab may change something while all of it is read.
    box.hear(
      (chats) =>
        void next(async () => {
          for (const chat of chats) await look(chat).catch(() => undefined)
        }),
    ),
    unsent.onClear(() => {
      emptied++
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
      const found = new Map<string, Words & Some>()
      const left: [key: string, going: Going][] = []
      for (const [key, value] of all) {
        if (key.startsWith("words ")) {
          const chat = key.slice("words ".length)
          const there = readKept(value, all.get(filesKey(chat)))
          if (there && now() - there.at <= MOST_MS) found.set(chat, there)
          else await box.change(chat, idOf(value), { words: null })
        } else if (key.startsWith("going ")) {
          const going = value as Going
          if (!(await box.isOpen(going.tab))) left.push([key, going])
        }
      }
      for (const [key, going] of left.toSorted(([, one], [, other]) => one.at - other.at)) {
        const there = found.get(going.chat)
        const some = readKept(going, going.attached)
        const isWanted = some && now() - some.at <= MOST_MS
        const both = isWanted && {
          ...sendingBack({ ...nothingUnsent, ...(there ?? NOTHING), sending: [some] }),
          at: now(),
          id: `${now()} ${Math.random()}`,
        }
        const change: Change = { going: [key, null] }
        if (both) Object.assign(change, { words: { text: both.text, at: both.at, id: both.id }, files: both.attached })
        // Another tab that is loaded at the same time may have been faster: that one tells this one.
        if ((await box.change(going.chat, there?.id, change).catch(() => false)) && both) {
          found.set(going.chat, both)
          box.tell([going.chat])
        }
      }
      // Unless somebody signed out meanwhile.
      if (emptied === 0) for (const [chat, there] of found) takeOver(chat, there)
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
    () => globalThis.document?.removeEventListener("visibilitychange", onHidden),
  )
  keep()
  return end
}

/** What was written in another tab, and then what was written here. One that only goes on with the other has it all. */
function together(there: Some, here: Some): Some {
  const [one, other] = [there.text, here.text]
  const text = one.startsWith(other) ? one : other.startsWith(one) ? other : `${one}\n${other}`
  const isHere = (file: Files[number]) => here.attached.some((mine) => isSameFile(mine, file))
  return { text, attached: [...there.attached.filter((file) => !isHere(file)), ...here.attached] }
}

const isEmpty = ({ text, attached }: Some) => text === "" && attached.length === 0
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
function readKept(words: unknown, files: unknown): (Words & Some) | undefined {
  const { text, at } = (words ?? {}) as Partial<Words>
  if (typeof text !== "string" || typeof at !== "number") return undefined
  const attached = (Array.isArray(files) ? (files as Files) : []).filter(
    (one) => typeof one?.name === "string" && typeof one.size === "number" && KINDS.includes(one.content?.type),
  )
  return text || attached.length > 0 ? { id: idOf(words), at, text, attached } : undefined
}

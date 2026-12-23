import type { Timeline } from "@veynode/chat/log"
import type { SessionState } from "@veynode/protocol"
import { clear, createStore, delMany, get, set, update, type UseStore } from "idb-keyval"

import { HOSTED } from "./hosted"

/** What was said last in a chat, and how it was set, as a page of this browser had it. */
export type KeptTalk = { timeline: Timeline; state: SessionState }

/** Those of one computer. */
export type KeptTalks = {
  /** Storage may never answer. */
  of(sessionId: string): Promise<KeptTalk | undefined>
  keep(sessionId: string, talk: KeptTalk): Promise<void>
  /** Forgets all but these. */
  only(sessionIds: string[]): Promise<void>
}

/** So many are kept, those left last: some 100 KB each. */
const MOST = 40

/**
 * What is kept is as this version of the page puts it together, and no other one reads it: two may be open at once. The
 * script's name tells them apart.
 */
const BUILD = import.meta.env.DEV ? undefined : import.meta.url

/** Which there are, as `<computer> <session>`. The one left last is the last. */
const ORDER = "order"
type Order = { build: string; keys: string[] }

let opened: Promise<UseStore> | undefined

/** IndexedDB, not `localStorage`: there is room for them, and nothing waits while one is written. */
function storage(): Promise<UseStore> {
  return (opened ??= (async () => {
    const store = createStore(HOSTED ? "veynode-next-talks" : "veynode-talks", "talks")
    if ((await get<Order>(ORDER, store))?.build !== BUILD) await clear(store)
    return store
  })())
}

/** Storage may be off or full. Then nothing is kept, and the node is asked for all of it as before. */
async function tried<T>(what: (store: UseStore) => Promise<T>): Promise<T | undefined> {
  // In development each change to the code is another version.
  if (!BUILD) return undefined
  try {
    return await what(await storage())
  } catch {
    return undefined
  }
}

async function reorder(store: UseStore, change: (keys: string[]) => string[]): Promise<void> {
  let gone: string[] = []
  await update<Order>(
    ORDER,
    (before) => {
      const known = before?.keys ?? []
      const keys = change(known).slice(-MOST)
      gone = known.filter((key) => !keys.includes(key))
      return { build: BUILD!, keys }
    },
    store,
  )
  if (gone.length > 0) await delMany(gone, store)
}

const forget = (isKnown: (computerId: string, sessionId: string) => boolean) =>
  tried((store) =>
    reorder(store, (keys) =>
      keys.filter((key) => {
        const [computerId = "", sessionId = ""] = key.split(" ")
        return isKnown(computerId, sessionId)
      }),
    ),
  )

/**
 * The chats this browser read last, so that a page which is loaded again has them before the node has said anything,
 * asks only for what is new, and shows them while their computer is away.
 */
export const talksOf = (computerId: string): KeptTalks => ({
  async of(sessionId) {
    const kept = await tried((store) => get<KeptTalk & { build: string }>(`${computerId} ${sessionId}`, store))
    return kept?.build === BUILD ? kept : undefined
  },
  async keep(sessionId, talk) {
    const key = `${computerId} ${sessionId}`
    await tried(async (store) => {
      // First, so that there is none that nobody forgets if the page is closed in between.
      await reorder(store, (keys) => [...keys.filter((one) => one !== key), key])
      await set(key, { ...talk, build: BUILD }, store)
    })
  },
  only: (sessionIds) => forget((of, sessionId) => of !== computerId || sessionIds.includes(sessionId)),
})

/** Forgets those of every other computer. */
export const onlyTalksOf = (computerIds: string[]) => forget((computerId) => computerIds.includes(computerId))

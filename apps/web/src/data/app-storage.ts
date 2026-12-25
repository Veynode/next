import { MOST_STORED } from "@veynode/chat/log"
import { serverOfKey } from "@veynode/protocol"
import { createStore, delMany, get, keys, set, type UseStore } from "idb-keyval"

import { KEPT_AS } from "./hosted"

type Items = Record<string, string>

/** Where what the Apps of one computer keep is, by their server. */
export type AppBox = { read(server: string): Promise<unknown>; write(server: string, items: Items): Promise<void> }

/** Storage may never answer. Then an App starts with nothing. */
const LONGEST_MS = 1000

let opened: UseStore | undefined
/** IndexedDB, not `localStorage`: the Apps would take that from Veynode. */
const box = () => (opened ??= createStore(`${KEPT_AS}apps`, "apps"))

/** What there is besides the Apps of these computers and in their chats. `own`, `device`: the page's own place and its id. */
export const appsGone = (kept: string[], own: string, device: string | undefined, others: string[]): string[] =>
  kept.filter((key) => {
    const at = key.indexOf(" ")
    const computer = key.slice(0, at)
    const { of } = serverOfKey(key.slice(at + 1))
    const isThere = of === undefined || of === device || others.includes(of)
    return !isThere || (computer !== own && !others.includes(computer))
  })

/** Forgets that. */
export async function onlyAppsOf(...those: [own: string, device: string | undefined, others: string[]]): Promise<void> {
  try {
    const gone = appsGone(await keys<string>(box()), ...those)
    if (gone.length > 0) await delMany(gone, box())
  } catch {
    // There are none.
  }
}

/**
 * What the Apps of a computer keep in this browser where they have no origin, and so no storage of their own. Those of
 * one server share it, as they would share an origin.
 */
export class AppStorage {
  readonly #box: AppBox
  /** By their `serverKey`. */
  readonly #servers = new Map<string, Map<string, string>>()
  /** Those that are written now, and whether there was another change since. */
  readonly #writing = new Map<string, boolean>()

  constructor(box: AppBox) {
    this.#box = box
  }

  /** Before an App of it starts. */
  async open(server: string): Promise<void> {
    if (this.#servers.has(server)) return
    const late = new Promise<undefined>((resolve) => setTimeout(resolve, LONGEST_MS))
    const found = await Promise.race([this.#box.read(server), late]).catch(() => undefined)
    // Another of its Apps may have been faster, and changed something since.
    if (!this.#servers.has(server)) this.#servers.set(server, new Map(Object.entries((found ?? {}) as Items)))
  }

  of = (server: string): Items => Object.fromEntries(this.#servers.get(server) ?? [])

  change(server: string, key: string | null, value: string | null): void {
    const items = this.#servers.get(server)
    if (!items) return
    if (key === null) items.clear()
    else if (value === null) items.delete(key)
    else {
      const size = [...items].reduce((sum, [name, text]) => (name === key ? sum : sum + name.length + text.length), 0)
      // Two of its Apps may each have had room for theirs.
      if (size + key.length + value.length > MOST_STORED) return
      items.set(key, value)
    }
    void this.#write(server)
  }

  /** An App may change something many times a second: while one is written, only the last one waits. */
  async #write(server: string): Promise<void> {
    if (this.#writing.has(server)) return void this.#writing.set(server, true)
    do {
      this.#writing.set(server, false)
      // Storage may be off or full. Then it is there until the page goes.
      await this.#box.write(server, this.of(server)).catch(() => {})
    } while (this.#writing.get(server))
    this.#writing.delete(server)
  }
}

export const storageOf = (computerId: string): AppStorage =>
  new AppStorage({
    read: (server) => get(`${computerId} ${server}`, box()),
    write: (server, items) => set(`${computerId} ${server}`, items, box()),
  })

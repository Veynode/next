import { createKeptIdentity, type Identity } from "@veynode/link"
import { type Config, defaultConfig, type TerminalConfig } from "@veynode/protocol"
import { createStore, get, update } from "idb-keyval"

import type { FarComputer } from "./asking"

/** What this browser is signed in with, and what it may control. */
type Kept = {
  token: string | undefined
  /** The ones that have let it in. */
  computers: FarComputer[]
  /** How terminals look here. The rest of it is for computers. */
  config: Config
}

const NOTHING: Kept = { token: undefined, computers: [], config: defaultConfig }

const store = createStore("veynode-next", "kept")
const KEPT = "kept"
const IDENTITY = "identity"

let now = NOTHING
const listeners = new Set<() => void>()
/** The other tabs: one that hears of it reads anew what is kept. */
const tabs = new BroadcastChannel("veynode-next")
tabs.onmessage = () => void read()

function become(next: Kept): void {
  now = next
  for (const listener of listeners) listener()
}

async function read(): Promise<void> {
  try {
    become({ ...NOTHING, ...(await get<Kept>(KEPT, store)) })
  } catch {
    // Storage is off: it lasts as long as the page does.
  }
}

/** Here at once, and then in the storage, where another tab may have changed something else. */
async function change(make: (before: Kept) => Kept): Promise<void> {
  become(make(now))
  try {
    await update<Kept>(KEPT, (before) => make({ ...NOTHING, ...before }), store)
    tabs.postMessage(null)
  } catch {
    // As above.
  }
}

const create = () =>
  createKeptIdentity().catch(() => {
    throw new Error("This browser is too old for Veynode. Update it, or use another one")
  })

async function readIdentity(): Promise<Identity> {
  try {
    const known = await get<Identity>(IDENTITY, store)
    if (known) return known
  } catch {
    return await create()
  }
  const made = await create()
  let first = made
  try {
    // Another tab may be doing the same.
    await update<Identity>(IDENTITY, (before) => (first = before ?? made), store)
  } catch {}
  return first
}

let loaded: Promise<void> | undefined
let identity: Promise<Identity> | undefined

const without = (id: string, { computers }: Kept) => computers.filter((one) => one.id !== id)

/** What this browser keeps of itself, in IndexedDB, the same for all its tabs. */
export const kept = {
  load: () => (loaded ??= read()),
  now: () => now,
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },

  /** By which the account and the computers know it. It stays when the person signs out, and no script can read its key. */
  identity: () => (identity ??= readIdentity()),

  /** Signed out, it knows no computer either. What it kept of their chats goes with them: see `Nodes`. */
  setToken: (token: string | undefined) =>
    void change((before) => ({ ...before, token, computers: token === undefined ? [] : before.computers })),
  add: (computer: FarComputer) =>
    void change((before) => ({ ...before, computers: [...without(computer.id, before), computer] })),
  forget: (id: string) => void change((before) => ({ ...before, computers: without(id, before) })),
  setTerminal: (terminal: Partial<TerminalConfig>) =>
    void change((before) => {
      const { config } = before
      return { ...before, config: { ...config, terminal: { ...config.terminal, ...terminal } } }
    }),
}

import type { SignedIn } from "@veynode/link"
import { type Config, defaultConfig, type TerminalConfig } from "@veynode/protocol"
import { createStore, get, update } from "idb-keyval"

type Kept = {
  signedIn: SignedIn | undefined
  /** How terminals look here. The rest of it is for computers. */
  config: Config
}

const store = createStore("veynode-next", "kept")
const KEPT = "kept"

/** Of what is there, which another version may have written, too. */
const known = ({ signedIn, config = defaultConfig }: Partial<Kept> = {}): Kept => ({ signedIn, config })

let now = known()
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
    become(known(await get<Kept>(KEPT, store)))
  } catch {
    // Storage is off: it lasts as long as the page does.
  }
}

/** Here at once, and then in the storage, where another tab may have changed something else. */
async function change(news: Partial<Kept>): Promise<void> {
  become({ ...now, ...news })
  try {
    await update<Kept>(KEPT, (before) => ({ ...known(before), ...news }), store)
    tabs.postMessage(null)
  } catch {
    // As above.
  }
}

let loaded: Promise<void> | undefined

/** What this browser keeps of itself, in IndexedDB, the same for all its tabs. No script can read the keys in it. */
export const kept = {
  load: () => (loaded ??= read()),
  now: () => now,
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  setSignedIn: (signedIn: SignedIn | undefined) => void change({ signedIn }),
  setTerminal: (terminal: Partial<TerminalConfig>) =>
    void change({ config: { ...now.config, terminal: { ...now.config.terminal, ...terminal } } }),
}

import type { FileContent } from "@veynode/protocol"
import { clear, createStore, del, entries, get, set } from "idb-keyval"
import { atom, getDefaultStore, useAtomValue } from "jotai"
import { useEffect, useMemo } from "react"

import { HOSTED } from "./hosted"
import { nodes } from "./node"
import { placeKey } from "./nodes"
import { unsent } from "./unsent"

/** What the person has written in a file and not saved: `text` in the place of `was`, which was in it at `version`. */
export type FileDraft = { version: string; was: string; text: string }

/** As a field has it: every line ends alike there. */
export const asWritten = (text: string): string => text.replace(/\r\n?/g, "\n")

/** Undefined once it is the same again as in the file. */
export const drafted = (was: Pick<FileDraft, "version" | "was">, text: string): FileDraft | undefined =>
  text === was.was ? undefined : { version: was.version, was: was.was, text }

/** What is left to be saved, now that `text` is the file's: more may have been written meanwhile. */
export const afterSave = (draft: FileDraft | undefined, text: string, version: string): FileDraft | undefined =>
  draft && drafted({ version, was: text }, draft.text)

/**
 * A draft beside what is in the file now. With another version of it somebody has changed it since, unless its text is
 * what it was, or already what the person wrote, as after an answer that was lost.
 */
export function beside(draft: FileDraft, file: FileContent): FileDraft | undefined {
  if (file.kind !== "text" || file.cut) return draft
  const text = asWritten(file.text)
  if (text === draft.text) return undefined
  return text === draft.was && file.version !== draft.version ? { ...draft, version: file.version } : draft
}

const NAME = HOSTED ? "veynode-next-file-drafts" : "veynode-file-drafts"
/** Not with every key that is pressed. */
const SETTLE_MS = 300
/** What nobody has saved for so long is not wanted any more, or its chat is gone. As in `kept-unsent.ts`. */
const MOST_MS = 30 * 24 * 60 * 60 * 1000

type Drafts = ReadonlyMap<string, FileDraft>
/** Undefined until those that were kept are here. */
const draftsAtom = atom<Drafts | undefined>(undefined)
const store = getDefaultStore()

/** Those of a computer: two chats in the same folder have the same files. */
const keyOf = (sessionId: string, path: string) => `${placeKey(nodes.of(sessionId))} ${path}`

export const fileDrafts = {
  of: (sessionId: string, path: string): FileDraft | undefined => store.get(draftsAtom)?.get(keyOf(sessionId, path)),

  set(sessionId: string, path: string, draft: FileDraft | undefined): void {
    put(keyOf(sessionId, path), draft)
  },
}

/** `ready`: it is known whether there is one. */
export function useFileDraft(sessionId: string, path: string): { ready: boolean; draft: FileDraft | undefined } {
  const key = keyOf(sessionId, path)
  useEffect(begin, [])
  const one = useMemo(() => atom((get) => get(draftsAtom)?.get(key)), [key])
  const ready = useMemo(() => atom((get) => get(draftsAtom) !== undefined), [])
  return { ready: useAtomValue(ready), draft: useAtomValue(one) }
}

function put(key: string, draft: FileDraft | undefined): void {
  const before = store.get(draftsAtom) ?? new Map<string, FileDraft>()
  if (before.get(key) === draft) return
  hold(key, draft)
  unkept.add(key)
  timer ??= setTimeout(keep, SETTLE_MS)
}

function hold(key: string, draft: FileDraft | undefined): void {
  const next = new Map(store.get(draftsAtom))
  if (draft) next.set(key, draft)
  else next.delete(key)
  store.set(draftsAtom, next)
}

/** What storage has not taken yet. */
const unkept = new Set<string>()
let timer: ReturnType<typeof setTimeout> | undefined

/** Whether a page that is loaded again would not have all that was written: storage is off or full, or not done yet. */
export const wouldLoseDrafts = (): boolean =>
  [...unkept].some((key) => store.get(draftsAtom)?.has(key) || busy.has(key))
/** They are being kept right now. */
const busy = new Set<string>()

type Kept = FileDraft & { at: number }
let opened: ReturnType<typeof createStore> | undefined
const box = () => (opened ??= createStore(NAME, "drafts"))
let tabs: BroadcastChannel | undefined

function keep(): void {
  clearTimeout(timer)
  timer = undefined
  for (const key of unkept) {
    const draft = store.get(draftsAtom)?.get(key)
    busy.add(key)
    const kept = draft ? set(key, { ...draft, at: Date.now() } satisfies Kept, box()) : del(key, box())
    kept
      .then(
        () => {
          if (store.get(draftsAtom)?.get(key) === draft) unkept.delete(key)
          // Another tab of this browser has the same, and what is written in one goes on in the other.
          tabs?.postMessage(key)
        },
        // The next change tries it again.
        () => {},
      )
      .finally(() => busy.delete(key))
  }
}

/** It may be from another version of Veynode. */
function read(kept: unknown): FileDraft | undefined {
  const { version, was, text, at } = (kept ?? {}) as Partial<Kept>
  if (typeof version !== "string" || typeof was !== "string" || typeof text !== "string") return undefined
  return Date.now() - (at ?? 0) <= MOST_MS ? { version, was, text } : undefined
}

let hasBegun = false
/** Brings back what was kept, the first time a file is shown. */
function begin(): void {
  if (hasBegun || typeof indexedDB === "undefined") return
  hasBegun = true
  tabs = new BroadcastChannel(NAME)
  tabs.onmessage = async ({ data: key }: MessageEvent<string>) => {
    // What was written here a moment ago is told next.
    if (!unkept.has(key)) hold(key, read(await get(key, box()).catch(() => undefined)))
  }
  void entries<string, unknown>(box())
    .catch(() => [])
    .then((all) => {
      const found = new Map<string, FileDraft>()
      for (const [key, kept] of all) {
        const draft = read(kept)
        if (draft) found.set(key, draft)
        else void del(key, box()).catch(() => {})
      }
      store.set(draftsAtom, found)
    })
  // The last moment at which a page on a phone is sure to run.
  document.addEventListener("visibilitychange", () => document.hidden && keep())
  window.addEventListener("beforeunload", (event) => {
    if (!wouldLoseDrafts()) return
    keep()
    event.preventDefault()
  })
}

// Everything is to go, also what this page has not looked at.
unsent.onClear(() => {
  unkept.clear()
  if (store.get(draftsAtom)) store.set(draftsAtom, new Map())
  void clear(box()).catch(() => {})
})

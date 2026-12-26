import {
  attach,
  type Attachment,
  attachPath,
  attachSelection,
  haveRead,
  nothingUnsent,
  type Unsent,
} from "@veynode/chat/log"
import type { SentSelection } from "@veynode/protocol"
import { atom, getDefaultStore, useAtomValueRawSync } from "jotai"
import { useCallback, useMemo } from "react"

type Change = (now: Unsent) => Unsent

/**
 * What was written and not sent, by chat. A page goes when the person goes back or the window changes
 * between phone and wide; this stays. `kept-unsent.ts` brings it back in a page that is loaded again.
 */
const keptAtom = atom<ReadonlyMap<string, Unsent>>(new Map())
const store = getDefaultStore()
const clears = new Set<() => void>()

/**
 * Where on the screen something was that is added: a place that shows the same as its picture, or a point. `phone`: the
 * composer is in sight there too, as the person goes to it with this ("leads") or as it lay right under it ("under").
 */
export type AddedFrom =
  | { x: number; y: number }
  | { x: number; y: number; width: number; height: number; phone?: "leads" | "under" }
type OnAdded = (chat: string, one: Attachment, from: AddedFrom | undefined) => void
const listeners = new Set<OnAdded>()

/** Tells of the first: a long picture is several. */
function added(chat: string, [one]: Attachment[], from: AddedFrom | undefined): void {
  if (one && unsent.of(chat).attached.includes(one)) for (const listener of listeners) listener(chat, one, from)
}

/** Also for a page that is gone: a file is read, or a message comes back, after the person has left. */
export const unsent = {
  of: (chat: string): Unsent => store.get(keptAtom).get(chat) ?? nothingUnsent,

  /** Of every chat that has some. */
  all: (): ReadonlyMap<string, Unsent> => store.get(keptAtom),

  /** Until the returned function is called. */
  follow: (onChange: () => void): (() => void) => store.sub(keptAtom, onChange),

  change(chat: string, change: Change): void {
    const now = unsent.of(chat)
    const next = change(now)
    if (next === now) return
    const kept = new Map(store.get(keptAtom))
    const isEmpty = next.text === "" && next.attached.length + next.sending.length + next.reading.length === 0
    if (isEmpty && !next.starting) kept.delete(chat)
    else kept.set(chat, next)
    store.set(keptAtom, kept)
  },

  /** Puts words behind those that are there, for the person to read, change and send. */
  add(chat: string, text: string): void {
    unsent.change(chat, (now) =>
      now.starting ? now : { ...now, text: now.text.trim() ? `${now.text.trimEnd()}\n${text}` : text },
    )
  },

  /** What was selected in a terminal, a file or a chat goes along with the next words. */
  addSelection(chat: string, selection: SentSelection): void {
    unsent.addAll(chat, [attachSelection(selection)])
  },

  addAll(chat: string, attached: Attachment[], from?: AddedFrom): void {
    unsent.change(chat, (now) => (now.starting ? now : { ...now, attached: [...now.attached, ...attached] }))
    added(chat, attached, from)
  },

  /** A file on the chat's computer goes along with the next words, once. */
  addFile(chat: string, path: string): void {
    const isThere = unsent.of(chat).attached.some(({ content }) => content.type === "path" && content.path === path)
    if (!isThere) unsent.addAll(chat, [attachPath(path)])
  },

  /** What was made here, such as a picture of a screen, goes along with the next words. */
  async addMade(chat: string, file: File, from?: AddedFrom): Promise<void> {
    const made = attach(file)
    await unsent.addComing(chat, file.name, made)
    added(chat, await made, from)
  },

  /** What is on its way to go along with the next words. They wait for it. `to`: it takes the place of that one. */
  async addComing(chat: string, name: string, coming: Promise<Attachment[]>, to?: Attachment): Promise<void> {
    const one = { name, giveUp: () => {}, to }
    unsent.change(chat, (now) => (now.starting ? now : { ...now, reading: [...now.reading, one] }))
    const made = await coming.catch((error: unknown) => {
      unsent.change(chat, (now) => haveRead(now, one))
      throw error
    })
    unsent.change(chat, (now) => haveRead(now, one, made))
  },

  /** Something of the app was added, and not by the composer itself. Until the returned function is called. */
  onAdded(listener: OnAdded): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },

  drop: (chat: string): void => unsent.change(chat, () => nothingUnsent),
  clear(): void {
    store.set(keptAtom, new Map())
    for (const listener of clears) listener()
  },
  /** Everything is to go, also what this page does not know of. Until the returned function is called. */
  onClear(listener: () => void): () => void {
    clears.add(listener)
    return () => clears.delete(listener)
  },
}

/** The chat that is not started yet. A session's id is never this. */
export const NEW_CHAT = "new"

const EDIT = "edit "
/** A message that is being changed. It has a place of its own, so that what the person was writing stays. */
export const editOf = (sessionId: string) => `${EDIT}${sessionId}`
/** That is not kept for a page that is loaded again: it would not know what it is. */
export const isEdit = (chat: string) => chat.startsWith(EDIT)
/** The chat whose page has this composer. */
export const chatOf = (chat: string) => (isEdit(chat) ? chat.slice(EDIT.length) : chat)

/** For the composer of one chat: a session's id, or `NEW_CHAT`. */
export function useUnsent(chat: string): [Unsent, (change: Change) => void] {
  // Drawn before the next key: `useAtomValue` may be later, and that key would then write over what was just added.
  const now = useAtomValueRawSync(useMemo(() => atom((get) => get(keptAtom).get(chat) ?? nothingUnsent), [chat]))
  return [now, useCallback((change) => unsent.change(chat, change), [chat])]
}

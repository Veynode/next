import { putBack, type SentActions } from "@veynode/chat"
import { EDITS_SINCE, type PromptContent, type Session } from "@veynode/protocol"
import { atom, useAtom, useAtomValue } from "jotai"
import { type RefObject, useCallback, useMemo } from "react"

import { usePlace } from "../../../data/node"
import { editOf, unsent } from "../../../data/unsent"
import { sessionPages, useAppNavigator } from "../../../navigation"
import { tell } from "../../../shell/tell"
import { backToComposer } from "./finding"

/** The message of each chat that is being changed, by its entry in the log. The page of a chat may go meanwhile. */
const editingAtom = atom<ReadonlyMap<string, number>>(new Map())

/** Where what is in the composer of a chat is kept: a message that is being changed has a place of its own. */
export const useWritingIn = (sessionId: string) =>
  useAtomValue(editingAtom).has(sessionId) ? editOf(sessionId) : sessionId

/** Changes a message that was sent, in the composer, and begins other chats from one. */
export function useEditing(
  { id: sessionId, status, parentSessionId }: Session,
  composer: RefObject<HTMLElement | null>,
) {
  const navigator = useAppNavigator()
  const { node: there, view } = usePlace(sessionId)
  const [all, setAll] = useAtom(editingAtom)
  const editing = all.get(sessionId)
  const can = view.status === "online" && view.protocol >= EDITS_SINCE && parentSessionId === undefined
  const rests = status === "idle"

  const set = useCallback(
    (seq: number | undefined) => {
      unsent.drop(editOf(sessionId))
      setAll((now) => {
        const next = new Map(now)
        if (seq === undefined) next.delete(sessionId)
        else next.set(sessionId, seq)
        return next
      })
    },
    [sessionId, setAll],
  )
  const onEdit = useCallback(
    async (seq: number) => {
      backToComposer(sessionId)
      set(seq)
      // In the press itself, or a phone does not bring its keyboard.
      composer.current?.querySelector("textarea")?.focus()
      try {
        const prompt = await there.request("session/sent", { sessionId, seq })
        unsent.change(editOf(sessionId), (now) => putBack(now, [prompt]))
      } catch (error) {
        set(undefined)
        tell(error as Error)
      }
    },
    [there, sessionId, set, composer],
  )
  const onBranch = useCallback(
    async (seq: number) => {
      try {
        const { session, prompt } = await there.request("session/branch", { sessionId, seq })
        unsent.change(session.id, (now) => putBack(now, [prompt]))
        navigator.to(sessionPages.session, { sessionId: session.id })
      } catch (error) {
        tell(error as Error)
      }
    },
    [there, sessionId, navigator],
  )
  const sent = useMemo<SentActions | undefined>(
    () =>
      can
        ? { onEdit: rests ? (seq) => void onEdit(seq) : undefined, onBranch: (seq) => void onBranch(seq) }
        : undefined,
    [can, rests, onEdit, onBranch],
  )
  return {
    sent,
    editing,
    onSend: async (seq: number, prompt: PromptContent[]) => {
      await there.edit(sessionId, seq, prompt)
      set(undefined)
    },
    onCancel: () => set(undefined),
  }
}

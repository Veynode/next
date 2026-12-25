import type { GoalAction, PlaceInRow } from "@veynode/chat"
import { atom } from "jotai"
import { useCallback } from "react"

import { usePlace } from "../../data/node"
import { tell } from "../../shell/tell"

/** An item in the talk of a session, by its id, or a `place` in its row: see `MessageList`. */
export type ShownItem = { sessionId: string; id: string; place?: PlaceInRow | undefined }

/** What a tab leads to in the talk of its session. Another object each time. */
export const shownItemAtom = atom<ShownItem | undefined>(undefined)

/** What the person can do with the background tasks of a session. Nothing, while its computer is away. */
export function useTaskActions(sessionId: string) {
  const { node: there, view } = usePlace(sessionId)
  const onStop = useCallback(
    (taskId: string) => there.request("session/stop_task", { sessionId, taskId }).then(() => {}, tell),
    [there, sessionId],
  )
  const onSee = useCallback(
    // Lost with the connection, it is said again with the next one.
    () => void there.request("session/see_tasks", { sessionId }).catch(() => {}),
    [there, sessionId],
  )
  const onGoal = useCallback(
    (action: GoalAction) => there.request("session/goal", { sessionId, action }).then(() => {}, tell),
    [there, sessionId],
  )
  return view.status === "online" ? { onStop, onSee, onGoal } : {}
}

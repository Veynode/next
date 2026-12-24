import { useQueryClient } from "@tanstack/react-query"
import type { DrawLinkedPicture, DrawPicture, RowParts } from "@veynode/chat"
import type { ToolItem } from "@veynode/chat/log"
import type { Answer, Session } from "@veynode/protocol"
import { useCallback, useMemo } from "react"

import { Disconnected } from "../../../data/link"
import { useOfSession, usePlace } from "../../../data/node"
import { tell } from "../../../shell/tell"
import { wholeQuery } from "../queries"
import { LinkedPicture } from "./LinkedPicture"
import { NamedPicture } from "./NamedPicture"
import { useOpenPicture } from "./PictureOverlay"

/** What the rows of a session need of this page, in its talk and in the dialog of a line of steps. */
export function useRowParts({ id: sessionId, cwd }: Session): RowParts {
  const { node: there, view } = usePlace(sessionId)
  const { status } = view
  const retrying = useOfSession(sessionId, ({ state }) => state.retrying)
  const onAnswer = useCallback(
    // What was answered comes back in the log. An answer nobody waits for any more is nothing to tell.
    (requestId: string, answer: Answer) =>
      void there.request("session/answer", { sessionId, requestId, answer }).catch((error: Error) => {
        if (error instanceof Disconnected) tell(error)
      }),
    [there, sessionId],
  )
  const queries = useQueryClient()
  const readWhole = useCallback(
    (call: ToolItem) => queries.fetchQuery(wholeQuery(sessionId, call)),
    // Another function when the connection is back: what is open and did not come is asked for again.
    // oxlint-disable-next-line react/exhaustive-deps
    [queries, sessionId, status],
  )
  const retry = useCallback(
    () => there.request("session/retry", { sessionId }).then(() => {}, tell),
    [there, sessionId],
  )
  const goesOnAt = useOfSession(sessionId, ({ state }) => state.goesOnAt)
  const goOn = useMemo(
    () =>
      goesOnAt === undefined
        ? undefined
        : {
            at: goesOnAt,
            onChange: (on: boolean) => there.request("session/go_on", { sessionId, on }).then(() => {}, tell),
          },
    [there, sessionId, goesOnAt],
  )
  const drawPicture = useCallback<DrawPicture>(
    (named, room) => <NamedPicture {...room} chat={sessionId} named={named} />,
    [sessionId],
  )
  const drawLinked = useCallback<DrawLinkedPicture>(
    (picture) => <LinkedPicture {...picture} chat={sessionId} />,
    [sessionId],
  )
  return {
    cwd,
    retrying,
    onAnswer,
    onRetry: status === "online" ? retry : undefined,
    goOn: status === "online" ? goOn : undefined,
    onPicture: useOpenPicture(sessionId),
    readWhole,
    drawPicture,
    drawLinked,
  }
}

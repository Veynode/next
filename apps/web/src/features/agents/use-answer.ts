import { useMutation, useMutationState } from "@tanstack/react-query"
import type { Session } from "@veynode/protocol"
import { type MouseEvent, useRef } from "react"

import { usePlace } from "../../data/node"

/** The second press of a double click is not an answer to what the chat asks next. */
const TWICE_MS = 600

type Given = { requestId: string; optionId: string; isAllowed: boolean }

const keyOf = (sessionId: string) => ["answer-command", sessionId]

/** Allows or denies the command that a chat waits to run. `always`: for all runs of its scheduled task. */
export function useAnswer({ id, asking }: Session) {
  const { node } = usePlace(id)
  // That it was answered is in the session itself, which the node sends.
  const answer = useMutation({
    mutationKey: keyOf(id),
    mutationFn: ({ requestId, optionId }: Given) =>
      node.request("session/answer", { sessionId: id, requestId, answer: { kind: "option", optionId } }),
  })
  const last = useRef(-TWICE_MS)
  const give = (press: MouseEvent, isAllowed: boolean | "always") => {
    if (!asking?.command || press.timeStamp - last.current < TWICE_MS) return
    last.current = press.timeStamp
    const { allow, reject, always = allow } = asking.command
    const optionId = isAllowed === "always" ? always : isAllowed ? allow : reject
    answer.mutate({ requestId: asking.requestId, optionId, isAllowed: isAllowed !== false })
  }
  const isGiven = !answer.isError && answer.variables?.requestId === asking?.requestId
  return { give, isGiven: isGiven && asking !== undefined }
}

/** What it was answered here last, also in the dialog. */
export function useAnswered({ id }: Session): Given | undefined {
  return useMutationState({
    filters: { mutationKey: keyOf(id), status: "success" },
    select: ({ state }) => state.variables as Given,
  }).at(-1)
}

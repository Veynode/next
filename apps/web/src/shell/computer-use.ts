import { queryOptions, useMutation } from "@tanstack/react-query"
import { useMode } from "@veynode/navigation/react"

import { type Place, placeKey } from "../data/nodes"
import { nodeMutation } from "../data/queries"
import { useAppNavigator } from "../navigation"

/** What that computer still wants. The person gives a permission in its system's settings, and comes back. */
export const computerUseQuery = (place: Place) =>
  queryOptions({
    queryKey: ["computer-use", placeKey(place)],
    queryFn: () => place.node.request("computer_use/status", {}),
    enabled: place.view.status === "online",
    refetchOnWindowFocus: true,
  })

type ComputerUser = { sessionId: string; isBlocked: boolean }

/** The chats whose agents use that computer, or the one that wanted to and has no permission. They may be of another one. */
export function computerUsers({ view: { status, computerUse } }: Place): ComputerUser[] {
  if (status !== "online" || !computerUse) return []
  const { sessionId, others = [], missing } = computerUse
  return [sessionId, ...others].map((id) => ({ sessionId: id, isBlocked: missing !== undefined }))
}

/** Without a chat it ends them all. */
export function useStopComputerUse({ node: there }: Place, sessionId?: string) {
  const { mutate, isPending } = useMutation(nodeMutation("computer_use/stop", there))
  return { stop: () => mutate(sessionId === undefined ? {} : { sessionId }), isStopping: isPending }
}

/** Goes to where Settings says how to give the permissions. */
export function useComputerUseSettings(): () => void {
  const navigator = useAppNavigator()
  const phone = useMode() === "stack"
  return () => {
    if (phone) navigator.to("/settings/computer-use", {})
    else navigator.openOverlay("settings", { param: "computer-use" })
  }
}

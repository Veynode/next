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

/** The chat whose agent uses that computer, or wanted to and has no permission. */
export function computerUser({ view: { status, computerUse, sessions } }: Place) {
  const session = computerUse && sessions.find(({ id }) => id === computerUse.sessionId)
  return status === "online" && session ? { session, isBlocked: computerUse.missing !== undefined } : undefined
}

export function useStopComputerUse({ node: there }: Place) {
  const { mutate, isPending } = useMutation(nodeMutation("computer_use/stop", there))
  return { stop: () => mutate({}), isStopping: isPending }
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

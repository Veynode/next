import { queryOptions, useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query"
import { SIGN_IN_WAYS_SINCE } from "@veynode/protocol"

import { type Place, placeKey } from "../data/nodes"
import { sessionPages, useAppNavigator } from "../navigation"

/** The agents there could be on that computer. The person may install one or sign in elsewhere, and come back. */
export const agentsQuery = (place: Place) =>
  queryOptions({
    queryKey: ["agents", placeKey(place)],
    queryFn: () => place.node.readAgents(),
    refetchOnWindowFocus: true,
  })

/**
 * What the dialog is opened for: `new`, the agent has just come and the person did not ask for a sign-in; `chat`, one
 * of its chats could not go on; `key`, the same with the key it has.
 */
export type SignInFor = "new" | "chat" | "key"

/** The `param` of the overlay `agent-sign-in`. */
export const signInParam = (place: Place, agent: string, why?: SignInFor) =>
  [agent, placeKey(place), ...(why ? [why] : [])].join(":")

/** Opens the dialog that signs in to an agent. For a computer from before that, a terminal there. */
export function useAgentSignIn(place: Place) {
  const { node, view } = place
  const navigator = useAppNavigator()
  const { mutate, isPending } = useMutation({
    mutationFn: (id: string) => node.request("agent/sign_in", { id }),
    onSuccess: (terminal) =>
      terminal && navigator.navigate(navigator.href(sessionPages.session, { sessionId: terminal.id })),
  })
  const signIn = (id: string, why?: SignInFor) =>
    view.protocol >= SIGN_IN_WAYS_SINCE
      ? navigator.openOverlay("agent-sign-in", { param: signInParam(place, id, why) })
      : mutate(id)
  return { signIn, isPending }
}

/** Has an agent on that computer update itself, with nothing to see but that it goes on: on each page that shows it. */
export function useAgentUpdate(place: Place, id: string) {
  const queries = useQueryClient()
  const mutationKey = ["agent-update", placeKey(place), id]
  const { mutate } = useMutation({
    mutationKey,
    mutationFn: () => place.node.request("agent/update", { id }),
    // The button goes on until the new version is there to be seen.
    onSettled: () => queries.invalidateQueries(agentsQuery(place)),
  })
  return { update: () => mutate(), isUpdating: useIsMutating({ mutationKey }) > 0 }
}

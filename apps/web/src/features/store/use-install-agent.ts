import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query"
import type { StoreAgent } from "@veynode/protocol"

import { type Place, placeKey } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { agentsQuery } from "../agents/queries"

/** Gets an agent for that computer. Then the person signs in, unless they are. It goes on when the dialog is closed. */
export function useInstallAgent(place: Place, { id }: Pick<StoreAgent, "id">) {
  const navigator = useAppNavigator()
  const queries = useQueryClient()
  const mutationKey = ["agent-install", placeKey(place), id]
  const { mutate } = useMutation({
    mutationKey,
    mutationFn: async () => {
      // It may be on its way out.
      await place.node.settle()
      await place.node.request("agent/install", { id })
      return (await queries.fetchQuery(agentsQuery(place))).find((one) => one.id === id)
    },
    onSuccess: async (agent) => {
      await queries.invalidateQueries({ queryKey: ["agent-store", placeKey(place)] })
      // Only while the person looks at it: `mutate` below asks for that.
      return agent
    },
  })
  return {
    install: () =>
      mutate(undefined, {
        onSuccess: (agent) => {
          if (agent?.signedIn === false) navigator.openOverlay("agent-sign-in", { param: `${id}:${placeKey(place)}` })
        },
      }),
    isInstalling: useIsMutating({ mutationKey }) > 0,
  }
}

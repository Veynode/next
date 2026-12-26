import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query"
import type { StoreAgent } from "@veynode/protocol"

import { type Place, placeKey } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { agentsQuery, signInParam } from "../../shell/agent-sign-in"
import { signInsQuery } from "../agents/queries"

/**
 * Gets an agent for that computer. Then the person is asked to sign in, unless they are: also where the agent begins a
 * chat without, as it then fails at the first message. It goes on when the dialog is closed.
 */
export function useInstallAgent(place: Place, { id, installed }: Pick<StoreAgent, "id" | "installed">) {
  const navigator = useAppNavigator()
  const queries = useQueryClient()
  const mutationKey = ["agent-install", placeKey(place), id]
  const { mutate } = useMutation({
    mutationKey,
    mutationFn: async () => {
      // It may be on its way out.
      await place.node.settle()
      await place.node.request("agent/install", { id })
      const agent = (await queries.fetchQuery(agentsQuery(place))).find((one) => one.id === id)
      if (installed !== undefined || !agent) return false
      if (agent.signedIn === false) return true
      // It is there all the same when it does not say.
      const ways = await queries.fetchQuery(signInsQuery(place, id)).catch(() => [])
      // A key without a name is only what is left when it says nothing.
      return ways.some((way) => way.place !== "key" || (way.variables?.length ?? 0) > 0)
    },
    onSuccess: () => queries.invalidateQueries({ queryKey: ["agent-store", placeKey(place)] }),
  })
  return {
    install: () =>
      mutate(undefined, {
        // Only while the person looks at it.
        onSuccess: (asks) => {
          if (asks) navigator.openOverlay("agent-sign-in", { param: signInParam(place, id, "new") })
        },
      }),
    isInstalling: useIsMutating({ mutationKey }) > 0,
  }
}

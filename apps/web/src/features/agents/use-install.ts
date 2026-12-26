import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "@veynode/ui"

import { Disconnected } from "../../data/link"
import { type Place, placeKey } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { agentsQuery, useAgentSignIn } from "../../shell/agent-sign-in"
import { tell } from "../../shell/tell"
import { useSessionLink } from "./session-link"

/**
 * Gets an agent that Veynode knows by itself for that computer, with nothing to see but that it goes on: on each page
 * that shows it. When that fails, the person can do it in a terminal, where they see all of it and can answer.
 */
export function useInstall(place: Place, { id, name }: { id: string; name: string }) {
  const { node, view } = place
  const navigator = useAppNavigator()
  const linkTo = useSessionLink()
  const queries = useQueryClient()
  const mutationKey = ["agent-install", placeKey(place), id]
  const { signIn } = useAgentSignIn(place)
  const openTerminal = async () => {
    const terminal = await node.request("agent/install", { id, inTerminal: true })
    if (terminal) navigator.navigate(linkTo(terminal.id))
  }
  const { mutate } = useMutation({
    mutationKey,
    mutationFn: async () => {
      try {
        // A Veynode from before has only the terminal.
        const terminal = await node.request("agent/install", { id })
        if (terminal) navigator.navigate(linkTo(terminal.id))
      } catch (error) {
        if (!(error instanceof Error) || error instanceof Disconnected) throw error
        const [title, ...why] = error.message.split(": ")
        toast.offer(title || `${name} could not be installed`, "Open terminal", () => void openTerminal().catch(tell), {
          sticker: "terminal",
          detail: why.join(": ") || undefined,
        })
      }
    },
    // The button goes on until the page knows that it is there.
    onSettled: () => queries.invalidateQueries(agentsQuery(place)),
  })
  /** Only while the person looks at it. */
  const askToSignIn = () => {
    const agent = queries.getQueryData(agentsQuery(place).queryKey)?.find((one) => one.id === id)
    if (agent?.installed && agent.signsIn && agent.signedIn === false) signIn(id, "new")
  }
  return {
    install: () => mutate(undefined, { onSuccess: askToSignIn }),
    isInstalling: useIsMutating({ mutationKey }) > 0,
    canInstall: view.status === "online",
  }
}

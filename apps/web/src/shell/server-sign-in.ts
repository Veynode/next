import { useMutation } from "@tanstack/react-query"
import type { McpServerInfo, Params } from "@veynode/protocol"
import { toast } from "@veynode/ui"

import { type Place, placeKey } from "../data/nodes"
import { GLOBAL, isGlobal, useAppNavigator } from "../navigation"
import { paramOf } from "./tab-param"

type Client = Params<"server/sign_in">["client"]

/** A sign-in ends at an address that only that computer has: from elsewhere it goes on in a browser tab of it. */
export const canSignIn = ({ isHere, view }: Place): boolean => isHere || view.global !== undefined

/**
 * Signs the person in to an MCP server of that computer, on a page of the service's own. That sends them back to the
 * node, which says in its list of servers that it is done.
 */
export function useServerSignIn(place: Place | undefined, options: { onSuccess?: () => void } = {}) {
  const navigator = useAppNavigator()
  const askClient = (name: string) =>
    place && navigator.openOverlay("server-client", { param: `${placeKey(place)} ${name}` })
  const { mutate, ...signing } = useMutation({
    mutationFn: async ({ name, client }: { name: string; client?: Client }) => {
      if (!place) throw new Error("This computer is not connected")
      const { isHere, node, view } = place
      // A browser lets a page open a tab right after a press, and not once the service has answered.
      const tab = isHere ? window.open("", "_blank") : null
      // What comes into it has nothing to do with this page.
      if (tab) tab.opener = null
      const page = await node.request("server/sign_in", { name, ...(client && { client }) }).catch((error: Error) => {
        tab?.close()
        throw error
      })
      if (page === null) {
        tab?.close()
        askClient(name)
      } else if (tab) tab.location.replace(page)
      else if (isHere) {
        const open = () => window.open(page, "_blank", "noopener,noreferrer")
        toast.offer(`Sign in to ${name}`, "Open", open, { sticker: "cloud", detail: "Its tools need your account" })
      } else {
        const sessionId = view.global!.session.id
        const tabId = await node.request("bench/open", { sessionId, kind: "web", url: page })
        const replace = navigator.getState().stack.some(isGlobal)
        navigator.to(GLOBAL, {}, { search: { tab: paramOf(sessionId, tabId) }, replace })
      }
    },
    ...options,
  })
  const signIn = ({ name, needsClient }: McpServerInfo) =>
    needsClient === undefined ? mutate({ name }) : askClient(name)
  return { ...signing, signIn, signInAs: mutate }
}

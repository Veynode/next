import { useMutation } from "@tanstack/react-query"
import type { McpServerInfo, Params } from "@veynode/protocol"
import { toast } from "@veynode/ui"

import { node } from "../data/node"
import { useAppNavigator } from "../navigation"

type Client = Params<"server/sign_in">["client"]

/**
 * Signs the person in to an MCP server of the computer the page comes from, on a page of the service's own. That sends
 * them back to the node, which says in its list of servers that it is done.
 */
export function useServerSignIn(options: { onSuccess?: () => void } = {}) {
  const navigator = useAppNavigator()
  const { mutate, ...signing } = useMutation({
    mutationFn: async ({ name, client }: { name: string; client?: Client }) => {
      // A browser lets a page open a tab right after a press, and not once the service has answered.
      const tab = window.open("", "_blank")
      // What comes into it has nothing to do with this page.
      if (tab) tab.opener = null
      const page = await node.request("server/sign_in", { name, ...(client && { client }) }).catch((error: Error) => {
        tab?.close()
        throw error
      })
      if (page === null) {
        tab?.close()
        navigator.openOverlay("server-client", { param: name })
      } else if (tab) tab.location.replace(page)
      else {
        const open = () => window.open(page, "_blank", "noopener,noreferrer")
        toast.offer(`Sign in to ${name}`, "Open", open, { sticker: "cloud", detail: "Its tools need your account" })
      }
    },
    ...options,
  })
  const signIn = ({ name, needsClient }: McpServerInfo) =>
    needsClient === undefined ? mutate({ name }) : navigator.openOverlay("server-client", { param: name })
  return { ...signing, signIn, signInAs: mutate }
}

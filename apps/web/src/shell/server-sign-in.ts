import { useMutation } from "@tanstack/react-query"
import { engineOf, type McpServerInfo, type Params, SIGNS_IN_TABS } from "@veynode/protocol"
import { toast } from "@veynode/ui"

import { nodes } from "../data/node"
import { type Place, placeKey } from "../data/nodes"
import { GLOBAL, isGlobal, useAppNavigator } from "../navigation"
import { paramOf } from "./tab-param"

type Client = Params<"server/sign_in">["client"]
type Asked = { place: Place | undefined; name: string; client?: Client }

const hasBrowser = ({ view: { webEngines, config } }: Place): boolean =>
  webEngines !== undefined && engineOf(webEngines, config.web) !== undefined

/**
 * Why the person cannot sign in to a server of that computer from here, and what to do. Undefined: they can. A sign-in
 * ends at an address that only that computer has, so from elsewhere its page is in a browser there.
 */
export function whyNoSignIn(place: Place): string | undefined {
  const { isHere, name, view } = place
  if (isHere) return undefined
  if (view.protocol < SIGNS_IN_TABS || !view.global) return `Open Veynode on ${name} itself to sign in.`
  return hasBrowser(place) ? undefined : `Get a browser for ${name} in Settings, Browser, to sign in from here.`
}

/** Where the person pressed Sign in last, and by the tab it goes on in. */
let askedAt: string | undefined
const cameFrom = new Map<string, string>()
/** Where the person was before that tab, if it was on this page. */
export function takeCameFrom(tabId: string): string | undefined {
  const url = cameFrom.get(tabId)
  cameFrom.delete(tabId)
  return url
}

/** Signs in to a server of any computer. */
function useSigningIn(options: { onSuccess?: () => void } = {}) {
  const navigator = useAppNavigator()
  const askClient = (place: Place, name: string) =>
    navigator.openOverlay("server-client", { param: `${placeKey(place)} ${name}` })
  const { mutate, ...signing } = useMutation({
    mutationFn: async ({ place, name, client }: Asked) => {
      if (!place) throw new Error("This computer is not connected")
      const { isHere, node, view } = place
      const params = { name, ...(client && { client }) }
      if (!isHere) {
        const from = navigator.getState().stack.at(-1)?.key
        const tabId = await node.request("server/sign_in_tab", params)
        if (tabId === null) return askClient(place, name)
        const { stack } = navigator.getState()
        // Who has gone elsewhere meanwhile stays there, and finds it in Tabs.
        if (stack.at(-1)?.key !== from) return
        if (askedAt !== undefined) cameFrom.set(tabId, askedAt)
        const search = { tab: paramOf(view.global!.session.id, tabId) }
        return navigator.to(GLOBAL, {}, { search, replace: stack.some(isGlobal) })
      }
      // A browser lets a page open a tab right after a press, and not once the service has answered.
      const tab = window.open("", "_blank")
      // What comes into it has nothing to do with this page.
      if (tab) tab.opener = null
      const page = await node.request("server/sign_in", params).catch((error: Error) => {
        tab?.close()
        throw error
      })
      if (page === null) {
        tab?.close()
        askClient(place, name)
      } else if (tab) tab.location.replace(page)
      else {
        const open = () => window.open(page, "_blank", "noopener,noreferrer")
        toast.offer(`Sign in to ${name}`, "Open", open, { sticker: "cloud", detail: "Its tools need your account" })
      }
    },
    ...options,
  })
  const signIn = (place: Place, { name, needsClient }: Pick<McpServerInfo, "name" | "needsClient">) => {
    const { stack, overlays, url } = navigator.getState()
    // From the tab of one that came to nothing it goes on from where that was.
    if (!stack.some(isGlobal) || overlays.length > 0) askedAt = url
    if (needsClient === undefined) mutate({ place, name })
    else askClient(place, name)
  }
  return { ...signing, signIn, mutate }
}

/**
 * Signs the person in to an MCP server of that computer, on a page of the service's own. That sends them back to the
 * node, which says in its list of servers that it is done.
 */
export function useServerSignIn(place: Place | undefined, options?: { onSuccess?: () => void }) {
  const { signIn, mutate, ...signing } = useSigningIn(options)
  return {
    ...signing,
    signIn: (server: Pick<McpServerInfo, "name" | "needsClient">) => place && signIn(place, server),
    signInAs: (name: string, client: NonNullable<Client>) => mutate({ place, name, client }),
  }
}

/** Opens a tab. Where that is an App whose server wants the person to sign in first, it offers them that. */
export function useOpenTabThere() {
  const { signIn } = useSigningIn()
  return async (params: Params<"bench/open">): Promise<string> => {
    const { node } = nodes.of(params.sessionId)
    try {
      return await node.request("bench/open", params)
    } catch (error) {
      const place = nodes.of(params.sessionId)
      const server = params.kind === "entry" && place.view.servers.find(({ name }) => name === params.server)
      if (!server || server.status !== "sign_in" || whyNoSignIn(place) !== undefined) throw error
      const about = { sticker: "cloud", detail: "Its Apps need your account" } as const
      toast.offer(`Not signed in to ${server.name}`, "Sign in", () => signIn(place, server), about)
      // It is told.
      throw new DOMException("", "AbortError")
    }
  }
}

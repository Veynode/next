import { useMutation } from "@tanstack/react-query"
import { engineOf, type McpServerInfo, type Params, SIGNS_IN_TABS } from "@veynode/protocol"
import { toast } from "@veynode/ui"

import { nodes } from "../data/node"
import { type Place, placeKey } from "../data/nodes"
import { GLOBAL, isGlobal, useAppNavigator } from "../navigation"
import { paramOf } from "./tab-param"

type Client = Params<"server/sign_in">["client"]
type Server = Pick<McpServerInfo, "name" | "needsClient">
/** `from`: the address the person comes back to once it is over. Those who begin in Tabs have none, and stay there. */
type Asked = { place: Place | undefined; name: string; client?: Client; from: string | undefined }

const CLIENT_DIALOG = "server-client"

export const hasBrowser = ({ view: { webEngines, config } }: Place): boolean =>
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

/** Where to come back to, by the tab the sign-in goes on in. */
const cameFrom = new Map<string, string>()
export const cameFromOf = (tabId: string): string | undefined => cameFrom.get(tabId)
/** The same, of the sign-in that the dialog for a client is open for. */
let clientFrom: Asked["from"]

/** Whether the person is at it in a tab there, on whichever device they began. */
const goesOn = ({ isHere, view }: Place, server: string): boolean =>
  !isHere &&
  view.global?.bench.tabs.some(
    (tab) => tab.kind === "web" && tab.signIn?.server === server && tab.signIn.is === "going",
  ) === true

/** Signs in to a server of any computer. */
function useSigningIn(options: { onSuccess?: () => void } = {}) {
  const navigator = useAppNavigator()
  const askClient = (place: Place, name: string, from: Asked["from"]) => {
    clientFrom = from
    navigator.openOverlay(CLIENT_DIALOG, { param: `${placeKey(place)} ${name}` })
  }
  const { mutate, ...signing } = useMutation({
    mutationFn: async ({ place, name, client, from }: Asked) => {
      if (!place) throw new Error("This computer is not connected")
      const { isHere, node, view } = place
      const params = { name, ...(client && { client }) }
      if (!isHere) {
        const page = navigator.getState().stack.at(-1)?.key
        const tabId = await node.request("server/sign_in_tab", params)
        if (tabId === null) return askClient(place, name, from)
        const { stack, overlays } = navigator.getState()
        // Who has gone elsewhere meanwhile stays there, and finds it in Tabs.
        if (stack.at(-1)?.key !== page) return
        if (from !== undefined) cameFrom.set(tabId, from)
        // Or Back would lead from the tab to it.
        if (overlays.at(-1)?.id === CLIENT_DIALOG) navigator.closeOverlay()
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
        askClient(place, name, from)
      } else if (tab) tab.location.replace(page)
      else {
        const open = () => window.open(page, "_blank", "noopener,noreferrer")
        toast.offer(`Sign in to ${name}`, "Open", open, { sticker: "cloud", detail: "Its tools need your account" })
      }
    },
    ...options,
  })
  const signIn = (place: Place, { name, needsClient }: Server) => {
    const { stack, overlays, url } = navigator.getState()
    const from = !stack.some(isGlobal) || overlays.length > 0 ? url : undefined
    if (needsClient === undefined || goesOn(place, name)) mutate({ place, name, from })
    else askClient(place, name, from)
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
    signIn: (server: Server) => place && signIn(place, server),
    signInAs: (name: string, client: NonNullable<Client>) => mutate({ place, name, client, from: clientFrom }),
    /** After one in that tab came to nothing. The computer still has the client, if there was one. */
    signInAgain: (name: string, tabId: string) => mutate({ place, name, from: cameFrom.get(tabId) }),
  }
}

/** Signs in to a server of the chat's computer, by its name: the agent asked for that. */
export function useSignInFromChat(sessionId: string) {
  const { signIn } = useSigningIn()
  return (name: string) => {
    const place = nodes.of(sessionId)
    const server = place.view.servers.find((one) => one.name === name)
    if (!server) return toast.error(`${name} is not there any more`, { sticker: "cloud" })
    const whyNot = whyNoSignIn(place)
    if (whyNot !== undefined) return toast.error("You cannot sign in from here", { sticker: "cloud", detail: whyNot })
    signIn(place, server)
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
      if (params.kind !== "entry") throw error
      const place = params.of === undefined ? nodes.of(params.sessionId) : nodes.at(params.of)
      const server = place?.view.servers.find(({ name }) => name === params.server)
      if (!place || !server || server.status !== "sign_in" || whyNoSignIn(place) !== undefined) throw error
      const about = { sticker: "cloud", detail: "Its Apps need your account" } as const
      toast.offer(
        `Not signed in to ${server.name}${params.of === undefined ? "" : ` on ${place.name}`}`,
        "Sign in",
        () => signIn(place, server),
        about,
      )
      // It is told.
      throw new DOMException("", "AbortError")
    }
  }
}

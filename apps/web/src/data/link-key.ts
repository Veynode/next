import { LINK_PROTOCOL } from "@veynode/protocol"

import { HOSTED } from "./hosted"

/**
 * What this computer's node wants to know before it says anything: other programs can pretend to be this page, and only
 * the person's own can read it. `vn` puts it into the address it prints, behind the `#`, which goes to no server.
 */
const KEY = "veynode-link-key"
/** The one from the address. Any web page can lead here with one, so it is kept only once the node took it. */
let taken = ""

/** It in what a person has copied, which may be more than the address. */
export const keyIn = (text: string): string | undefined => /#key=[\w-]+/.exec(text)?.[0]

/** As if the person had opened that address: see `takeKey`. */
export function openWith(key: string): void {
  location.hash = key
}

/** Takes it out of the address. To be called before the stack reads that. */
export function takeKey(): void {
  // A gateway's page asks no node for itself.
  if (HOSTED) return
  // Put into the address bar of a page that is open, it does not load that anew.
  addEventListener("popstate", () => {
    if (keyIn(location.hash)) location.reload()
  })
  const key = keyIn(location.hash)?.slice("#key=".length)
  if (key === undefined) return
  taken = key
  history.replaceState(history.state, "", location.pathname + location.search)
}

/** What the node said to it. */
export function judgeKey(isRight: boolean): void {
  if (!isRight) taken = ""
  if (taken === "") return
  try {
    localStorage.setItem(KEY, taken)
  } catch {
    // Storage is off: it lasts as long as the page does.
  }
}

/** Whether a node let this browser in before: there is one on this computer, or was. */
export function hasKey(): boolean {
  try {
    return localStorage.getItem(KEY) !== null
  } catch {
    return false
  }
}

/** To the node, and through it to the other computers. Read for each connection: another tab may have got the key. */
export function openLink(computer?: string): WebSocket {
  let key = taken
  try {
    key ||= localStorage.getItem(KEY) ?? ""
  } catch {}
  const address = computer === undefined ? "/link" : `/link?${new URLSearchParams({ computer })}`
  return key === "" ? new WebSocket(address) : new WebSocket(address, [LINK_PROTOCOL, key])
}

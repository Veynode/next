import { isLocalAddress, serverOfKey } from "@veynode/protocol"
import { useSetAtom } from "jotai"
import type { MouseEvent } from "react"

import { usePlace, usePlaceAt } from "../../data/node"
import { isPlaceHeld, type Place } from "../../data/nodes"
import { type AskedLink, askedLinkAtom } from "./asked-link"
import { useOpenTab } from "./use-tabs"

export const OUTSIDE = "Open in my browser"
export const openOutside = (url: string) => void window.open(url, "_blank", "noopener,noreferrer")

/** Without what everybody knows: a browser shows an address so too. */
export const shortAddress = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").replace(/^([^/?#]+)\/$/, "$1")

/** Where a link of a session, or of an App in it, can be opened. */
export function useWaysOut({ sessionId, url, server }: AskedLink) {
  const place = usePlace(sessionId)
  const of = server === undefined ? undefined : serverOfKey(server).of
  return waysOutOf(url, place, of !== undefined, usePlaceAt(of))
}

/**
 * `its`: the other computer that the App is on, if it `isElsewhere`. Its `localhost` is that one, whose page then goes
 * into its own Global, with the id `there`. Without a way there `why` says so.
 */
export function waysOutOf(
  url: string,
  place: Place,
  isElsewhere: boolean,
  its: Place | undefined,
): { inside: boolean; outside: boolean; there?: { name: string; global: string }; why?: string } {
  if (!isElsewhere || !isLocalAddress(url)) return waysOut(place.view.webEngines !== undefined, place.isHere, url)
  const outside = its?.isHere === true
  const global = its?.view.global?.session.id
  const isReady = its !== undefined && isPlaceHeld(its)
  if (isReady && its.view.webEngines && global !== undefined)
    return { inside: false, outside, there: { name: its.name, global } }
  const name = its?.name ?? "another computer"
  if (outside) return { inside: false, outside }
  const why = isReady ? "has nothing that shows web pages" : "is not connected now"
  return { inside: false, outside, why: `This address is on ${name}, which ${why}.` }
}

const waysOut = (hasWeb: boolean, isHere: boolean, url = "") => ({
  /** Not before its computer has said what shows web pages there. */
  inside: hasWeb,
  /** On another device `localhost` is that device. */
  outside: isHere || !isLocalAddress(url),
})

/**
 * For `onClick` around what belongs to a session: a link to a website opens where the person says. What has only one
 * place to go goes there at once, and with a key held down it is the browser's, as anywhere.
 */
export function useLinks(sessionId: string) {
  const { isHere, view } = usePlace(sessionId)
  const open = useOpenTab(sessionId)
  const ask = useSetAtom(askedLinkAtom)
  return (event: MouseEvent) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const link = (event.target as Element).closest<HTMLAnchorElement>("a[target=_blank]")
    if (!link || !/^https?:/.test(link.href)) return
    const url = link.href
    const { inside, outside } = waysOut(view.webEngines !== undefined, isHere, url)
    if (!inside) return
    event.preventDefault()
    if (!outside) return open({ kind: "web", url })
    // A long link takes several lines. With the keyboard none of them was pressed.
    const { clientX: x, clientY: y } = event
    const line = [...link.getClientRects()].find((one) => y >= one.top && y <= one.bottom && x >= one.left)
    const at = line ? new DOMRect(x, line.top, 0, line.height) : link.getBoundingClientRect()
    ask({ sessionId, url, at })
  }
}

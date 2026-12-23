import { isLocalAddress } from "@veynode/protocol"
import { atom, useSetAtom } from "jotai"
import type { MouseEvent } from "react"

import { usePlace } from "../../data/node"
import { useOpenTab } from "./use-tabs"

export const OUTSIDE = "Open in my browser"
export const openOutside = (url: string) => void window.open(url, "_blank", "noopener,noreferrer")

/** A link that is to be opened beside this session or in the person's own browser. */
export type AskedLink = {
  sessionId: string
  url: string
  /** The line that was pressed. Without it an App asks, whose link has no place on this page. */
  at?: DOMRect
}
/** What the menu or the dialog of LinkMenu.tsx is about. An address does not say it: it can have a secret in it. */
export const askedLinkAtom = atom<AskedLink | undefined>(undefined)

/** Where a link of a session can be opened. */
export function useWaysOut(sessionId: string, url: string | undefined) {
  const { isHere, view } = usePlace(sessionId)
  return waysOut(view.webEngines !== undefined, isHere, url)
}

const waysOut = (hasWeb: boolean, isHere: boolean, url = "") => ({
  /** Not of a computer with an older Veynode. */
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

import { useAtomValue, useSetAtom } from "jotai"
import { type CSSProperties, type MouseEvent, useEffect, useRef, useState } from "react"

import { windowBridge } from "../../../data/web"
import { anchorOf, drawnAtom, overAtom, type PageHere, pagesHereAtom } from "./here"
import { sightOf } from "./pick"

type WebviewElement = HTMLElement & { getWebContentsId: () => number }

/**
 * The web pages that the window of `vn desktop` has itself. A webview that is moved in the page loads anew, so all of
 * them stay here, and each is drawn over the box of its tab.
 */
export function WebViews() {
  const pages = useAtomValue(pagesHereAtom)
  // In the order of their tabs' ids, which does not change: one that is moved in here loads anew too.
  return pages.toSorted((a, b) => (a.tabId < b.tabId ? -1 : 1)).map((page) => <WebView key={page.tabId} {...page} />)
}

function WebView({ tabId, live }: PageHere) {
  const drawn = useAtomValue(drawnAtom)[tabId]
  const setOver = useSetAtom(overAtom)
  const frame = useRef<HTMLWebViewElement>(null)
  const bridge = windowBridge()!
  useEffect(() => {
    const webview = frame.current as unknown as WebviewElement
    const start = () => void live.open({ bridge, page: webview.getWebContentsId() })
    const over = () => live.fail("The page has ended")
    const broken = () => live.fail("The page has crashed")
    webview.addEventListener("dom-ready", start, { once: true })
    webview.addEventListener("destroyed", over)
    webview.addEventListener("render-process-gone", broken)
    return () => {
      webview.removeEventListener("dom-ready", start)
      webview.removeEventListener("destroyed", over)
      webview.removeEventListener("render-process-gone", broken)
    }
  }, [bridge, live])
  const [hasFocus, setFocus] = useState(false)
  const { width = 1280, height = 800, scale = 1, corners, isTouched = false } = drawn ?? {}
  const corner = (isIn: boolean | undefined) => (isIn ? "var(--corner-sheet)" : "0px")
  const anchor = anchorOf(tabId)
  return (
    <div
      data-webview=""
      inert={!drawn}
      // Over the pages of a narrow window, which lie on each other by their depth, and under what stands on a page.
      className="fixed z-5 overflow-clip"
      style={
        {
          positionAnchor: anchor,
          borderRadius: `0px 0px ${corner(corners?.right)} ${corner(corners?.left)}`,
          ...(drawn
            ? { top: "anchor(top)", left: "anchor(left)", width: "anchor-size(width)", height: "anchor-size(height)" }
            : // It goes on, and a page that is not drawn at all does not.
              { top: 0, left: 0, width: 1, height: 1, opacity: 0, pointerEvents: "none" }),
        } as CSSProperties
      }
    >
      <webview
        ref={frame}
        id={tabId}
        src="about:blank"
        partition={bridge.partition}
        // React has it as a boolean, and then does not write it.
        allowpopups={"true" as never}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        style={{ display: "inline-flex", width, height, transformOrigin: "0 0", scale: `${scale}` }}
      />
      {isTouched && !hasFocus && (
        // With the focus elsewhere, Electron forgets the finger as it is put down, and the first tap comes to nothing.
        <div
          className="absolute inset-0"
          onClick={(e) => {
            frame.current?.focus()
            const { x, y } = placeIn(e, scale)
            const press = ({ scale: zoom }: { scale: number }) => {
              for (const type of ["mousePressed", "mouseReleased"])
                live.tell("Input.dispatchMouseEvent", { type, x: x / zoom, y: y / zoom, button: "left", clickCount: 1 })
            }
            void sightOf(live).then(press, () => {})
          }}
          onWheel={(e) => {
            const roll = { type: "mouseWheel", ...placeIn(e, scale), deltaX: e.deltaX, deltaY: e.deltaY }
            live.tell("Input.dispatchMouseEvent", roll)
          }}
        />
      )}
      <div ref={(over) => setOver((all) => ({ ...all, [tabId]: over ?? undefined }))} className="contents" />
    </div>
  )
}

function placeIn({ clientX, clientY, currentTarget }: MouseEvent, scale: number) {
  const { left, top } = currentTarget.getBoundingClientRect()
  return { x: (clientX - left) / scale, y: (clientY - top) / scale }
}

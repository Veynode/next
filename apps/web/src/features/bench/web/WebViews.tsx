import { useAtomValue, useSetAtom } from "jotai"
import { type CSSProperties, type MouseEvent, type PointerEvent, useEffect, useEffectEvent, useRef } from "react"

import { windowBridge } from "../../../data/web"
import { anchorOf, drawnAtom, overAtom, type PageHere, pagesHereAtom } from "./here"
import type { LivePage } from "./page"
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
        style={{ display: "inline-flex", width, height, transformOrigin: "0 0", scale: `${scale}` }}
      />
      {isTouched && <Finger live={live} scale={scale} onPress={() => frame.current?.focus()} />}
      <div ref={(over) => setOver((all) => ({ ...all, [tabId]: over ?? undefined }))} className="contents" />
    </div>
  )
}

const FINGER = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26"><circle cx="13" cy="13" r="11" fill="#8886" stroke="#fff" stroke-width="1.5"/></svg>',
)}") 13 13, pointer`

/**
 * Over a page that is shown as on a phone: the person's mouse is a finger there. Chromium can do that by itself
 * (`Emulation.setEmitTouchEventsForMouse`), but then it is one in all of the window, also outside of the page.
 */
function Finger({ live, scale, onPress }: { live: LivePage; scale: number; onPress: () => void }) {
  /** The finger that is down. How large the page is shown is known only a moment after that. */
  const down = useRef<{ id: number; zoom: Promise<number> }>(undefined)
  const zoomOf = () =>
    sightOf(live).then(
      ({ scale }) => scale,
      () => 1,
    )
  const touch = (type: string, e: PointerEvent, zoom: Promise<number>) => {
    const { x, y } = placeIn(e, scale)
    const isOver = type === "touchEnd" || type === "touchCancel"
    void zoom.then((zoom) =>
      live.tell("Input.dispatchTouchEvent", { type, touchPoints: isOver ? [] : [{ x: x / zoom, y: y / zoom }] }),
    )
  }
  const over = useRef<HTMLDivElement>(null)
  const wheel = useEffectEvent((e: WheelEvent, pinch: ReturnType<typeof pinchOn>) => {
    e.preventDefault()
    const at = placeIn({ clientX: e.clientX, clientY: e.clientY, currentTarget: over.current! }, scale)
    // So a browser tells of two fingers on a trackpad that go apart.
    if (e.ctrlKey) return void pinch(at, Math.exp(-e.deltaY / 100), scale)
    live.tell("Input.dispatchMouseEvent", { type: "mouseWheel", ...at, deltaX: e.deltaX, deltaY: e.deltaY })
  })
  useEffect(() => {
    const el = over.current!
    const pinch = pinchOn(live)
    // React's own could not keep the window from being zoomed as well.
    const hear = (e: WheelEvent) => wheel(e, pinch)
    el.addEventListener("wheel", hear, { passive: false })
    return () => el.removeEventListener("wheel", hear)
  }, [live])
  const lift = (type: string) => (e: PointerEvent) => {
    if (e.pointerId !== down.current?.id) return
    touch(type, e, down.current.zoom)
    down.current = undefined
  }
  return (
    <div
      ref={over}
      className="absolute inset-0 touch-none"
      style={{ cursor: FINGER }}
      // The page keeps the keyboard.
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        onPress()
        if (e.button !== 0 || down.current) return
        e.currentTarget.setPointerCapture(e.pointerId)
        down.current = { id: e.pointerId, zoom: zoomOf() }
        touch("touchStart", e, down.current.zoom)
      }}
      onPointerMove={(e) => {
        if (e.pointerId === down.current?.id) touch("touchMove", e, down.current.zoom)
      }}
      onPointerUp={lift("touchEnd")}
      onPointerCancel={lift("touchCancel")}
      onLostPointerCapture={lift("touchCancel")}
      onContextMenu={(e) => {
        e.preventDefault()
        const { x, y } = placeIn(e, scale)
        void zoomOf().then((zoom) => {
          const right = { x: x / zoom, y: y / zoom, button: "right", clickCount: 1 }
          for (const type of ["mousePressed", "mouseReleased"])
            live.tell("Input.dispatchMouseEvent", { type, ...right })
        })
      }}
    />
  )
}

/**
 * Shows the page larger or smaller, as two fingers do: Electron hears no pinch for a page in a webview. What is under the
 * mouse stays there. One step after the other, and what comes meanwhile is the next.
 */
function pinchOn(live: LivePage) {
  let next: { x: number; y: number; times: number } | undefined
  let isAtIt = false
  return async (at: { x: number; y: number }, times: number, scale: number) => {
    next = { ...at, times: (next?.times ?? 1) * times }
    if (isAtIt) return
    isAtIt = true
    try {
      let { scale: before } = await sightOf(live)
      while (next) {
        const { x, y, times } = next
        next = undefined
        await live.ask("Emulation.setPageScaleFactor", { pageScaleFactor: before * times })
        // The page has a say in how large and how small it can be.
        const { scale: now } = await sightOf(live)
        const by = (now / before - 1) * scale
        before = now
        const roll = { type: "mouseWheel", x: x / now, y: y / now, deltaX: x * by, deltaY: y * by }
        if (Math.abs(by) > 0.0001) await live.ask("Input.dispatchMouseEvent", roll)
      }
    } catch {
      // It is another page by now.
      next = undefined
    }
    isAtIt = false
  }
}

function placeIn(
  { clientX, clientY, currentTarget }: Pick<MouseEvent, "clientX" | "clientY" | "currentTarget">,
  scale: number,
) {
  const { left, top } = currentTarget.getBoundingClientRect()
  return { x: (clientX - left) / scale, y: (clientY - top) / scale }
}

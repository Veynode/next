import { Button, Input } from "@veynode/ui"
import { useAtom, useAtomValue } from "jotai"
import { RotateCwSquareIcon, XIcon } from "lucide-react"
import { type CSSProperties, type ReactNode, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"

import { canDecode } from "../../../shell/frames"
import { fullScale } from "../../../shell/pad/view"
import { useIsVisible } from "../../../shell/use-visible"
import { AgentPointer } from "./AgentPointer"
import { anchorOf, type Corners, drawHere, overAtom } from "./here"
import type { LivePage } from "./page"
import { RemotePage } from "./RemotePage"
import { type Size, sizesAtom, within, zoomsAtom } from "./sizes"
import { usePageView } from "./use-page"
import { usePageSound } from "./use-page-sound"

/** Around a page that is not as large as there is room. */
const MARGIN = 16
/** While the size changes, the page elsewhere hears of it so often. */
const SETTLE_MS = 120
const SHARPEST = 2
/** So much of the height has a page with a trackpad under it: see RemotePage. */
const OVER_PAD = 0.6

type Box = { width: number; height: number }

/** By how it is laid out, and not where it is seen: the bench may be on its way in. */
function cornersOf(box: HTMLElement): Corners {
  const sheet = box.closest<HTMLElement>('[data-slot="sidebar-inset"]')
  if (!sheet) return { left: false, right: false }
  let [left, top] = [0, 0]
  for (let at: Element | null = box; at instanceof HTMLElement && at !== sheet; at = at.offsetParent) {
    left += at.offsetLeft
    top += at.offsetTop
  }
  const isLow = top + box.offsetHeight >= sheet.offsetHeight - 1
  return { left: isLow && left <= 1, right: isLow && left + box.offsetWidth >= sheet.offsetWidth - 1 }
}

/**
 * The room for a page. `foot`: how much more there is under it, where the phone has something of its own. `whole`: its
 * height without a keyboard on the screen, for a page with a size of its own.
 */
function useRoomIn(box: HTMLElement | null) {
  const [room, setRoom] = useState<Box & { foot: number; whole: number; corners: Corners }>()
  useLayoutEffect(() => {
    if (!box) return
    const read = () => {
      const foot = Math.round(Number.parseFloat(getComputedStyle(box).paddingBottom))
      const [width, height] = [box.clientWidth, box.clientHeight - foot]
      if (width === 0 || height <= 0) return
      const isWriting = document.documentElement.hasAttribute("data-stack-keyboard")
      setRoom((was) => ({
        ...{ width, height, foot, corners: cornersOf(box) },
        whole: isWriting && was?.width === width ? Math.max(was.whole, height) : height,
      }))
    }
    read()
    const observer = new ResizeObserver(read)
    observer.observe(box)
    return () => observer.disconnect()
  }, [box])
  return room
}

/**
 * Where a page is seen: as large as there is room, or as a device has it, and then smaller if it has to be. `children`
 * stands over the page and is told how it is drawn. Fingers have a trackpad for one that is shown as on a computer, but
 * not while they are `isPicking` on it.
 */
export function Stage({
  tabId,
  page,
  isHere,
  isSeen,
  isPicking = false,
  dark,
  children,
}: {
  tabId: string
  page: LivePage
  isHere: boolean
  isSeen: boolean
  isPicking?: boolean
  /** What the page is told of the person's taste. Undefined: what is so on its computer. */
  dark: boolean
  children: (drawn: Box & { scale: number }) => ReactNode
}) {
  const [stage, setStage] = useState<HTMLDivElement | null>(null)
  const room = useRoomIn(stage)
  const [sizes, setSizes] = useAtom(sizesAtom)
  const { inField, stood } = usePageView(page)
  const isTouched = matchMedia("(pointer: coarse)").matches
  const isOpen = !isHere && isTouched && !(tabId in sizes)
  const asks = isOpen && stood !== undefined
  const size = asks ? { width: within(stood.width), height: within(stood.height), mobile: false } : sizes[tabId]
  const pads = !isHere && isTouched && size?.mobile === false && !isPicking
  const over = useAtomValue(overAtom)[tabId]
  const zoom = useAtomValue(zoomsAtom)[tabId] ?? 1
  const isVisible = useIsVisible()
  const watches = isSeen && isVisible
  usePageSound(page, tabId, isHere, watches)
  const set = (next: Size | undefined) => setSizes((all) => ({ ...all, [tabId]: next }))

  const larger = (px: number) => Math.round(px / zoom)
  const { width, height } =
    size ?? (room ? { width: larger(room.width), height: larger(room.height) } : { width: 0, height: 0 })
  const scale =
    pads && room
      ? Math.min(1, fullScale({ width: room.width, height: room.whole * OVER_PAD }, size))
      : size && room
        ? Math.min(1, (room.width - 2 * MARGIN) / width, Math.max(0.2, (room.whole - 2 * MARGIN) / height))
        : size
          ? 1
          : zoom

  const foot = size ? 0 : larger(room?.foot ?? 0)
  const mobile = size ? size.mobile : !isHere && isTouched
  const inLeft = !size && room?.corners.left === true
  const inRight = !size && room?.corners.right === true
  // Before the browser draws: the webview is where its tab was a moment ago.
  useLayoutEffect(() => {
    if (!isHere || !isSeen || width === 0) return
    drawHere(tabId, { width, height, scale, corners: { left: inLeft, right: inRight }, isTouched: mobile })
  }, [tabId, isHere, isSeen, width, height, scale, inLeft, inRight, mobile])
  useLayoutEffect(() => (isHere && isSeen ? () => drawHere(tabId, undefined) : undefined), [tabId, isHere, isSeen])

  const isCramped = room !== undefined && room.height < room.whole
  /** Nothing is on its way that it would have to wait for. */
  const isFirst = useRef(true)
  const shape = useEffectEvent(() => {
    const sharp = Math.min(SHARPEST * Math.max(1, scale), Math.max(1, devicePixelRatio * scale))
    const shaped = page.shape(
      { width, height, foot, scale: sharp, mobile, fits: !size, isOpen: isOpen && !asks, dark },
      isHere ? undefined : canDecode() ? "video" : "pictures",
    )
    // The keyboard took of the room, and what the person writes in may be under it.
    if (isCramped && inField) void shaped.then(() => page.showField())
  })
  useEffect(() => {
    if (!watches || width === 0) return
    if (isFirst.current) {
      isFirst.current = false
      return shape()
    }
    const timer = setTimeout(shape, isHere ? 0 : SETTLE_MS)
    return () => clearTimeout(timer)
  }, [page, isHere, watches, width, height, foot, scale, mobile, dark])
  useEffect(() => {
    if (isHere || !watches) return
    return () => {
      page.hide()
      isFirst.current = true
    }
  }, [page, isHere, watches])

  // Such a page is then higher than what is left, and what is written in is brought there.
  const left = size && isCramped && !pads ? room.height : undefined
  useEffect(() => {
    if (left === undefined || !stage || !inField) return
    void page.fieldAt().then(
      (at) => at !== undefined && stage.scrollTo({ top: MARGIN + at * scale - left / 2, behavior: "smooth" }),
      () => {},
    )
  }, [page, stage, inField, left, scale])

  const drawn = { width, height, scale }
  const overIt = width > 0 && (
    <>
      {!pads && <AgentPointer page={page} drawn={drawn} />}
      {children(drawn)}
    </>
  )
  return (
    <div
      // `--page-foot`: what the phone has at the foot of the tab, if nothing else of the tab is under the page. The page
      // goes on to there, or its color does, and what stands on it keeps clear. One with a size of its own ends above it.
      className={`flex min-h-0 min-w-0 flex-1 flex-col [--page-foot:var(--stack-inset-bottom,0px)] not-last:[--page-foot:0px] ${size ? "bg-muted" : "bg-background"}`}
    >
      {asks ? (
        <div role="status" className="flex h-11 flex-none items-center gap-2 border-b bg-background pr-2 pl-4 text-sm">
          <span className="min-w-0 flex-1 truncate">Shown as on a computer</span>
          <Button size="sm" variant="ghost" onClick={() => set(size)}>
            Keep
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              page.refit()
              set(undefined)
            }}
          >
            Fit this screen
          </Button>
        </div>
      ) : (
        size && <SizeBar size={size} scale={pads ? 1 : scale} onSize={set} />
      )}
      <div ref={setStage} className="relative flex min-h-0 flex-1 overflow-auto pb-(--page-foot)">
        <div
          className={
            size && !pads
              ? "relative m-auto flex-none bg-background shadow-sm ring-1 ring-border [--page-foot:0px]"
              : "absolute inset-0"
          }
          style={
            {
              ...(size && !pads && { width: width * scale, height: height * scale }),
              ...(isHere && { anchorName: anchorOf(tabId) }),
            } as CSSProperties
          }
        >
          {!isHere && width > 0 && <RemotePage tabId={tabId} page={page} drawn={drawn} active={watches} pads={pads} />}
          {isHere ? over && createPortal(overIt, over) : overIt}
          {size && room && !pads && (
            <>
              <Handle side="right" size={size} scale={scale} onSize={set} />
              <Handle side="bottom" size={size} scale={scale} onSize={set} />
              <Handle side="corner" size={size} scale={scale} onSize={set} />
            </>
          )}
        </div>
      </div>
    </div>
  )
}

const HANDLES = {
  right: "-right-3 inset-y-0 w-3 cursor-ew-resize after:h-8 after:w-1",
  bottom: "-bottom-3 inset-x-0 h-3 cursor-ns-resize after:h-1 after:w-8",
  corner: "-right-3 -bottom-3 size-3 cursor-nwse-resize after:size-1.5",
}

/** An edge of the page that is dragged, with the page in the middle: it grows on both sides. */
function Handle({
  side,
  size,
  scale,
  onSize,
}: {
  side: keyof typeof HANDLES
  size: Size
  scale: number
  onSize: (size: Size) => void
}) {
  const from = useRef<{ x: number; y: number; size: Size; scale: number }>(undefined)
  return (
    <div
      aria-hidden
      className={`absolute touch-none after:absolute after:top-1/2 after:left-1/2 after:-translate-1/2 after:rounded-full after:bg-muted-foreground/60 hover:after:bg-foreground ${HANDLES[side]}`}
      onPointerDown={(e) => {
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        from.current = { x: e.clientX, y: e.clientY, size, scale }
      }}
      onPointerMove={(e) => {
        const began = from.current
        if (!began || !e.currentTarget.hasPointerCapture(e.pointerId)) return
        const by = 2 / began.scale
        onSize({
          mobile: size.mobile,
          width: side === "bottom" ? size.width : within(began.size.width + (e.clientX - began.x) * by),
          height: side === "right" ? size.height : within(began.size.height + (e.clientY - began.y) * by),
        })
      }}
      onLostPointerCapture={() => (from.current = undefined)}
    />
  )
}

/** The size in numbers, which can be written too. */
function SizeBar({ size, scale, onSize }: { size: Size; scale: number; onSize: (size: Size | undefined) => void }) {
  return (
    <div className="flex h-9 flex-none items-center justify-center gap-1.5 border-b text-xs text-muted-foreground max-md:h-11 max-md:text-sm">
      <Px label="Width" value={size.width} onChange={(width) => onSize({ ...size, width })} />
      ×
      <Px label="Height" value={size.height} onChange={(height) => onSize({ ...size, height })} />
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Rotate"
        title="Rotate"
        onClick={() => onSize({ ...size, width: size.height, height: size.width })}
      >
        <RotateCwSquareIcon />
      </Button>
      {scale < 1 && <span className="tabular-nums">{Math.round(scale * 100)}%</span>}
      <Button variant="ghost" size="icon-sm" aria-label="Fit" title="Fit" onClick={() => onSize(undefined)}>
        <XIcon />
      </Button>
    </div>
  )
}

function Px({ label, value, onChange }: { label: string; value: number; onChange: (px: number) => void }) {
  const [written, setWritten] = useState<string>()
  const settle = () => {
    const px = Number(written)
    if (written !== undefined && px > 0) onChange(within(px))
    setWritten(undefined)
  }
  return (
    <Input
      aria-label={label}
      inputMode="numeric"
      enterKeyHint="done"
      data-quiet=""
      className="w-14 px-1 text-center text-foreground tabular-nums [--control:24px] md:text-xs max-md:[--control:32px]"
      value={written ?? value}
      onChange={(e) => setWritten(e.target.value.replace(/\D/g, ""))}
      onBlur={settle}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur()
        if (e.key === "Escape") setWritten(undefined)
        const step = { ArrowUp: 1, ArrowDown: -1 }[e.key]
        if (!step) return
        e.preventDefault()
        onChange(within(value + step * (e.shiftKey ? 10 : 1)))
      }}
    />
  )
}

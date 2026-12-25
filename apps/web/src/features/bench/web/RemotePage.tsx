import { Button, Spinner } from "@veynode/ui"
import { KeyboardIcon } from "lucide-react"
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react"

import { playerOn, readFrame } from "../../../shell/frames"
import { Pointer } from "../../../shell/pad/Pointer"
import { TouchPad } from "../../../shell/pad/TouchPad"
import { useView } from "../../../shell/pad/use-view"
import { ZoomHint } from "../../../shell/pad/hints"
import { useIsDark } from "../../../shell/theme"
import { AgentPointer } from "./AgentPointer"
import { keepLast, lastOf } from "./last-pictures"
import { isVideo, type LivePage, pictureOf } from "./page"
import { usePagePad } from "./use-page-pad"
import { useRemoteInput } from "./use-remote-input"
import { usePageView } from "./use-page"

/** So long the last picture stays over the first one of now. */
const SETTLED_MS = 200

/**
 * The picture of a page that runs on the session's computer, with the person's pointer, fingers and keys on it. `pads`:
 * it is shown as on a computer, to fingers. They have a trackpad then, and the picture follows the pointer.
 */
export function RemotePage({
  tabId,
  page,
  drawn,
  active,
  pads,
}: {
  tabId: string
  page: LivePage
  drawn: { width: number; height: number; scale: number }
  active: boolean
  pads: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const [shown, setShown] = useState(false)
  const { cursor, ground, inField, status } = usePageView(page)
  const { width, height, scale } = drawn
  const isDark = useIsDark()
  /** What a picture of it has to be like to stand in for it. */
  const look = `${width} ${isDark ? "dark" : "light"}`
  const [before] = useState(() => (pads ? undefined : lastOf(tabId, look)))
  const lookNow = useEffectEvent(() => (pads || !shown ? undefined : look))
  const isOpen = active && status === "open"
  const { offersKeys, writes } = useRemoteInput({ page, canvas, field, scale, active: isOpen, pads })

  const frame = useRef<HTMLDivElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const pointer = useRef<HTMLDivElement>(null)
  const [pad, setPad] = useState<HTMLDivElement | null>(null)
  const [drags, setDrags] = useState(false)
  const size = useRef({ width, height })
  useLayoutEffect(() => {
    size.current = { width, height }
  }, [width, height])
  const view = useView({
    ...{ frame, pointer, picture: size, active: pads },
    show: (_frame, view) => {
      if (!layer.current) return
      layer.current.style.transform = view
        ? `translate(${view.left}px, ${view.top}px) scale(${view.scale / scale})`
        : ""
    },
  })
  const redraw = useEffectEvent(() => view.zoom(1))
  useLayoutEffect(() => redraw(), [width, height, scale])
  usePagePad({ page, canvas, pad, field, size: { width, height }, view, active: pads && isOpen, onDrag: setDrags })

  useEffect(() => {
    if (!canvas.current) return
    let newest = 0
    let showing: ReturnType<typeof setTimeout> | undefined
    const player = playerOn(canvas.current, {
      decoded: (_generation, sequence) => page.drawn(sequence),
      // In the first one the page may still be on its way to its size here.
      shown: () => void (showing = setTimeout(() => setShown(true), before ? SETTLED_MS : 0)),
      failed: () => page.showAgain(),
    })
    page.onPicture = (kind, bytes) => {
      if (isVideo(kind)) {
        const frame = readFrame(bytes)
        if (frame) player.play(frame)
        return
      }
      pictureOf(bytes).then(
        ({ number, picture }) => {
          page.drawn(number)
          // Two are read side by side, and the simpler one is through first.
          if (number < newest) return picture.close()
          newest = number
          player.draw(picture)
        },
        () => {},
      )
    }
    return () => {
      page.onPicture = undefined
      clearTimeout(showing)
      const look = lookNow()
      // It is read at once, and only made into a file later.
      if (look !== undefined) void keepLast(tabId, look, player.copy())
      player.close()
    }
  }, [page, tabId, before])

  // Not a frame of another site: the page would move under the press that has just gone into it.
  useEffect(() => {
    if (inField === true) page.showField()
  }, [page, inField])

  return (
    <>
      <div
        ref={frame}
        className={
          pads
            ? "absolute inset-x-0 top-0 h-3/5 overflow-clip [-webkit-touch-callout:none] select-none sideways:h-full"
            : "absolute inset-0 overflow-clip"
        }
      >
        {/* Where the page ends above the foot of the screen its color goes on: from the first picture, and later softly. */}
        {shown && (
          <div className="absolute inset-0 transition-colors duration-300" style={{ backgroundColor: ground }} />
        )}
        <div
          ref={layer}
          className={pads ? "absolute top-0 left-0 origin-top-left" : ""}
          style={pads ? { width: width * scale, height: height * scale } : undefined}
        >
          <canvas
            ref={canvas}
            // As high as the picture is: until one of another size comes, this one is cut, or the color goes on under it.
            className="relative block w-full touch-none select-none"
            style={{ cursor: shown ? cursor : undefined }}
          />
          {pads && <AgentPointer page={page} drawn={drawn} />}
        </div>
        {pads && <Pointer ref={pointer} shape={undefined} drags={drags} />}
        {pads && shown && <ZoomHint />}
      </div>
      {pads && (
        // A tap on it is for the page, which has the keyboard.
        <div
          data-stack-keep-keyboard=""
          className="absolute inset-x-0 top-[60%] bottom-0 flex flex-col pb-[calc(10px+var(--page-foot))] sideways:hidden"
        >
          <TouchPad ref={setPad} drags={drags} />
        </div>
      )}
      {/* What is pressed on the picture gives it the focus. It is where the person writes, or iOS moves the page. */}
      <textarea
        ref={field}
        aria-label="The page"
        data-page-keys=""
        data-takes-keys=""
        tabIndex={active ? 0 : -1}
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        className="pointer-events-none absolute top-1/3 left-1/2 size-px resize-none text-base opacity-0 outline-none"
      />
      {!shown && status !== "taken" && status !== "ended" && (
        <div className="absolute inset-0 grid place-items-center overflow-clip bg-background pb-(--page-foot)">
          {/* As it was when it was left. If the page takes longer than usual, it says so on it. */}
          {before && <img src={before} alt="" className="absolute inset-x-0 top-0 w-full" />}
          <div
            className={
              before
                ? "relative rounded-full bg-background p-2 shadow-sm transition-opacity delay-1000 starting:opacity-0"
                : ""
            }
          >
            <Spinner />
          </div>
        </div>
      )}
      {offersKeys && (
        <Button
          variant="outline"
          className={`absolute right-3 bg-background shadow-md ${pads ? "bottom-[calc(40%+12px)] sideways:bottom-3" : "bottom-[calc(12px+var(--page-foot))] in-data-stack-keyboard:bottom-5"}`}
          onClick={writes}
        >
          <KeyboardIcon /> Keyboard
        </Button>
      )}
    </>
  )
}

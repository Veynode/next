import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  ShareIcon,
  XIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "lucide-react"
import { type KeyboardEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react"

import { savePicture, sharesFiles } from "../lib/save-picture"
import { Button } from "./button"
import { PictureStage } from "./picture-stage"
import { Spinner } from "./spinner"
import { toast } from "./toast"

export type ViewerPicture = {
  id: string
  /** Undefined while it is on its way, null when it does not come. */
  src?: string | null | undefined
  /** `src` is a smaller copy, shown until the picture itself is here. That one is saved. */
  isCopy?: boolean | undefined
  alt: string
  /** What the file is called when it is saved. */
  name: string
  /** Known before it is loaded, it comes from its place on the page at once. */
  width?: number | undefined
  height?: number | undefined
}

export type PictureViewerProps = {
  /** Those to turn to, in order. */
  pictures: readonly ViewerPicture[]
  /** The one it opens with. */
  first: string
  /** Another one is shown. */
  onTurn?: ((id: string) => void) | undefined
  /** The picture on the page: this one comes from there and goes back to it. */
  thumbOf: (id: string) => HTMLImageElement | null | undefined
  /** In place of a picture that is not there. */
  empty?: ReactNode
  /** The person closes it. It is already on its way then. */
  onClose: () => void
  /** Closed, and on its way off the screen. */
  closing: boolean
  onGone: () => void
}

/**
 * Pictures on the whole screen, moved as in Telegram: two fingers or a double tap bring one closer, a swipe turns to
 * the next, a tap or a pull up or down puts it back. How it moves is in picture-stage.ts.
 */
export function PictureViewer(props: PictureViewerProps) {
  const { pictures, first, empty, closing } = props
  const root = useRef<HTMLDivElement>(null)
  const area = useRef<HTMLDivElement>(null)
  const stage = useRef<PictureStage | null>(null)
  const now = useRef(props)
  now.current = props
  const [shown, setShown] = useState(first)
  const [closer, setCloser] = useState(false)
  const [left, setLeft] = useState(false)
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set())
  const index = pictures.findIndex(({ id }) => id === shown)
  const picture = pictures[index]
  const near = picture ? pictures.slice(Math.max(0, index - 1), index + 2) : []

  useLayoutEffect(() => {
    if (!root.current || !area.current) return
    const made = new PictureStage(first, {
      root: root.current,
      stage: area.current,
      thumbOf: (id) => now.current.thumbOf(id),
      onTurn: (id) => {
        setShown(id)
        now.current.onTurn?.(id)
      },
      onCloser: setCloser,
      onLeave: () => now.current.onClose(),
      onGone: () => setLeft(true),
    })
    stage.current = made
    return () => {
      made.dispose()
      stage.current = null
    }
    // It opens with the first one and turns by itself from then on.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [])
  useLayoutEffect(() => stage.current?.update(pictures))
  useLayoutEffect(() => {
    setLeft(false)
    if (closing) stage.current?.leave()
    else stage.current?.open()
  }, [closing])
  // A finger may have put it back before the address says that it is closed.
  useEffect(() => {
    if (left && closing) now.current.onGone()
  }, [left, closing])

  const close = () => {
    stage.current?.leave()
    now.current.onClose()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key === "Escape") close()
    else if (event.key === "ArrowLeft") stage.current?.turn(-1)
    else if (event.key === "ArrowRight") stage.current?.turn(1)
    else if (event.key === "+" || event.key === "=") stage.current?.zoomBy(1.5)
    else if (event.key === "-") stage.current?.zoomBy(1 / 1.5)
    else if (event.key === "0") stage.current?.zoomBy(0)
    else return
    event.preventDefault()
  }
  const shares = sharesFiles()

  return (
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label="Picture"
      tabIndex={-1}
      data-slot="picture-viewer"
      data-closer={closer ? "" : undefined}
      // White on black in both themes.
      className="dark"
      onKeyDown={onKeyDown}
    >
      <div ref={area} data-slot="picture-stage">
        {near.map(({ id, src, alt }) => (
          <img
            key={id}
            data-id={id}
            src={src ?? undefined}
            alt={alt}
            aria-hidden={id !== shown}
            draggable={false}
            // It takes the place of the one on the page in the same frame.
            decoding="sync"
            onLoad={() => stage.current?.update(pictures)}
            onError={() => setBroken((ids) => new Set(ids).add(id))}
          />
        ))}
        {(!picture?.src || broken.has(shown)) && (
          <div data-slot="picture-empty">
            {!picture ? empty : picture.src === undefined ? <Spinner /> : "This picture cannot be shown"}
          </div>
        )}
      </div>
      <div data-slot="picture-bar">
        <Button variant="ghost" size="icon-lg" aria-label="Close" onClick={close}>
          <XIcon />
        </Button>
        <span aria-live="polite" className="text-sm font-medium tabular-nums">
          {picture && pictures.length > 1 && `${index + 1} of ${pictures.length}`}
        </span>
        {picture && (
          <div className="flex gap-1">
            <Button
              variant="ghost"
              size="icon-lg"
              data-slot="picture-zoom"
              aria-label={closer ? "Zoom out" : "Zoom in"}
              onClick={() => stage.current?.zoom()}
            >
              {closer ? <ZoomOutIcon /> : <ZoomInIcon />}
            </Button>
            <Button
              variant="ghost"
              size="icon-lg"
              aria-label={shares ? "Share" : "Save"}
              disabled={!picture.src || picture.isCopy}
              onClick={() =>
                void savePicture({ src: picture.src!, name: picture.name }).catch(() =>
                  toast.error("The picture could not be saved", { sticker: "picture" }),
                )
              }
            >
              {shares ? <ShareIcon /> : <DownloadIcon />}
            </Button>
          </div>
        )}
      </div>
      {index > 0 && (
        <Button
          variant="secondary"
          size="icon-lg"
          data-slot="picture-turn"
          data-side="left"
          aria-label="Previous picture"
          onClick={() => stage.current?.turn(-1)}
        >
          <ChevronLeftIcon />
        </Button>
      )}
      {index >= 0 && index < pictures.length - 1 && (
        <Button
          variant="secondary"
          size="icon-lg"
          data-slot="picture-turn"
          data-side="right"
          aria-label="Next picture"
          onClick={() => stage.current?.turn(1)}
        >
          <ChevronRightIcon />
        </Button>
      )}
    </div>
  )
}

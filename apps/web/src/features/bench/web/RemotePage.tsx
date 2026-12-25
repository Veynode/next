import { Button, Spinner } from "@veynode/ui"
import { KeyboardIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { playerOn, readFrame } from "../../../shell/frames"
import { isVideo, type LivePage, pictureOf } from "./page"
import { useRemoteInput } from "./use-remote-input"
import { usePageView } from "./use-page"

/** The picture of a page that runs on the session's computer, with the person's pointer, fingers and keys on it. */
export function RemotePage({
  page,
  drawn: { scale },
  active,
}: {
  page: LivePage
  drawn: { scale: number }
  active: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const [shown, setShown] = useState(false)
  const { cursor, ground, inField, status } = usePageView(page)
  const { offersKeys, writes } = useRemoteInput({ page, canvas, field, scale, active: active && status === "open" })

  useEffect(() => {
    if (!canvas.current) return
    let newest = 0
    const player = playerOn(canvas.current, {
      decoded: (_generation, sequence) => page.drawn(sequence),
      shown: () => setShown(true),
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
      player.close()
    }
  }, [page])

  // Not a frame of another site: the page would move under the press that has just gone into it.
  useEffect(() => {
    if (inField === true) page.showField()
  }, [page, inField])

  return (
    <>
      <div className="absolute inset-0 overflow-clip">
        {/* Where the page ends above the foot of the screen its color goes on: from the first picture, and later softly. */}
        {shown && (
          <div className="absolute inset-0 transition-colors duration-300" style={{ backgroundColor: ground }} />
        )}
        <canvas
          ref={canvas}
          // As high as the picture is: until one of another size comes, this one is cut, or the color goes on under it.
          className="relative block w-full touch-none select-none"
          style={{ cursor: shown ? cursor : undefined }}
        />
      </div>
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
        <div className="absolute inset-0 grid place-items-center bg-background pb-(--page-foot)">
          <Spinner />
        </div>
      )}
      {offersKeys && (
        <Button
          variant="outline"
          className="absolute right-3 bottom-[calc(12px+var(--page-foot))] bg-background shadow-md in-data-stack-keyboard:bottom-5"
          onClick={writes}
        >
          <KeyboardIcon /> Keyboard
        </Button>
      )}
    </>
  )
}

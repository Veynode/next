import { Button, Spinner } from "@veynode/ui"
import { KeyboardIcon } from "lucide-react"
import { useEffect, useEffectEvent, useRef, useState } from "react"

import { playerOn, readFrame } from "../../../shell/frames"
import { isVideo, type LivePage, pictureOf } from "./page"
import { useRemoteInput } from "./use-remote-input"
import { usePageView } from "./use-page"

/** The picture of a page that runs on the session's computer, with the person's pointer, fingers and keys on it. */
export function RemotePage({
  page,
  drawn: { width, height, scale },
  active,
}: {
  page: LivePage
  drawn: { width: number; height: number; scale: number }
  active: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const [shown, setShown] = useState(false)
  const { cursor, inField, status } = usePageView(page)
  const { offersKeys, writes } = useRemoteInput({ page, canvas, field, scale, active: active && status === "open" })

  const failed = useEffectEvent((error: string) => page.fail(error))
  useEffect(() => {
    if (!canvas.current) return
    let newest = 0
    const player = playerOn(canvas.current, {
      decoded: (_generation, sequence) => page.drawn(sequence),
      shown: () => setShown(true),
      failed,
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

  // The keyboard took of the room, and what the person writes in may be under it.
  useEffect(() => {
    if (inField) page.showField()
  }, [page, inField, height])

  return (
    <>
      <canvas
        ref={canvas}
        // Until a picture of another size comes, this one is cut and not squashed.
        className="absolute inset-0 touch-none object-cover object-left-top select-none"
        style={{ width: width * scale, height: height * scale, cursor: shown ? cursor : undefined }}
      />
      {/* What is pressed on the picture gives it the focus. It is where the person writes, or iOS moves the page. */}
      <textarea
        ref={field}
        aria-label="The page"
        data-page-keys=""
        tabIndex={active ? 0 : -1}
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        className="pointer-events-none absolute top-1/3 left-1/2 size-px resize-none text-base opacity-0 outline-none"
      />
      {!shown && status !== "taken" && status !== "ended" && (
        <div className="absolute inset-0 grid place-items-center bg-background">
          <Spinner />
        </div>
      )}
      {offersKeys && (
        <Button
          variant="outline"
          className="absolute right-3 bottom-3 bg-background shadow-md in-data-stack-keyboard:bottom-5"
          onClick={writes}
        >
          <KeyboardIcon /> Keyboard
        </Button>
      )}
    </>
  )
}

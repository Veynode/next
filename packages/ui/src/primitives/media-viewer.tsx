import { DownloadIcon, ShareIcon, XIcon } from "lucide-react"
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react"

import { savePicture, sharesFiles } from "../lib/save-picture"
import { Button } from "./button"
import { toast } from "./toast"

export type Media = {
  /** Undefined while it is on its way. */
  src: string | undefined
  kind: "video" | "audio"
  name: string
}

/** A video or a sound with the browser's own controls. `waiting`: in its place until it is here. */
export function MediaPlayer({
  src,
  kind,
  name,
  waiting,
  autoPlay,
}: Media & { waiting: ReactNode; autoPlay?: boolean }) {
  /** Of which address, and what is wrong with it. */
  const [found, setFound] = useState<{ src: string; is: "broken" | "blind" }>()
  if (src === undefined) return <div data-slot="media-note">{waiting}</div>
  const is = found?.src === src ? found.is : undefined
  if (is === "broken") return <div data-slot="media-note">This browser cannot play this file</div>
  const shared = {
    src,
    controls: true,
    // Safari may want a press first. Then its controls are there for one.
    autoPlay,
    "aria-label": name,
    onError: () => setFound({ src, is: "broken" }),
  }
  if (kind === "audio") return <audio data-slot="media" {...shared} />
  return (
    <>
      <video
        data-slot="media"
        playsInline
        {...shared}
        // Without a moment to show, Safari draws nothing before it plays.
        src={autoPlay ? src : `${src}#t=0.001`}
        // Of a video whose pictures it does not know, a browser plays the sound.
        onLoadedMetadata={({ currentTarget }) => currentTarget.videoWidth === 0 && setFound({ src, is: "blind" })}
      />
      {is === "blind" && <div data-slot="media-note">This browser can only play the sound of this file</div>}
    </>
  )
}

/** A video or a sound on the whole screen, in the room of the picture viewer. */
export function MediaViewer({
  waiting,
  onClose,
  closing,
  onGone,
  ...media
}: Media & {
  waiting: ReactNode
  onClose: () => void
  /** Closed, and on its way off the screen. */
  closing: boolean
  onGone: () => void
}) {
  const { src, name } = media
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => root.current?.focus({ preventScroll: true }), [])
  const gone = useEffectEvent(onGone)
  useEffect(() => {
    if (!closing) return
    // It is not heard any more once it is closed.
    root.current?.querySelector<HTMLMediaElement>("video, audio")?.pause()
    let left = false
    // The fade is in the styles, and there may be none.
    void Promise.allSettled(root.current?.getAnimations().map((fade) => fade.finished) ?? []).then(() => {
      if (!left) gone()
    })
    return () => void (left = true)
  }, [closing])
  const shares = sharesFiles()
  return (
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={name}
      tabIndex={-1}
      data-slot="picture-viewer"
      data-closing={closing ? "" : undefined}
      // White on black in both themes.
      className="dark"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return
        event.preventDefault()
        onClose()
      }}
    >
      <div data-slot="media-stage" onClick={(event) => event.target === event.currentTarget && onClose()}>
        <MediaPlayer {...media} waiting={waiting} autoPlay />
      </div>
      <div data-slot="picture-bar">
        <Button variant="ghost" size="icon-lg" aria-label="Close" onClick={onClose}>
          <XIcon />
        </Button>
        <span className="min-w-0 truncate text-sm font-medium">{name}</span>
        <Button
          variant="ghost"
          size="icon-lg"
          aria-label={shares ? "Share" : "Save"}
          disabled={src === undefined}
          onClick={() =>
            void savePicture({ src: src!, name }).catch(() =>
              toast.error("The file could not be saved", { sticker: "doc" }),
            )
          }
        >
          {shares ? <ShareIcon /> : <DownloadIcon />}
        </Button>
      </div>
    </div>
  )
}

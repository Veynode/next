import type { VideoLook } from "@veynode/protocol"
import { PlayIcon } from "lucide-react"
import { type CSSProperties, use, useState } from "react"

import { useKept } from "../parts/kept"
import { DrawPosterContext, DrawVideoContext } from "./pictures"
import { ratioOf } from "./video-room"

type VideoTileProps = {
  /** By it is kept that it plays here: the row leaves the page when it is scrolled away. */
  id: string
  name: string
  path: string | undefined
  video: VideoLook
  /** Opens it by itself, larger. */
  onOpen: (() => void) | undefined
}

/**
 * A video in the talk: a picture out of it, and under that what it is called and how long it is. The room is there before
 * the picture, and stays when none comes. A press on the picture plays it in that room, and one on the name opens it.
 */
export function VideoTile({ id, name, path, video, onOpen }: VideoTileProps) {
  const drawPoster = use(DrawPosterContext)
  const drawVideo = use(DrawVideoContext)
  const [plays, setPlays] = useKept(`${id} plays`, false)
  // One that comes back waits for the next press.
  const [pressed, setPressed] = useState(false)
  const play = () => {
    setPressed(true)
    setPlays(true)
  }
  const canPlay = path !== undefined && drawVideo !== null
  return (
    <div data-slot="video-tile" style={{ "--ratio": ratioOf(video) } as CSSProperties}>
      {plays && canPlay ? (
        // White on black in both themes.
        <div data-slot="video-room" className="dark">
          {drawVideo(path, pressed)}
        </div>
      ) : (
        <button
          type="button"
          data-slot="video-room"
          aria-label={`Play ${name}`}
          disabled={!canPlay && !onOpen}
          onClick={canPlay ? play : onOpen}
        >
          {path !== undefined && drawPoster?.(path)}
          <span data-slot="video-play">
            <PlayIcon />
          </span>
        </button>
      )}
      <button
        type="button"
        data-slot="video-name"
        aria-label={`Open ${name}`}
        disabled={!onOpen}
        onClick={({ currentTarget }) => {
          currentTarget.parentElement?.querySelector("video")?.pause()
          onOpen?.()
        }}
      >
        <span className="min-w-0 truncate font-medium">{name}</span>
        {video.seconds !== undefined && (
          <span className="flex-none text-muted-foreground tabular-nums">{lengthOf(video.seconds)}</span>
        )}
      </button>
    </div>
  )
}

/** `1:05`, or `1:01:05`. */
function lengthOf(seconds: number): string {
  const all = Math.max(1, Math.round(seconds))
  const two = (value: number) => String(value).padStart(2, "0")
  const [hours, minutes] = [Math.floor(all / 3600), Math.floor(all / 60) % 60]
  return hours > 0 ? `${hours}:${two(minutes)}:${two(all % 60)}` : `${minutes}:${two(all % 60)}`
}

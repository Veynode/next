import { useQuery } from "@tanstack/react-query"
import { usePage } from "@veynode/navigation/react"
import { fileSticker, Sticker } from "@veynode/ui"
import { type RefCallback, useCallback, useEffect, useState } from "react"

import { NoPoster, posterQuery } from "../../../data/posters"
import { mediaIn } from "../file/no-preview"
import { fileQuery } from "../queries"
import { NO_PICTURE } from "./no-picture"

const NOTHING = { version: "", mimeType: "", bytes: 0 }

/** A picture out of a video of the chat, in its room in the talk. Where none can be had, it says why. */
export function Poster({ chat, path }: { chat: string; path: string }) {
  const { active } = usePage()
  // A list draws a row out of sight to know how high it is, and nothing is loaded for that.
  const [seen, setSeen] = useState(false)
  const place = useCallback<RefCallback<HTMLElement>>(
    (element) => {
      if (active && element && getComputedStyle(element).visibility !== "hidden") setSeen(true)
    },
    [active],
  )
  const { data, isError, refetch } = useQuery({ ...fileQuery(chat, path), enabled: seen })
  const file = data && mediaIn(data, path)
  const poster = useQuery({ ...posterQuery(chat, path, file ?? NOTHING), enabled: file !== undefined })
  const { data: src, error } = poster
  // It may have been written anew meanwhile: that version has a picture of its own.
  useEffect(() => {
    if (error) void refetch()
  }, [error, refetch])
  if (src) return <img src={src} alt="" />
  const why =
    data?.kind === "missing" ? "missing" : error instanceof NoPoster ? error.why : isError ? "failed" : undefined
  return (
    <span ref={place}>
      {(why ?? src) !== undefined && (
        <span data-slot="video-why">
          <Sticker kind={fileSticker(path)} size={20} />
          {why && NO_PICTURE[why]}
        </span>
      )}
    </span>
  )
}

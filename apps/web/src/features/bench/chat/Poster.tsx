import { useQuery } from "@tanstack/react-query"
import { usePage } from "@veynode/navigation/react"
import { type RefCallback, useCallback, useState } from "react"

import { posterQuery } from "../../../data/posters"
import { mediaIn } from "../file/no-preview"
import { fileQuery } from "../queries"

const NOTHING = { version: "", mimeType: "", bytes: 0 }

/** A picture out of a video of the chat, in its room in the talk. Where none can be had, the room stays as it is. */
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
  const { data } = useQuery({ ...fileQuery(chat, path), enabled: seen })
  const file = data && mediaIn(data, path)
  const { data: src } = useQuery({ ...posterQuery(chat, path, file ?? NOTHING), enabled: file !== undefined })
  return src ? <img src={src} alt="" /> : <span ref={place} />
}

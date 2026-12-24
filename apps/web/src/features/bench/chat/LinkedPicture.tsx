import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { LinkedPicture as Linked } from "@veynode/chat"
import { usePage } from "@veynode/navigation/react"
import type { FileContent, NoPicture, Size } from "@veynode/protocol"
import { BrokenPicture, RoomPicture } from "@veynode/ui"
import { type RefCallback, useCallback, useMemo, useState } from "react"

import { usePlace } from "../../../data/node"
import { srcOf, useOpenFilePicture } from "../file/FilePicture"
import { fileHref } from "../follow-links"
import { fileQuery } from "../queries"
import { NO_PICTURE } from "./no-picture"

/** The room of one that nobody can tell the size of, such as an AVIF. */
const UNKNOWN: Size = { width: 640, height: 400 }

/**
 * A picture on the disk of the chat's computer that the agent shows in an answer. The node said with the words how large
 * it is, so its room is there from the beginning. In the place of one that cannot be seen is a link to the file.
 */
export function LinkedPicture({ chat, path, address, name, told }: { chat: string } & Linked) {
  const { active } = usePage()
  // A list draws a row out of sight to know how high it is, and nothing is loaded for that.
  const [seen, setSeen] = useState(false)
  const place = useCallback<RefCallback<HTMLElement>>(
    (element) => {
      if (active && element && getComputedStyle(element).visibility !== "hidden") setSeen(true)
    },
    [active],
  )
  const queries = useQueryClient()
  const query = fileQuery(chat, path, "copy")
  const { data, isError } = useQuery({ ...query, enabled: false })
  const file = data?.kind === "picture" ? data : undefined
  const src = useMemo(() => file && srcOf(file), [file])
  const open = useOpenFilePicture(chat, path, name)
  // It is asked for again as soon as its computer is there.
  const isFailed = usePlace(chat).view.status !== "connecting" && isError

  // Nobody asks for it then. A picture that came nevertheless would move all that is around it.
  if (told !== null && "why" in told)
    return (
      <a href={fileHref(address)} target="_blank" rel="noreferrer">
        <BrokenPicture name={name} why={NO_PICTURE[told.why]} />
      </a>
    )
  // One that is there stays when news of it does not come.
  const why = data ? whyNot(data) : isFailed ? "failed" : undefined
  const room = (
    <RoomPicture
      alt={name}
      size={told ?? UNKNOWN}
      src={src}
      broken={why && NO_PICTURE[why]}
      // No browser draws it, whatever its name says. Kept with it, for when its row is drawn again.
      onError={() =>
        file && queries.setQueryData(query.queryKey, { kind: "other", version: file.version, why: "format" })
      }
    />
  )
  return (
    <>
      {seen && <Asked chat={chat} path={path} />}
      {why ? (
        <a ref={place} href={fileHref(address)} target="_blank" rel="noreferrer">
          {room}
        </a>
      ) : (
        <button ref={place} type="button" {...open}>
          {room}
        </button>
      )}
    </>
  )
}

/** Asks for it. What did not come is asked for again with the next connection, and not each time its row is drawn. */
function Asked({ chat, path }: { chat: string; path: string }) {
  useQuery({ ...fileQuery(chat, path, "copy"), retryOnMount: false })
  return null
}

function whyNot(file: FileContent): NoPicture | undefined {
  if (file.kind === "picture") return undefined
  if (file.kind === "missing") return "missing"
  return file.kind === "other" ? file.why : "format"
}

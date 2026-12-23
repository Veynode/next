import { useQuery } from "@tanstack/react-query"
import type { NamedPicture as Named } from "@veynode/protocol"
import { RoomPicture, type RoomPictureProps } from "@veynode/ui"

import { usePlace } from "../../../data/node"
import { pictureQuery } from "../../../data/pictures"
import { NO_PICTURE } from "./no-picture"

/** A picture in the talk, asked for as its row comes near the view: a copy as large as it is drawn. */
export function NamedPicture({ chat, named, ...room }: { chat: string; named: Named } & RoomPictureProps) {
  const { data, isError } = useQuery(pictureQuery(chat, named, "copy"))
  // It is asked for again as soon as its computer is there.
  const isFailed = usePlace(chat).view.status !== "connecting" && isError && !data
  return <RoomPicture {...room} src={data} broken={isFailed ? NO_PICTURE.failed : undefined} />
}

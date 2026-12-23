import { useQuery } from "@tanstack/react-query"
import type { NamedPicture as Named } from "@veynode/protocol"
import type { ComponentProps } from "react"

import { pictureQuery } from "../../../data/pictures"

/** A picture in the talk, asked for as its row comes near the view: a copy as large as it is drawn. */
export function NamedPicture({ chat, named, ...img }: { chat: string; named: Named } & ComponentProps<"img">) {
  const { data, isPending } = useQuery(pictureQuery(chat, named, "copy"))
  // While it is on its way its room is empty: the words for it would be drawn there.
  return <img {...img} alt={isPending ? "" : img.alt} src={data} />
}

import { queryOptions } from "@tanstack/react-query"

import { type Place, showsDesktop } from "../../data/nodes"

/** The first version that answers this. */
const PICTURE_SINCE = 27
/** Sharp enough for a card on any screen, and less than 100 KB. */
const PIXELS = 800
/** That computer takes a picture each time, so not more often than one can look. */
const EVERY_MS = 60_000

/**
 * What the screen of a computer shows, now and then. `isSeen`: the page is. Where there is none, as without the
 * permission of its system, the computer's icon is shown and nothing said.
 */
export const screenQuery = (place: Place, isSeen: boolean) =>
  queryOptions({
    queryKey: ["screen", place.id],
    queryFn: () => place.node.request("desktop/picture", { most: PIXELS }),
    enabled: isSeen && place.view.status === "online" && showsDesktop(place) && place.view.protocol >= PICTURE_SINCE,
    refetchInterval: EVERY_MS,
    staleTime: EVERY_MS / 2,
  })

import { Spinner } from "@veynode/ui"
import { UnplugIcon } from "lucide-react"
import { useState } from "react"

import type { Place } from "../data/nodes"
import { newsOf, tryNow } from "./reach"

/**
 * The one line that says a connection went, wherever that is: what is on the page stays, and this comes beside it. It
 * keeps its words while it leaves. `isAll`: of all computers, so none is named.
 */
export function ConnectionLine({
  place,
  isAll = false,
  canTry = true,
}: {
  place: Place
  isAll?: boolean
  canTry?: boolean
}) {
  const news = newsOf(place, isAll)
  const [last, setLast] = useState({ news, reach: place.reach })
  if (news !== undefined && news !== last.news) setLast({ news, reach: place.reach })
  const { news: words, reach } = news === undefined ? last : { news, reach: place.reach }
  return (
    <>
      {reach === "reconnecting" ? <Spinner className="flex-none" /> : <UnplugIcon className="size-4 flex-none" />}
      <span role="status" className="min-w-0 flex-1 truncate">
        {words}
      </span>
      {reach === "away" && canTry && (
        <button
          type="button"
          className="flex-none rounded-sm px-1 font-medium text-foreground"
          onClick={() => tryNow(place)}
        >
          Try now
        </button>
      )}
    </>
  )
}

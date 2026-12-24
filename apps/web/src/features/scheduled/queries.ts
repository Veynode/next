import { queryOptions } from "@tanstack/react-query"
import type { ScheduledRun } from "@veynode/protocol"

import { type Place, placeKey } from "../../data/nodes"

/** All that was said last in a run that is over. It stays as it is. */
export const resultQuery = (place: Place, id: string, run: ScheduledRun) =>
  queryOptions({
    queryKey: ["scheduled-result", placeKey(place), run.id],
    queryFn: () => place.node.request("scheduled/result", { id, run: run.id }),
    enabled: run.state === "done",
    staleTime: Infinity,
  })

import { queryOptions } from "@tanstack/react-query"
import type { StoreApp } from "@veynode/protocol"

import { type Place, placeKey } from "../../data/nodes"

/** The agents there are, and which of them that computer has. What is there now is a part of the key: it is asked again. */
export const storeQuery = (place: Place) =>
  queryOptions({
    queryKey: ["agent-store", placeKey(place), place.view.agents.map(({ id }) => id).join(" ")],
    queryFn: () => place.node.request("agent/store", {}),
    enabled: place.view.status === "online",
    placeholderData: (last) => last,
    // One that was removed here is still there until that cannot be undone any more.
    select: (listed) =>
      listed.map((agent) =>
        place.view.agents.some(({ id }) => id === agent.id) ? agent : { ...agent, installed: undefined },
      ),
  })

export const sizeQuery = (place: Place | undefined, id: string) =>
  queryOptions({
    queryKey: ["agent-size", place && placeKey(place), id],
    queryFn: () => place!.node.request("agent/size", { id }),
    enabled: place !== undefined,
    // Not known may only be for now.
    staleTime: ({ state }) => (state.data ? Infinity : 0),
  })

/** The Apps there are. They are the same for all computers, so the first is asked. */
export const appsQuery = ([place]: Place[]) =>
  queryOptions({
    queryKey: ["store-apps"],
    queryFn: () => place!.node.request("store/apps", {}),
    enabled: place !== undefined,
    staleTime: 10 * 60_000,
  })

export const appPictureQuery = ([place]: Place[], app: StoreApp) =>
  queryOptions({
    queryKey: ["store-picture", app.id],
    queryFn: () => place!.node.request("store/picture", { id: app.id }),
    enabled: place !== undefined && app.hasPicture,
    staleTime: Infinity,
  })

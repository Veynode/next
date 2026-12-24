import { queryOptions } from "@tanstack/react-query"
import { STORE_APPS_PROTOCOL, STORE_PROTOCOL, type StoreApp } from "@veynode/protocol"

import { type Place, placeKey } from "../../data/nodes"

/** Whether that computer can get agents. An older Veynode cannot. */
export const hasStore = ({ view }: Place): boolean => view.status === "online" && view.protocol >= STORE_PROTOCOL

/** The agents there are, and which of them that computer has. What is there now is a part of the key: it is asked again. */
export const storeQuery = (place: Place) =>
  queryOptions({
    queryKey: ["agent-store", placeKey(place), place.view.agents.map(({ id }) => id).join(" ")],
    queryFn: () => place.node.request("agent/store", {}),
    enabled: hasStore(place),
    placeholderData: (last) => last,
  })

export const sizeQuery = (place: Place | undefined, id: string) =>
  queryOptions({
    queryKey: ["agent-size", id],
    queryFn: () => place!.node.request("agent/size", { id }),
    enabled: place !== undefined,
    staleTime: Infinity,
  })

/** Whether that computer reads the list of Apps. An older Veynode does not, but one that is there can be added to it. */
export const hasApps = ({ view }: Place): boolean => view.status === "online" && view.protocol >= STORE_APPS_PROTOCOL

/** The Apps there are. They are the same for all computers, so the first that can is asked. */
export const appsQuery = (places: Place[]) => {
  const place = places.find(hasApps)
  return queryOptions({
    queryKey: ["store-apps"],
    queryFn: () => place!.node.request("store/apps", {}),
    enabled: place !== undefined,
    staleTime: 10 * 60_000,
  })
}

export const appPictureQuery = (places: Place[], app: StoreApp) => {
  const place = places.find(hasApps)
  return queryOptions({
    queryKey: ["store-picture", app.id],
    queryFn: () => place!.node.request("store/picture", { id: app.id }),
    enabled: place !== undefined && app.hasPicture,
    staleTime: Infinity,
  })
}

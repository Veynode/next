import { queryOptions } from "@tanstack/react-query"
import { STORE_PROTOCOL } from "@veynode/protocol"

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

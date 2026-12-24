import {
  focusManager,
  MutationCache,
  mutationOptions,
  onlineManager,
  QueryClient,
  queryOptions,
} from "@tanstack/react-query"
import type { Method, Params } from "@veynode/protocol"

import { node, nodes, type NodeStore } from "./node"
import { type Place, showsDesktop } from "./nodes"
import { letGoOfPictures } from "./pictures"

/**
 * For what is asked of the node once: the queries themselves are in the `queries.ts` of their features. What it keeps
 * telling by itself is in its store, `node.ts`.
 *
 * Online is what the connection to the node is, not the browser: a query waits for it, and is asked again when it is
 * back. What is asked of another computer's node fails without its connection, and is asked again too. A mutation does
 * not wait: what the person wanted then may not be what they want later. When one fails, `onFail` is what tells them:
 * a text of its own would push away what is on the page.
 *
 * It connects to the node, so only a browser makes one.
 */
export function createQueryClient(onFail: (error: Error) => void): QueryClient {
  onlineManager.setEventListener((setOnline) => {
    const tell = () => setOnline(node.view().status === "online")
    tell()
    return node.subscribe(tell)
  })
  // Not only when the page was hidden: the terminal the person comes back from may be beside it.
  focusManager.setEventListener((onFocus) => {
    const listener = () => onFocus()
    window.addEventListener("focus", listener)
    return () => window.removeEventListener("focus", listener)
  })
  const client = new QueryClient({
    // An `AbortError` is the person's own no.
    mutationCache: new MutationCache({ onError: (error) => void (error.name !== "AbortError" && onFail(error)) }),
    defaultOptions: {
      // The node's no is its answer.
      queries: { retry: false, refetchOnWindowFocus: false },
      mutations: { networkMode: "always" },
    },
  })
  letGoOfPictures(client)
  let online: unknown[] = []
  nodes.subscribe(() => {
    const now = nodes.view().places.filter(({ view }) => view.status === "online")
    const back = now.filter((place) => !online.includes(place.node))
    online = now.map((place) => place.node)
    if (back.length === 0) return
    // When it is this computer, the client itself asks again.
    if (back.some(({ id }) => id !== undefined)) void client.refetchQueries({ type: "active", stale: true })
    // What failed without a connection is no answer. Nobody looks at these now, and who does next asks again.
    client.removeQueries({ predicate: (query) => query.state.status === "error" && query.getObserversCount() === 0 })
  })
  return client
}

/** What is about a chat has to say which computer that is on. */
type OfChat = { [M in Method]: Params<M> extends { sessionId: string } ? M : never }[Method]

/** Something to do: `useMutation(nodeMutation("config/set"))`. `to`: the node that is asked, this computer's if not said. */
export const nodeMutation = <M extends Method>(
  method: M,
  ...[to = node]: M extends OfChat ? [to: NodeStore] : [to?: NodeStore]
) => mutationOptions({ mutationFn: (params: Params<M>) => to.request(method, params) })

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

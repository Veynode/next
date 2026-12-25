import { queryOptions } from "@tanstack/react-query"
import { type FoundChat, type SearchedUpTo, SEARCHES_CHATS } from "@veynode/protocol"

import { type Place, placeKey } from "../../data/nodes"

/** The agents there could be on that computer. The person may install one or sign in elsewhere, and come back. */
export const agentsQuery = (place: Place) =>
  queryOptions({
    queryKey: ["agents", placeKey(place)],
    queryFn: () => place.node.readAgents(),
    refetchOnWindowFocus: true,
  })

/** Which agents there are on that computer, for whoever shows nothing else of them: for the above all are started. */
export const installedAgentsQuery = (place: Place) =>
  queryOptions({
    queryKey: ["installed-agents", placeKey(place)],
    queryFn: () => place.node.readAgents(true),
    refetchOnWindowFocus: true,
  })

/** How the person can sign in to an agent there. It starts for that. */
export const signInsQuery = ({ id, node }: Place, agent: string) =>
  queryOptions({
    queryKey: ["agent-sign-ins", id ?? null, agent],
    queryFn: () => node.request("agent/sign_ins", { id: agent }),
    gcTime: 0,
  })

/** What is in a folder of that computer. Without a path: in the home folder. It is not kept: a folder that went would still be shown. */
export const folderQuery = ({ id, node }: Place, path: string | undefined) =>
  queryOptions({
    queryKey: ["folder", id ?? null, path ?? null],
    queryFn: () => node.request("folder/list", { path }),
    gcTime: 0,
  })

const historyKey = ({ id }: Place, agent: string) => ["history", id ?? null, agent]
/** The chats an agent on that computer has from elsewhere, as they were asked for so far. */
export const historyFilter = (place: Place, agent: string) => ({ queryKey: historyKey(place, agent) })

/** The chats an agent on that computer has from elsewhere. It is asked on until it has told all of them. */
export const historyQuery = (place: Place, agent: string, query: string, limit: number) =>
  queryOptions({
    queryKey: [...historyKey(place, agent), query, limit],
    queryFn: () => place.node.request("history/list", { agent, query, limit }),
    // The last ones stay while others are looked for, but not another agent's.
    placeholderData: (last, from) =>
      historyKey(place, agent).every((part, i) => from?.queryKey[i] === part) ? last : undefined,
    refetchInterval: ({ state }) =>
      state.status === "success" && state.fetchStatus === "idle" && state.data?.reading ? 1 : false,
    refetchIntervalInBackground: true,
  })

/** The name by which the chats on it are found. The one the person sits at has none in the list. */
export const searchedName = ({ isHere, name }: Place) => (isHere ? "" : name)

/** Whether it can look through what was said in its chats. */
export const canSearch = ({ view }: Place) => view.status === "online" && view.protocol >= SEARCHES_CHATS

/** So many chats of each computer. */
const MOST_FOUND = 100
/** `failed`: the computers that did not answer. `more`: there may be other chats. */
type Searched = { found: FoundChat[]; failed: string[]; more: boolean }

/** The chats on these computers in which something was said. What came until now is there while they still search. */
export const searchQuery = (places: Place[], text: string) => {
  const queryKey = ["chat-search", text, places.map(placeKey)]
  return queryOptions({
    queryKey,
    queryFn: async ({ client, signal }) => {
      let all: Searched = { found: [], failed: [], more: false }
      const searchIn = async (place: Place) => {
        let after: SearchedUpTo | undefined
        let count = 0
        do {
          const { found, next } = await place.node.request("session/search", {
            text,
            computer: searchedName(place),
            after,
          })
          // The person has typed on, or closed the search.
          if (signal.aborted) return
          count += found.length
          after = next
          all = {
            ...all,
            found: [...all.found, ...found],
            more: all.more || (count >= MOST_FOUND && next !== undefined),
          }
          if (found.length > 0) client.setQueryData(queryKey, all)
        } while (after && count < MOST_FOUND)
      }
      await Promise.all(
        places.map((place) =>
          searchIn(place).catch(() => {
            all = { ...all, failed: [...all.failed, placeKey(place)] }
          }),
        ),
      )
      return all
    },
    enabled: text !== "",
    // With one more letter most of them still fit: the dialog has those.
    placeholderData: (last: Searched | undefined) => last,
    gcTime: 0,
  })
}

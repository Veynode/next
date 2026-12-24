import { queryOptions } from "@tanstack/react-query"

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

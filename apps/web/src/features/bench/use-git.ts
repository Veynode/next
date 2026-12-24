import { queryOptions, useQuery } from "@tanstack/react-query"

import { nodes, usePlace } from "../../data/node"
import { useFollowed } from "./queries"

/** Of what Veynode's Git App tells of a folder, what is shown here. */
export type GitStatus = {
  /** The repository's, from where the files have their paths. */
  top: string
  /** The way to it from there. The Git App of some versions does not say it: that of 0.2.0-beta.15 is the last of them. */
  folder?: string
  branch: string | null
  uncommitted: { files: GitFile[]; total: number; added: number; deleted: number }
}
export type GitFile = { path: string; kind: "new" | "changed" | "deleted" | "conflict" }
type Changes = { state: string; status: GitStatus | null }

const gitQuery = (sessionId: string) =>
  queryOptions({
    queryKey: ["git", sessionId],
    queryFn: async ({ client, queryKey }) => {
      const known = client.getQueryData<Changes>(queryKey)?.state
      const args = known === undefined ? {} : { known }
      const call = { sessionId, appId: "git", tool: "changes", arguments: args, pressed: false }
      const { structuredContent } = await nodes.of(sessionId).node.request("app/call", call)
      if (!structuredContent) throw new Error("Git did not answer")
      return structuredContent as Changes
    },
  })

/**
 * How the session's repository is, kept up to date. Null without one, without the Git App, and until it is known.
 * `wanted`: someone shows it.
 */
export function useGit(sessionId: string, wanted = true): GitStatus | null {
  const there = usePlace(sessionId).view.ownApps.git && wanted
  const { data } = useQuery({ ...gitQuery(sessionId), ...useFollowed(), enabled: there })
  return (there && data?.status) || null
}

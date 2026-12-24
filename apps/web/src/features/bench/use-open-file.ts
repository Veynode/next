import { useQueryClient } from "@tanstack/react-query"
import { type FileLink, isWhole, type Session } from "@veynode/protocol"

import { usePlace } from "../../data/node"
import { pathFrom, withName } from "./paths"
import { usePoint } from "./pointed"
import { foundQuery } from "./queries"
import { useOpenTab } from "./use-tabs"

/** Opens the file that a link in a session leads to, at its lines. `beside`: the session whose tab it is, where that is another. */
export function useOpenFile({ id, cwd }: Session, beside = id) {
  const open = useOpenTab(beside)
  // What is beside no chat is in the home folder.
  const { node, view } = usePlace(id)
  const home = view.global?.session.cwd
  const queries = useQueryClient()
  const point = usePoint()
  /** An agent also calls a file by its name alone, or from another folder it works in: its computer knows where that is. */
  const whereIs = async (name: string): Promise<string> => {
    try {
      return (await node.request("file/where", { sessionId: id, path: name })) ?? name
    } catch {
      // An older node only knows what is in the chat's folder.
      const found = await queries.fetchQuery(foundQuery(id, name)).catch(() => undefined)
      return withName(name, found?.paths ?? []) ?? name
    }
  }
  return ({ path: written, lines }: FileLink, folder?: string) => {
    const go = (to: string) => {
      const path = pathFrom(folder ?? cwd, to, home)
      open({ kind: "file", path })
      if (lines) point(beside, path, lines)
    }
    if (folder === undefined && !isWhole(written) && !/^~[\\/]/.test(written)) void whereIs(written).then(go)
    else go(written)
  }
}

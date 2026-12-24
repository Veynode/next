import { useQueryClient } from "@tanstack/react-query"
import type { TimelineItem } from "@veynode/chat/log"
import type { FileLink, Session } from "@veynode/protocol"

import { usePlace } from "../../data/node"
import { inFolder, pathFrom, withName } from "./paths"
import { usePoint } from "./pointed"
import { foundQuery } from "./queries"
import { useOpenTab } from "./use-tabs"

/** The files that the calls in a chat were about, the last one first. One that failed may have looked for it in vain. */
const filesOf = (items: readonly TimelineItem[]): string[] =>
  items
    .flatMap((item) => (item.kind === "tool" && item.status !== "failed" ? item.locations.map(({ path }) => path) : []))
    .reverse()

/** Opens the file that a link in a session leads to, at its lines. `beside`: the session whose tab it is, where that is another. */
export function useOpenFile({ id, cwd }: Session, beside = id) {
  const open = useOpenTab(beside)
  // What is beside no chat is in the home folder.
  const { node, view } = usePlace(id)
  const home = view.global?.session.cwd
  const queries = useQueryClient()
  const point = usePoint()
  /** An agent that works on `src/rows.ts` also calls it `rows.ts`: what the chat was about, or what is there. */
  const whereIs = async (name: string): Promise<string> => {
    const files = filesOf(node.session(id).timeline.items).map((path) => inFolder(path, cwd))
    const known = withName(
      name,
      files.filter((path) => !path.startsWith("/")),
    )
    if (known !== undefined) return known
    const found = await queries.fetchQuery(foundQuery(id, name)).catch(() => undefined)
    return withName(name, found?.paths ?? []) ?? name
  }
  return ({ path: written, lines }: FileLink, folder?: string) => {
    const go = (to: string) => {
      const path = pathFrom(folder ?? cwd, to, home)
      open({ kind: "file", path })
      if (lines) point(beside, path, lines)
    }
    if (folder === undefined && !written.includes("/")) void whereIs(written).then(go)
    else go(written)
  }
}

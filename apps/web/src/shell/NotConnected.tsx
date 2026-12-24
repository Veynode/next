import { Spinner } from "@veynode/ui"

import { useNode, useOwnName } from "../data/node"
import type { Place } from "../data/nodes"
import { later } from "./later"
import { HomeButton, Lost } from "./Lost"
import { Empty } from "./Page"
import { useWhyMissing } from "./use-session-of"

/**
 * Whether this computer's node is not there, and was not since the page came: it may never have been started. Or it is
 * there, and does not let this browser in.
 */
export function useNeverStarted(): boolean {
  const { status, name } = useNode()
  // It has a name as soon as it was heard of.
  return status === "locked" || (status === "offline" && name === "")
}

/** Most pages never need it, and the first script has no room for it. */
export const StartVeynode = later(
  async () => (await import("./StartVeynode")).StartVeynode,
  <Spinner className="m-auto" />,
)

type NotConnectedProps = {
  /** Whose node it is. Without a word it is that of the computer the page comes from. */
  place?: Place | undefined
  /** It is what the person came for, not something beside it: there is room to say how Veynode is started. */
  main?: boolean
}

/** In place of what only a computer's node can tell. */
export function NotConnected({ place, main = false }: NotConnectedProps) {
  const own = useNode().status
  const ownName = useOwnName().name
  const neverStarted = useNeverStarted()
  // Without the node of the one the page comes from there is no way to another one's.
  const other = own === "online" && place?.id !== undefined ? place : undefined
  const name = other?.name ?? ownName
  const status = other?.view.status ?? own
  if (main && neverStarted) return <StartVeynode />
  if (status === "connecting")
    return (
      <div className="grid flex-1 place-items-center">
        <Spinner />
      </div>
    )
  const [title, detail] =
    status === "outdated"
      ? [`This page and Veynode on ${name} are different versions`, "Update Veynode, then reload."]
      : status === "locked"
        ? ["This browser does not know Veynode's key yet", "Run vn in a terminal, and open the address it prints."]
        : [
            `Veynode is not running on ${name}${other ? ", or it cannot be reached" : ""}`,
            "This page connects as soon as it is.",
          ]
  return main ? <Lost mood="inactive" title={title} detail={detail} /> : <Empty title={`${title}. ${detail}`} />
}

/** In place of a chat that is in no list. */
export function NoChat({ main = false }: { main?: boolean }) {
  const missing = useWhyMissing()
  if (useNode().status !== "online") return <NotConnected main={main} />
  if (missing !== undefined)
    return main ? (
      <Lost mood="observing" title={missing}>
        <HomeButton />
      </Lost>
    ) : (
      <Empty title={missing} />
    )
  return (
    <div className="grid flex-1 place-items-center">
      <Spinner />
    </div>
  )
}

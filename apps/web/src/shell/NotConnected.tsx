import { Button, Spinner } from "@veynode/ui"

import { useNode, useNodes, useOwnName } from "../data/node"
import type { Place } from "../data/nodes"
import { later } from "./later"
import { HomeButton, Lost, LostButton } from "./Lost"
import { Empty } from "./Page"
import { newsOf, tryNow } from "./reach"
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

/** Most people never see it. */
export const StartVeynode = later(
  async () => (await import("./StartVeynode")).StartVeynode,
  <div className="grid flex-1 place-items-center">
    <Spinner />
  </div>,
)

type NotConnectedProps = {
  /** Whose node it is. Without a word it is that of the computer the page comes from. */
  place?: Place | undefined
  /** It is what the person came for, not something beside it: there is room to say how Veynode is started. */
  main?: boolean
}

/** In place of what only a computer's node can tell. */
export function NotConnected({ place, main = false }: NotConnectedProps) {
  const { status: own, reach: ownReach } = useNode()
  const [first] = useNodes().places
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
  const reach = other?.reach ?? ownReach
  const at = other ?? { name, isHere: first?.isHere ?? false, reach }
  if (reach === "lapse" || reach === "reconnecting")
    return (
      <div role="status" className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground">
        <Spinner />
        {newsOf(at)}
      </div>
    )
  const [title, detail] =
    status === "outdated"
      ? [`This page and Veynode on ${name} are different versions`, "Update Veynode, then reload."]
      : status === "locked"
        ? ["This browser does not know Veynode's key yet", "Run vn in a terminal, and open the address it prints."]
        : [
            newsOf(at) ?? "Not connected",
            reach === "off"
              ? "This page connects as soon as it is there."
              : `${at.isHere ? "Veynode does not run on this computer" : `Veynode does not run on ${name}, or it cannot be reached`}. This page keeps trying.`,
          ]
  const again = status === "offline" && reach !== "off" && (() => tryNow(place))
  return main ? (
    <Lost mood="inactive" title={title} detail={detail}>
      {again && <LostButton onClick={again}>Try now</LostButton>}
    </Lost>
  ) : (
    <Empty title={`${title}. ${detail}`}>
      {again && (
        <Button variant="outline" onClick={again}>
          Try now
        </Button>
      )}
    </Empty>
  )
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

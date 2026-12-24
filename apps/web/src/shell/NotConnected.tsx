import { Button, Spinner } from "@veynode/ui"

import { loadAnew } from "../data/new-page"
import { useNode, useNodes, useOwnName } from "../data/node"
import { type Place, tooOld } from "../data/nodes"
import { useAppNavigator } from "../navigation"
import { later } from "./later"
import { HomeButton, Lost, LostButton } from "./Lost"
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
  /** Whose node it is. Without a word it is that of the computer the page comes from, or of one that is too old. */
  place?: Place | undefined
  /** It is what the person came for, not something beside it: there is room to say how Veynode is started. */
  main?: boolean
}

/** In place of what only a computer's node can tell. */
export function NotConnected({ place, main = false }: NotConnectedProps) {
  const navigator = useAppNavigator()
  const { places } = useNodes()
  const ownView = useNode()
  const own = ownView.status
  const ownName = useOwnName().name
  const neverStarted = useNeverStarted()
  // Without the node of the one the page comes from there is no way to another one's.
  const which = place ?? places.find(({ view }) => view.status === "outdated")
  const other = own === "online" && which?.id !== undefined ? which : undefined
  const name = other?.name ?? ownName
  const view = other?.view ?? ownView
  const { status } = view
  if (main && neverStarted) return <StartVeynode />
  if (status === "connecting")
    return (
      <div className="grid flex-1 place-items-center">
        <Spinner />
      </div>
    )
  const old = tooOld(view)
  const [title, detail] =
    old === "computer"
      ? [`Veynode on ${name} is too old for this page`, "This page connects as soon as it is updated."]
      : old === "page"
        ? [
            `This page is too old for Veynode on ${name}`,
            "Reload it. If it stays as it is, update the computer or the gateway it comes from.",
          ]
        : status === "locked"
          ? ["This browser does not know Veynode's key yet", "Run vn in a terminal, and open the address it prints."]
          : [
              `Veynode is not running on ${name}${other ? ", or it cannot be reached" : ""}`,
              "This page connects as soon as it is.",
            ]
  const [label, act] = old === "page" ? ["Reload", loadAnew] : ["Update", () => navigator.openOverlay("update")]
  return main ? (
    <Lost mood="inactive" title={title} detail={detail}>
      {old && <LostButton onClick={act}>{label}</LostButton>}
    </Lost>
  ) : (
    <Empty title={`${title}. ${detail}`}>
      {old && (
        <Button size="sm" variant="outline" onClick={act}>
          {label}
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

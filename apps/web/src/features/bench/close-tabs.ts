import { type BenchTab, REOPENS_BY_ID } from "@veynode/protocol"
import { toast } from "@veynode/ui"

import { Disconnected } from "../../data/link"
import type { Place } from "../../data/nodes"
import { tell } from "../../shell/tell"
import { titleOf } from "./look"

/** The node has a closed tab for a minute. Under the pointer the toast would stay for longer than that. */
const KEPT_MS = 55_000

/** What ends with its tab, or is deleted: any other tab can be opened again as it was. */
const ENDS = {
  terminal: { title: "Terminal closed", sticker: "terminal" },
  chat: { title: "Side chat closed", sticker: "cards" },
} as const
const endOf = ({ kind }: BenchTab) => (kind === "terminal" || kind === "chat" ? ENDS[kind] : undefined)

/** Tabs of one session. */
type Closing = { place: Place; sessionId: string; tabs: BenchTab[] }

/**
 * Closes tabs because the person wants it. Where something would end with them, they can take it back. `onBack`: they
 * did, and it is there again.
 */
export function closeTabs(all: Closing[], onBack: () => void): void {
  const until = Date.now() + KEPT_MS
  const closed = all.map(({ place, sessionId, tabs }) =>
    place.node.closeTabs(
      sessionId,
      tabs.map(({ id }) => id),
    ),
  )
  const able = all
    .filter(({ place }) => place.view.protocol >= REOPENS_BY_ID)
    // A blank one does not come back.
    .map((one) => ({ ...one, tabs: one.tabs.filter(({ kind }) => kind !== "blank") }))
  const ending = able.flatMap(({ sessionId, tabs }) =>
    tabs.flatMap((tab) => {
      const end = endOf(tab)
      return end ? [{ ...end, name: titleOf(sessionId, tab) }] : []
    }),
  )
  const count = able.reduce((sum, { tabs }) => sum + tabs.length, 0)
  const [first] = ending
  let takeAway: (() => void) | undefined
  if (first) {
    const title = count === 1 ? first.title : `${count} tabs closed`
    const undo = () => void reopen(able, until).then(onBack, tell)
    const names = ending.map(({ name }) => name).join(", ")
    // One that has no name of its own is said already.
    const detail = title === `${names} closed` ? undefined : names
    takeAway = toast.undo(title, undo, () => clearTimeout(late), { sticker: first.sticker, detail })
    const late = setTimeout(takeAway, KEPT_MS)
  }
  Promise.all(closed).catch((error: Error) => {
    // Without a connection nobody knows whether the node has heard of it.
    if (!(error instanceof Disconnected)) takeAway?.()
    tell(error)
  })
}

async function reopen(all: Closing[], until: number): Promise<void> {
  const isAway = all.some(({ place }) => place.node.view().status !== "online")
  const arrived = isAway
    ? toast.busy("Waiting for the connection", { sticker: "laptop", detail: "The tab comes back with it" })
    : undefined
  try {
    await Promise.all(
      all.map(async ({ place, sessionId, tabs }) => {
        // One after the other, from the left: so each comes to where it was.
        for (const { id } of tabs)
          await place.node.reopenTab(sessionId, id, until).catch((error: Error) => {
            throw error instanceof Disconnected
              ? new Disconnected(`Not brought back. ${place.name} was not connected in time`)
              : error
          })
      }),
    )
  } finally {
    arrived?.()
  }
}

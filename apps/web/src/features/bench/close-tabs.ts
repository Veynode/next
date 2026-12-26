import { type BenchTab, REOPENS_BY_ID } from "@veynode/protocol"
import { toast } from "@veynode/ui"

import { fileDrafts } from "../../data/file-drafts"
import { Disconnected } from "../../data/link"
import type { Place } from "../../data/nodes"
import { tell } from "../../shell/tell"
import { titleOf } from "./look"

/** The node has a closed tab for a minute. Under the pointer the toast would stay for longer than that. */
const KEPT_MS = 55_000

/** What ends with its tab, is deleted, or was not saved: any other tab can be opened again as it was. */
const ENDS = {
  terminal: { title: "Terminal closed", sticker: "terminal" },
  chat: { title: "Side chat closed", sticker: "cards" },
  /** With changes that are not saved. They are there again whenever the file is opened. */
  file: { title: "Closed, not saved yet", sticker: "doc" },
} as const
function endOf(sessionId: string, tab: BenchTab) {
  if (tab.kind === "file") return fileDrafts.of(sessionId, tab.path) && ENDS.file
  return tab.kind === "terminal" || tab.kind === "chat" ? ENDS[tab.kind] : undefined
}

/** Tabs of one session. */
type Closing = { place: Place; sessionId: string; tabs: BenchTab[] }

type Undoable = { all: Closing[]; names: string; until: number; onBack: (() => void) | undefined; late: Timer }
type Timer = ReturnType<typeof setTimeout>

const TOAST = "closed-tabs"
/** What the toast that is there brings back. A second one would lie over what is closed next. */
let undoable: Undoable | undefined

/**
 * Closes tabs because the person wants it. Where something would end with them, they can take it back, with all that
 * they closed while they still could. `onBack`: they did, and it is there again.
 */
export function closeTabs(all: Closing[], onBack?: () => void): void {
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
      const end = endOf(sessionId, tab)
      return end ? [{ ...end, name: titleOf(sessionId, tab) }] : []
    }),
  )
  const [first] = ending
  const takeAway = first && offerUndo(first, able, ending, onBack)
  Promise.all(closed).catch((error: Error) => {
    // Without a connection nobody knows whether the node has heard of it.
    if (!(error instanceof Disconnected)) takeAway?.()
    tell(error)
  })
}

type Ending = (typeof ENDS)[keyof typeof ENDS] & { name: string }

function offerUndo(first: Ending, closed: Closing[], ending: Ending[], onBack: (() => void) | undefined): () => void {
  const before = undoable
  clearTimeout(before?.late)
  const all = [...(before?.all ?? []), ...closed]
  const names = [before?.names, ...ending.map(({ name }) => name)].filter((name) => name !== undefined).join(", ")
  // The first of them is gone first.
  const until = before?.until ?? Date.now() + KEPT_MS
  const count = all.reduce((sum, { tabs }) => sum + tabs.length, 0)
  const title = count === 1 ? first.title : `${count} tabs closed`
  const now: Undoable = {
    all,
    names,
    until,
    // Where they were before all that.
    onBack: before?.onBack ?? onBack,
    late: setTimeout(() => takeAway(), until - Date.now()),
  }
  undoable = now
  const takeAway = toast.undo(
    title,
    () => void reopen(all, until).then(now.onBack, tell),
    () => {
      clearTimeout(now.late)
      undoable = undefined
    },
    {
      sticker: first.sticker,
      // One that has no name of its own is said already.
      detail: title === `${names} closed` ? undefined : names,
      known: TOAST,
    },
  )
  return takeAway
}

async function reopen(all: Closing[], until: number): Promise<void> {
  const isAway = all.some(({ place }) => place.node.view().status !== "online")
  const arrived = isAway
    ? toast.busy("Waiting for the connection", { sticker: "laptop", detail: "The tab comes back with it" })
    : undefined
  try {
    await Promise.all(
      all.map(async ({ place, sessionId, tabs }) => {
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

import type { OverlayComponent } from "@veynode/navigation/react"
import { Action, Actions, DialogHeader, DialogSubject, DialogTitle, Spinner } from "@veynode/ui"
import { ArrowRightToLineIcon, CopyXIcon, Undo2Icon, XIcon } from "lucide-react"
import { useState } from "react"

import { useOfSession, usePlace } from "../../data/node"
import { TabIcon, titleOf } from "./kinds"
import { CLOSE, CLOSE_OTHERS, CLOSE_RIGHT, othersOf, REOPEN, rightOf } from "./tab-menu"
import { useBenchTabs } from "./use-tabs"

/** What can be done with a tab, for a phone. The overlay is about `<session>:<tab>`. */
export const TabDialog: OverlayComponent = ({ overlay, close }) => {
  const [sessionId = "", ...rest] = (overlay.param ?? "").split(":")
  const id = rest.join(":")
  const { status } = usePlace(sessionId).view
  const loaded = useOfSession(sessionId, (view) => view.loaded)
  const bench = useBenchTabs(sessionId)
  const now = { tabs: bench.tabs, canReopen: bench.canReopen }
  // What was done here is not to be seen here: the dialog leaves as it was.
  const [last, setLast] = useState<typeof now>()
  const { tabs, canReopen } = last ?? now
  const tab = tabs.find((one) => one.id === id)
  const act = (action: () => void) => () => {
    setLast(now)
    close()
    action()
  }
  if (!tab)
    return (
      <>
        <DialogHeader className="pr-10">
          <DialogTitle className="leading-normal">
            {loaded ? "This tab was closed" : status === "online" ? "Tab" : "Not connected"}
          </DialogTitle>
        </DialogHeader>
        {!loaded && status === "online" && <Spinner className="mx-auto" />}
      </>
    )
  const others = othersOf(tabs, id)
  const right = rightOf(tabs, id)
  return (
    <>
      <DialogSubject icon={<TabIcon sessionId={sessionId} tab={tab} size={32} />} name={titleOf(tab)} />
      <div className="flex flex-col gap-3">
        <Actions>
          <Action icon={<XIcon />} name={CLOSE} onClick={act(() => bench.close([id]))} />
          <Action
            icon={<CopyXIcon />}
            name={CLOSE_OTHERS}
            disabled={others.length === 0}
            onClick={act(() => bench.close(others))}
          />
          <Action
            icon={<ArrowRightToLineIcon />}
            name={CLOSE_RIGHT}
            disabled={right.length === 0}
            onClick={act(() => bench.close(right))}
          />
        </Actions>
        <Actions>
          <Action icon={<Undo2Icon />} name={REOPEN} disabled={!canReopen} onClick={act(bench.reopen)} />
        </Actions>
      </div>
    </>
  )
}

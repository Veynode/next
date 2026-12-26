import { type OverlayComponent, useStackState } from "@veynode/navigation/react"
import { type BenchTab, canSend } from "@veynode/protocol"
import { Action, Actions, DialogHeader, DialogSubject, DialogTitle, Spinner } from "@veynode/ui"
import { AppWindowIcon, ArrowRightToLineIcon, CopyXIcon, MessageSquareShareIcon, Undo2Icon, XIcon } from "lucide-react"
import { useState } from "react"

import { useOfSession, usePlace } from "../../data/node"
import { useAppNavigator } from "../../navigation"
import { newsOf } from "../../shell/reach"
import { TabIcon, titleOf } from "./look"
import {
  CLOSE,
  CLOSE_OTHERS,
  CLOSE_RIGHT,
  isInGrid,
  MOVE_TO_CHAT,
  MOVE_TO_GLOBAL,
  othersOf,
  paramOf,
  REOPEN,
  rightOf,
  tabIn,
} from "./tab-menu"
import { isBlank, useGlobalTabs } from "./use-global"
import { useBenchTabs } from "./use-tabs"

type About = { param: string; close: () => void }

/** What can be done with a tab, for a phone. The overlay is about `<session>:<tab>`, or the blank one of Global. */
export const TabDialog: OverlayComponent = ({ overlay: { param = "" }, close }) => {
  const { sessionId } = tabIn(param)
  const isInGlobal = usePlace(sessionId).view.global?.session.id === sessionId || isBlank(param)
  const Tab = isInGlobal ? InGlobal : InBench
  return <Tab param={param} close={close} />
}

function InGlobal({ param, close }: About) {
  const { tabs, canReopen, close: closeTabs, closeInGrid, reopen } = useGlobalTabs()
  const { overlays } = useStackState()
  const now = {
    tabs: tabs.map(({ key, ...tab }) => ({ id: key, ...tab })),
    canReopen,
    canLeave: tabs.some(({ key, tab }) => key === param && canSend(tab)),
  }
  return (
    <Choices
      id={param}
      now={now}
      close={close}
      onClose={isInGrid(overlays) ? closeInGrid : closeTabs}
      onReopen={reopen}
    />
  )
}

function InBench({ param, close }: About) {
  const { sessionId, tabId } = tabIn(param)
  const place = usePlace(sessionId)
  const loaded = useOfSession(sessionId, (view) => view.loaded)
  const bench = useBenchTabs(sessionId)
  const { overlays } = useStackState()
  const now = {
    tabs: bench.tabs.map((tab) => ({ id: tab.id, sessionId, tab })),
    canReopen: bench.canReopen,
    canLeave: bench.canLeave(tabId),
  }
  return (
    <Choices
      id={tabId}
      now={now}
      waiting={loaded ? undefined : (newsOf(place, true) ?? "Tab")}
      close={close}
      onClose={isInGrid(overlays) ? bench.closeInGrid : bench.close}
      onReopen={bench.reopen}
      toGlobal={bench.canGoGlobal(tabId) ? () => bench.toGlobal(tabId) : undefined}
    />
  )
}

type Now = { tabs: { id: string; sessionId: string; tab: BenchTab }[]; canReopen: boolean; canLeave: boolean }

function Choices({
  id,
  now,
  waiting,
  close,
  onClose,
  onReopen,
  toGlobal,
}: {
  id: string
  now: Now
  /** Why the tabs are not known yet. */
  waiting?: string | undefined
  close: () => void
  onClose: (ids: string[]) => void
  onReopen: () => void
  /** Not for one that is there. */
  toGlobal?: (() => void) | undefined
}) {
  const navigator = useAppNavigator()
  // What was done here is not to be seen here: the dialog leaves as it was.
  const [last, setLast] = useState<Now>()
  const { tabs, canReopen, canLeave } = last ?? now
  const one = tabs.find((tab) => tab.id === id)
  const act = (action: () => void) => () => {
    setLast(now)
    close()
    action()
  }
  if (!one)
    return (
      <>
        <DialogHeader>
          <DialogTitle>{waiting ?? "This tab was closed"}</DialogTitle>
        </DialogHeader>
        {waiting === "Tab" && <Spinner className="mx-auto" />}
      </>
    )
  const { sessionId, tab } = one
  const others = othersOf(tabs, id)
  const right = rightOf(tabs, id)
  return (
    <>
      <DialogSubject icon={<TabIcon sessionId={sessionId} tab={tab} size={32} />} name={titleOf(sessionId, tab)} />
      <div className="flex flex-col gap-3">
        <Actions>
          <Action icon={<XIcon />} name={CLOSE} onClick={act(() => onClose([id]))} />
          <Action
            icon={<CopyXIcon />}
            name={CLOSE_OTHERS}
            disabled={others.length === 0}
            onClick={act(() => onClose(others))}
          />
          <Action
            icon={<ArrowRightToLineIcon />}
            name={CLOSE_RIGHT}
            disabled={right.length === 0}
            onClick={act(() => onClose(right))}
          />
        </Actions>
        {canLeave && (
          <Actions>
            {toGlobal && <Action icon={<AppWindowIcon />} name={MOVE_TO_GLOBAL} onClick={act(toGlobal)} />}
            <Action
              icon={<MessageSquareShareIcon />}
              name={MOVE_TO_CHAT}
              // The chats it can go to take the place of this dialog.
              onClick={() => navigator.openOverlay("move-tab", { param: paramOf(sessionId, tab.id), replace: true })}
            />
          </Actions>
        )}
        <Actions>
          <Action icon={<Undo2Icon />} name={REOPEN} disabled={!canReopen} onClick={act(onReopen)} />
        </Actions>
      </div>
    </>
  )
}

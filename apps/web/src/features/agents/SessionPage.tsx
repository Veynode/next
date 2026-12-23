import { AppsContext } from "@veynode/chat"
import { type ChatApp } from "@veynode/chat/log"
import { useMode, usePage, useStackState } from "@veynode/navigation/react"
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@veynode/ui"
import { EllipsisIcon } from "lucide-react"
import { useCallback, useEffect, useState } from "react"

import { useNodes, usePlace } from "../../data/node"
import { isBench, useAppNavigator } from "../../navigation"
import { TitleBar } from "../../shell/Page"
import { BenchToggle } from "../bench/BenchToggle"
import { SessionRoom } from "../bench/chat/SessionRoom"
import { SessionTerminal } from "../bench/terminal/SessionTerminal"
import { SessionIcon } from "./SessionIcon"
import { NoChat } from "../../shell/NotConnected"
import { SessionApp } from "./SessionApp"
import { SessionMenuItems, useSessionActions } from "./SessionActions"
import { useKeepBench } from "./session-link"
import { TitleField } from "./TitleField"

/**
 * An agent's session: the talk, what it does, and what it asks. An agent is a tool: the title is the work, not a name.
 * Without an agent it is a terminal.
 */
export function SessionPage() {
  const { entry, active, backTo, goBack } = usePage()
  const benchOpen = useStackState().stack.some(isBench)
  useKeepBench(benchOpen)
  const sessionId = entry.params.sessionId ?? ""
  const { sessions } = useNodes()
  const { id: computer, name: computerName, node, view } = usePlace(sessionId)
  const { status } = view
  const { rename } = useSessionActions()
  const navigator = useAppNavigator()
  const phone = useMode() === "stack"
  const [renaming, setRenaming] = useState(false)
  const session = sessions.find(({ id }) => id === sessionId)
  const drawApp = useCallback((app: ChatApp) => <SessionApp sessionId={sessionId} app={app} />, [sessionId])

  useEffect(() => {
    if (active) node.looked(sessionId)
  }, [active, node, sessionId])

  if (!session)
    return (
      <div className="flex h-full min-w-0 flex-1 flex-col bg-background">
        <TitleBar title={entry.title} onBack={backTo && goBack} />
        <NoChat main />
      </div>
    )

  const isTerminal = session.agent === undefined
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background [--title-inset:calc(57px+var(--stack-inset-top,0px))]">
      {/* Over a talk it has no room of its own: that goes on under it. */}
      <div className={isTerminal ? "flex-none" : "absolute inset-x-0 top-0 z-10"}>
        <TitleBar
          wide={isTerminal}
          title={session.title}
          icon={<SessionIcon session={session} size={16} />}
          // Its folder is in the list and in Details. Only another computer has to be said here.
          detail={status !== "online" && status !== "connecting" ? "Not connected" : computer && computerName}
          onBack={backTo && goBack}
          onTitle={() => (phone ? rename(session) : setRenaming(true))}
          field={
            renaming && (
              <TitleField
                session={session}
                className="field-sizing-content -mx-1 w-auto max-w-[calc(100%+8px)] min-w-12 bg-muted! px-1"
                onDone={() => setRenaming(false)}
              />
            )
          }
        >
          <DropdownMenu
            onOpenChange={(opens, details) => {
              if (!opens || !phone) return
              // As with a long press in the list.
              details.cancel()
              navigator.openOverlay("chat", { param: sessionId })
            }}
          >
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="More" />}>
              <EllipsisIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <SessionMenuItems session={session} onRename={() => setRenaming(true)} />
            </DropdownMenuContent>
          </DropdownMenu>
          <BenchToggle sessionId={sessionId} />
        </TitleBar>
      </div>
      {isTerminal ? (
        <SessionTerminal session={session} />
      ) : (
        <AppsContext value={drawApp}>
          <SessionRoom session={session} />
        </AppsContext>
      )}
    </div>
  )
}

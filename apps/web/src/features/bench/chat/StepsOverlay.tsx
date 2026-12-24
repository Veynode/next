import { useQuery } from "@tanstack/react-query"
import { AppsContext, type RowParts, StepsDialog } from "@veynode/chat"
import { atRest, type ChatApp, type Timeline } from "@veynode/chat/log"
import { type OverlayComponent, PageProvider, useMode, useStackState } from "@veynode/navigation/react"
import type { Session } from "@veynode/protocol"
import { DialogHeader, DialogTitle, Spinner } from "@veynode/ui"
import { useCallback, useMemo } from "react"

import { useOfSession, usePlace, useSession } from "../../../data/node"
import { useAppNavigator } from "../../../navigation"
import { useWhyMissing } from "../../../shell/use-session-of"
import { followLinks } from "../follow-links"
import { useLinks } from "../links"
import { backToQuery } from "../queries"
import { useOpenFile } from "../use-open-file"
import { SessionApp } from "./SessionApp"
import { useIsAway } from "./use-away"
import { useRowParts } from "./use-row-parts"

/** Opens the dialog of a line of steps in a chat. Only on a phone: on a wide screen a line opens in its place. */
export function useOpenSteps(chat: string): ((line: string) => void) | undefined {
  const navigator = useAppNavigator()
  const phone = useMode() === "stack"
  const open = useCallback(
    (line: string) => {
      // Two quick taps open one.
      if (navigator.getState().overlays.some(({ id }) => id === "steps")) return
      navigator.openOverlay("steps", { param: `${chat}:${line}` })
    },
    [navigator, chat],
  )
  return phone ? open : undefined
}

/** What a line of steps in a chat stands for. The overlay is about `<chat>:<line>`, and an agent chose what is in that. */
export const StepsOverlay: OverlayComponent = ({ overlay: { param = "" }, close }) => {
  const chat = param.slice(0, param.indexOf(":"))
  const { sessions, sides } = usePlace(chat).view
  const session = [...sessions, ...sides].find(({ id }) => id === chat)
  const missing = useWhyMissing()
  const page = useStackState().stack.at(-1)
  if (!session || !page) return <Instead>{missing}</Instead>
  return (
    // What is in a chat asks whether its page is in front.
    <PageProvider entry={page}>
      <Steps session={session} line={param.slice(chat.length + 1)} close={close} />
    </PageProvider>
  )
}

/** Without words: they are on their way. */
function Instead({ children }: { children?: string | undefined }) {
  if (children === undefined)
    return (
      <>
        <DialogTitle className="sr-only">Steps</DialogTitle>
        <Spinner className="mx-auto my-6" />
      </>
    )
  return (
    <DialogHeader className="pr-10">
      <DialogTitle className="leading-normal">{children}</DialogTitle>
    </DialogHeader>
  )
}

function Steps({ session, line, close }: { session: Session; line: string; close: () => void }) {
  const { id: chat, parentSessionId } = session
  const { timeline, loaded, readable } = useSession(chat)
  const { status } = usePlace(chat).view
  const tasks = useOfSession(chat, ({ state }) => state.tasks)
  // As in the talk, which this lies over.
  const isAway = useIsAway(chat)
  const isOld = readable && (!loaded || isAway)
  const shown = useMemo(() => (isOld ? atRest(timeline) : timeline), [timeline, isOld])
  const own = { ...useRowParts(session), line, onAsked: close }
  const openFile = useOpenFile(session, parentSessionId)
  const drawApp = (app: ChatApp) => <SessionApp sessionId={chat} app={app} onLeave={close} />
  return (
    <div
      className="contents"
      onClick={useLinks(parentSessionId ?? chat)}
      {...followLinks((file) => {
        close()
        openFile(file)
      })}
    >
      {/* A side chat draws none in its talk either. */}
      <AppsContext value={parentSessionId === undefined ? drawApp : null}>
        <StepsDialog
          {...own}
          timeline={shown}
          tasks={loaded && !isAway ? tasks : undefined}
          missing={
            loaded ? (
              <FurtherBack {...own} chat={chat} timeline={timeline} />
            ) : (
              <Instead>{status === "connecting" || status === "online" ? undefined : "Not connected"}</Instead>
            )
          }
        />
      </AppsContext>
    </div>
  )
}

/** The page was loaded again, and has only the last part of the chat. */
function FurtherBack({
  chat,
  timeline,
  ...own
}: RowParts & { chat: string; timeline: Timeline; line: string; onAsked: () => void }) {
  const { data, error } = useQuery(backToQuery(chat, timeline, own.line))
  if (data) return <StepsDialog {...own} timeline={data} missing={null} />
  if (data === null) return <Instead>This is not in the chat any more</Instead>
  return <Instead>{error?.message}</Instead>
}

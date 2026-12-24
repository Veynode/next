import { AppCard, InlineApp } from "@veynode/chat"
import { type ChatApp } from "@veynode/chat/log"
import { useSetAtom } from "jotai"
import { use } from "react"

import { useBenchTabs } from "../use-tabs"
import { AppInTalkContext, closeInTalkAtom } from "./app-in-talk"

type SessionAppProps = {
  sessionId: string
  app: ChatApp
  /** Something lies over the conversation, and goes first. */
  onLeave?: (() => void) | undefined
}

/** An App in a session's conversation, which leads to its tab in the bench. The last one runs in its place. */
export function SessionApp({ sessionId, app, onLeave }: SessionAppProps) {
  const { panes, open } = useBenchTabs(sessionId)
  const inTalk = use(AppInTalkContext)
  const closeInTalk = useSetAtom(closeInTalkAtom)
  const onOpen = () => {
    onLeave?.()
    open({ kind: "app", appId: app.id })
  }
  if (inTalk?.app.id === app.id) return <InlineApp {...inTalk} onOpen={onOpen} onClose={() => closeInTalk(app.id)} />
  return (
    <AppCard
      app={app}
      shown={panes.some(({ front }) => front?.kind === "app" && front.appId === app.id)}
      onOpen={onOpen}
    />
  )
}

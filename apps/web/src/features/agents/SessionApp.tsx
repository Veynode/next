import { AppCard, InlineApp } from "@veynode/chat"
import { type ChatApp } from "@veynode/chat/log"
import { use } from "react"

import { AppInTalkContext } from "../bench/chat/app-in-talk"
import { useBenchTabs } from "../bench/use-tabs"

/** An App in a session's conversation, which leads to its tab in the bench. The last one runs in its place. */
export function SessionApp({ sessionId, app }: { sessionId: string; app: ChatApp }) {
  const { panes, open } = useBenchTabs(sessionId)
  const inTalk = use(AppInTalkContext)
  const onOpen = () => open({ kind: "app", appId: app.id })
  if (inTalk?.app.id === app.id) return <InlineApp {...inTalk} onOpen={onOpen} />
  return (
    <AppCard
      app={app}
      shown={panes.some(({ front }) => front?.kind === "app" && front.appId === app.id)}
      onOpen={onOpen}
    />
  )
}

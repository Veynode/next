import { AppsContext } from "@veynode/chat"
import { type AppHost, type ChatApp, lastApp, type Timeline } from "@veynode/chat/log"
import { usePage } from "@veynode/navigation/react"
import { atom, useAtomValue } from "jotai"
import { createContext, use, useEffect, useState, useSyncExternalStore } from "react"

import { useOfSession, usePlace } from "../../../data/node"
import { savedAtom, strings } from "../../../shell/use-saved"

type AppInTalk = { app: ChatApp; host: AppHost; height: number | undefined }

/** The App that runs in the conversation itself. The others have only their cards. */
export const AppInTalkContext = createContext<AppInTalk | undefined>(undefined)

/** Far more than there are chats somebody still opens. */
const MOST_CLOSED = 200
const closedAppsAtom = savedAtom("closed-apps", strings, true)
/** The person does not want this App in the conversation any more: it has only its card, from now on. */
export const closeInTalkAtom = atom(null, (get, set, appId: string) =>
  set(closedAppsAtom, [...get(closedAppsAtom).filter((id) => id !== appId), appId].slice(-MOST_CLOSED)),
)

/**
 * It is the last one that the agent brought, unless it is beside the chat, was closed, or is not for a place as small as
 * this. Without a timeline the chat is not read yet.
 */
export function useAppInTalk(sessionId: string, timeline: Timeline | undefined): AppInTalk | undefined {
  const { apps } = usePlace(sessionId).node
  // A side chat draws no Apps.
  const draws = use(AppsContext) !== null
  // A page that is still built out of sight has no time for it.
  const { active } = usePage()
  const [seen, setSeen] = useState(active)
  if (active && !seen) setSeen(true)
  const last = draws && timeline ? lastApp(timeline) : undefined
  // It may be in what the page has not read, or has let go of: then the one that runs goes on.
  const isKnown = last !== undefined || (timeline !== undefined && !timeline.earlier)
  const height = useSyncExternalStore(
    apps.subscribe,
    () => last && apps.height(sessionId, last.id),
    () => undefined,
  )
  const isClosed = useAtomValue(closedAppsAtom).includes(last?.id ?? "")
  const app = height === null || isClosed ? undefined : last
  useEffect(() => {
    if (draws && isKnown) apps.setInTalk(sessionId, app?.id)
  }, [apps, draws, isKnown, sessionId, app?.id])
  const hasTab = useOfSession(sessionId, ({ state }) =>
    state.bench.tabs.some((tab) => tab.kind === "app" && tab.appId === app?.id),
  )
  if (!app || !seen || hasTab) return undefined
  return { app, host: apps.host(sessionId, app), height: height ?? undefined }
}

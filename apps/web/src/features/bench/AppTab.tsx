import { useMutation, useQueryClient } from "@tanstack/react-query"
import { AppAsk, AppSlot } from "@veynode/chat"
import type { AppHost, ChatApp, ToolItem } from "@veynode/chat/log"
import type { BenchTab, OwnApp, Session } from "@veynode/protocol"
import { usePage } from "@veynode/navigation/react"
import { Notice, Spinner } from "@veynode/ui"
import { memo, useEffect, useRef } from "react"

import { Disconnected } from "../../data/link"
import { nodes, useOfSession, usePlace, usePlaceAt } from "../../data/node"
import { isGone, type Place, tooOld } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { useAppNavigator } from "../../navigation"
import { Empty } from "../../shell/Page"
import { SwipeEdge } from "../../shell/SwipeEdge"
import { appAskIn } from "./app-ask"
import { callsOn, editingCalls, editsOf, filesChanged } from "./chat-edits"
import { wholeQuery } from "./queries"
import { useAll } from "./use-all"
import { useTalk } from "./use-talk"

/** An App from the conversation. This is the one place it runs in, for as long as its tab is there. */
export function AppTab({ session, tab }: { session: Session; tab: Extract<BenchTab, { kind: "app" }> }) {
  const { all, ready, error } = useAll(session.id, "apps")
  const { apps } = usePlace(session.id).node
  const call = all.items.find((item) => item.kind === "tool" && item.app?.id === tab.appId)
  const app = call?.kind === "tool" ? call.app : undefined
  // It may have come with its tab from another session, and is here before the node has said what it is.
  const host = app ? apps.host(session.id, app) : apps.running(session.id, tab.appId)
  if (host) return <Running session={session} appId={tab.appId} of={tab.of} app={app} host={host} />
  if (ready || error) return <Empty title={error ? error.message : "This App is not in the chat any more"} />
  return (
    <div className="grid flex-1 place-items-center">
      <Spinner />
    </div>
  )
}

/** What one of Veynode's own Apps runs in. Its chat is only a name for what the person has written in it. */
const ownHost = ({ id, cwd }: Session, app: OwnApp, title: string) =>
  nodes.of(id).node.apps.host(id, { id: app, title, server: "Veynode", input: { folder: cwd, chat: id } }, true)

/**
 * An App that comes with Veynode. It alone is told what the agent said it changed in the conversation: the files, and
 * the texts of one when it asks for them.
 */
export function OwnTab({
  session,
  tab,
  title,
}: {
  session: Session
  tab: Extract<BenchTab, { kind: "own" }>
  title: string
}) {
  const { all, ready } = useAll(session.id, "edits")
  const { cwd } = session
  const host = ownHost(session, tab.app, title)
  const queries = useQueryClient()
  const { active } = usePage()
  const talk = useTalk()
  // Out of sight it has nothing to keep up to date.
  useEffect(() => {
    host.tell({ "veynode/shown": active })
    return () => host.tell({ "veynode/shown": false })
  }, [host, active])
  // A session that is a terminal has nobody to tell.
  const hasAgent = session.agent !== undefined
  useEffect(() => host.tell({ "veynode/takes-files": hasAgent }), [host, hasAgent])
  const calls = useSame(editingCalls(all))
  useEffect(() => {
    // They are on their way. One that runs already keeps those it knows from before.
    if (!ready) return host.tell({ "veynode/edits": null })
    host.tell({ "veynode/edits": filesChanged(calls, cwd) }, async (path) => {
      const read = async (call: ToolItem) =>
        call.more === undefined
          ? call
          : {
              ...call,
              ...(await queries.fetchQuery({
                ...wholeQuery(session.id, call),
                // The App keeps what it shows until this is here: it waits for the connection.
                networkMode: "online",
                retry: (_, error) => error instanceof Disconnected,
              })),
            }
      return editsOf(await Promise.all(callsOn(calls, cwd, path).map(read)), cwd, path)
    })
  }, [host, calls, cwd, ready, queries, session.id])
  return (
    <div className="relative min-h-0 flex-1">
      {talk.mark}
      <AppSlot host={host} onMessage={talk.show} />
      <SwipeEdge />
    </div>
  )
}

/** The same list for as long as the same is in it: the conversation grows with every word, its edits seldom. */
function useSame(calls: ToolItem[]): ToolItem[] {
  const kept = useRef(calls)
  if (kept.current.length !== calls.length || kept.current.some((call, i) => call !== calls[i])) kept.current = calls
  return kept.current
}

/** Why an App of another computer has nothing to ask. `its`: that computer, `place`: the one of the chat. */
function newsOfServer(isElsewhere: boolean, its: Place | undefined, place: Place): string | undefined {
  // While that one cannot be reached itself, nobody knows more, and the page says so elsewhere.
  if (!isElsewhere || place.reach !== "there" || place.view.status !== "online") return undefined
  if (!its) return "Its computer is not in your account any more"
  // One of another version than this page may still speak with the computer of the chat, which is what counts.
  return isGone(its) && tooOld(its.view) === undefined ? `${its.name} is not connected now` : undefined
}

/** The conversation grows with every word, and nothing here changes with that. */
const Running = memo(function Running({
  session,
  appId,
  of,
  app,
  host,
}: {
  session: Session
  appId: string
  /** The other computer its server is on. */
  of: string | undefined
  app: ChatApp | undefined
  host: AppHost
}) {
  const navigator = useAppNavigator()
  const talk = useTalk()
  const place = usePlace(session.id)
  const news = newsOfServer(of !== undefined, usePlaceAt(of), place)
  // The tool may still be working.
  useEffect(() => app && host.update(app), [host, app])
  const call = useOfSession(session.id, (view) => appAskIn(view, appId))
  const requestId = call?.ask?.requestId
  const hasAgent = session.agent !== undefined
  const answer = useMutation(nodeMutation("session/answer", place.node))
  return (
    <>
      {news && (
        // The page is kept with the chat, and what it asks of its server fails.
        <Notice className="mx-3 my-2">
          <span className="min-w-0 flex-1">{news}, so this App cannot get anything new</span>
        </Notice>
      )}
      <div className="relative min-h-0 flex-1">
        {talk.mark}
        <AppSlot
          host={host}
          // To the composer, where its words are now.
          onMessage={() => (hasAgent ? talk.show() : navigator.to("/new"))}
        />
        <SwipeEdge />
        {call && requestId !== undefined && (
          // Only there too: beside the App the conversation asks, and once is enough. Without an agent there is none.
          <div
            className={`absolute inset-x-3 bottom-[calc(12px+var(--stack-inset-bottom,0px))] mx-auto max-w-md ${hasAgent ? "@min-[720px]:hidden" : ""}`}
          >
            <AppAsk
              key={requestId}
              call={call}
              busy={answer.isPending}
              onAnswer={(given) => answer.mutate({ sessionId: session.id, requestId, answer: given })}
            />
          </div>
        )}
      </div>
    </>
  )
})

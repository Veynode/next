import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  AgentComposer,
  AppIconContext,
  ChatRoom,
  type DrawLinkedPicture,
  type DrawPicture,
  type OnSecret,
  putBack,
  SecretContext,
  type Takeovers,
  TakeoversContext,
  wordsThatShine,
} from "@veynode/chat"
import { atRest, type ToolItem } from "@veynode/chat/log"
import { usePage } from "@veynode/navigation/react"
import type { Answer, BenchTab, PromptContent, Session } from "@veynode/protocol"
import { toast } from "@veynode/ui"
import { useAtomValue } from "jotai"
import { type ComponentProps, type ReactNode, useCallback, useMemo, useState } from "react"

import { Disconnected } from "../../../data/link"
import { useOfSession, usePlace, useSession } from "../../../data/node"
import { type Place, placeKey } from "../../../data/nodes"
import { keepSent } from "../../../data/pictures"
import { nodeMutation } from "../../../data/queries"
import { readingPlace } from "../../../data/reading"
import { unsent, useUnsent } from "../../../data/unsent"
import { sessionPages, useAppNavigator } from "../../../navigation"
import { AgentIcon } from "../../../shell/AgentIcon"
import { SessionAppIcon } from "../../../shell/AppIcon"
import { computerUser } from "../../../shell/computer-use"
import { connected } from "../../../shell/connected"
import { ComputerUseNotice } from "../../../shell/ComputerUseNotice"
import { NotConnected } from "../../../shell/NotConnected"
import { TakeoverNotice } from "../../../shell/TakeoverNotice"
import { tell } from "../../../shell/tell"
import { contextQuery, wholeQuery } from "../queries"
import { useBringTab, useOpenTab } from "../use-tabs"
import { shownItemAtom, useTaskActions } from "../use-tasks"
import { AppInTalkContext, useAppInTalk } from "./app-in-talk"
import { LinkedPicture } from "./LinkedPicture"
import { NamedPicture } from "./NamedPicture"
import { useOpenPicture } from "./PictureOverlay"
import { Talk } from "./Talk"

/** The talk of a session, and where the person writes. */
export function SessionRoom({ session, above }: { session: Session; above?: ReactNode }) {
  const { id: sessionId } = session
  const place = usePlace(sessionId)
  const { node: there } = place
  const { status, agents } = place.view
  const state = useOfSession(sessionId, (view) => view.state)
  const readable = useOfSession(sessionId, (view) => view.readable)
  const loaded = useOfSession(sessionId, (view) => view.loaded)
  // That it worked is in the session itself, which the node sends.
  const stop = useMutation(nodeMutation("session/cancel", there))
  const configure = useMutation(nodeMutation("session/configure", there))
  const note = useMutation(nodeMutation("app/note", there))
  const context = useQuery(contextQuery(session))
  const onNearEndChange = useCallback((near: boolean) => there.seesEnd(sessionId, near), [there, sessionId])
  const onAnswer = useCallback(
    // What was answered comes back in the log. An answer nobody waits for any more is nothing to tell.
    (requestId: string, answer: Answer) =>
      void there.request("session/answer", { sessionId, requestId, answer }).catch((error: Error) => {
        if (error instanceof Disconnected) tell(error)
      }),
    [there, sessionId],
  )
  // Not a mutation: react-query keeps what those are given.
  const onSecret = useCallback<OnSecret>(
    (requestId, secret) => there.request("session/secret", { sessionId, requestId, secret }).then(() => {}, tell),
    [there, sessionId],
  )
  const queries = useQueryClient()
  const readWhole = useCallback(
    (call: ToolItem) => queries.fetchQuery(wholeQuery(sessionId, call)),
    // Another function when the connection is back: what is open and did not come is asked for again.
    // oxlint-disable-next-line react/exhaustive-deps
    [queries, sessionId, status],
  )
  const retry = useCallback(
    () => there.request("session/retry", { sessionId }).then(() => {}, tell),
    [there, sessionId],
  )
  const { onStop: onStopTask, onSee: onSeeTasks } = useTaskActions(sessionId)
  const shows = useAtomValue(shownItemAtom)
  const openPicture = useOpenPicture(sessionId)
  const drawPicture = useCallback<DrawPicture>(
    (named, room) => <NamedPicture {...room} chat={sessionId} named={named} />,
    [sessionId],
  )
  const drawLinked = useCallback<DrawLinkedPicture>(
    (picture) => <LinkedPicture {...picture} chat={sessionId} />,
    [sessionId],
  )
  const drawAppIcon = useCallback(
    (server: string, size: number) => <SessionAppIcon sessionId={sessionId} server={server} size={size} />,
    [sessionId],
  )
  const takeBack = async () => {
    const taken = await Promise.allSettled(state.queue.map(({ id: promptId }) => there.unqueue(sessionId, promptId)))
    // The agent has read the others meanwhile.
    const prompts = taken.flatMap((one) => (one.status === "fulfilled" && one.value ? [one.value] : []))
    if (prompts.length > 0) unsent.change(sessionId, (now) => putBack(now, prompts))
  }
  const usesComputer = computerUser(place)?.session.id === sessionId
  const isSide = session.parentSessionId !== undefined
  // It may not be installed any more.
  const { agent: agentId = "" } = session
  const agent = agents.find(({ id }) => id === agentId) ?? { id: agentId, name: agentId }
  const bringTab = useBringTab(sessionId)
  const askAside = async (prompt: PromptContent[]) => {
    const bring = bringTab()
    bring(await there.request("bench/open", { sessionId, kind: "chat", ...(prompt.length > 0 && { prompt }) }))
  }
  /** What was selected waits in a new side chat for what the person asks about it. */
  const quoteAside = async (text: string) => {
    if (!connected(there)) return
    const bring = bringTab()
    try {
      const tabId = await there.request("bench/open", { sessionId, kind: "chat" })
      // The node tells what the tabs are now before it answers.
      const tab = there.session(sessionId).state.bench.tabs.find(({ id }) => id === tabId)
      if (tab?.kind === "chat") unsent.addSelection(tab.sessionId, { from: "chat", text })
      bring(tabId)
    } catch (error) {
      tell(error as Error)
    }
  }
  // A side chat is itself a tab beside its chat, and so is what it leads to.
  const openTab = useOpenTab(session.parentSessionId ?? sessionId)
  const takeovers = useTakeovers(session, place, state.bench.tabs)
  // A side chat only reads, so there is no mode to choose.
  const shown = useMemo(
    () => (isSide ? { ...state, config: state.config.filter(({ category }) => category !== "mode") } : state),
    [isSide, state],
  )
  return (
    <AppIconContext value={drawAppIcon}>
      <ChatRoom
        key={sessionId}
        chat={sessionId}
        composer={
          <div>
            {above}
            {takeovers.isHere && !session.takeover?.terminal && takeovers.taken === session.takeover?.requestId && (
              <TakeoverNotice session={session} className="mx-auto mb-2 w-full max-w-3xl" />
            )}
            {usesComputer && <ComputerUseNotice place={place} className="mx-auto mb-2 w-full max-w-3xl" />}
            <Writing
              chat={sessionId}
              agent={agent.name}
              state={shown}
              running={session.status !== "idle"}
              onSend={(prompt) => {
                keepSent(queries, sessionId, prompt)
                return there.prompt(sessionId, prompt)
              }}
              onAside={isSide ? undefined : askAside}
              onStop={() => stop.mutate({ sessionId })}
              onTakeBack={() => void takeBack()}
              onConfigure={(configId, value) => configure.mutate({ sessionId, configId, value })}
              onForget={(appId) => note.mutate({ sessionId, appId, text: null })}
              // What is chosen there goes to the chat the tab belongs to.
              onFolder={isSide ? undefined : () => openTab({ kind: "files" })}
              context={{
                details: context.data,
                failed: context.isPaused || (context.isError && !context.isFetching),
                onOpen: () => void context.refetch(),
              }}
              onPicture={openPicture}
            />
          </div>
        }
      >
        {(readable && (loaded || status !== "outdated")) || status === "online" ? (
          <SecretContext value={onSecret}>
            <TakeoversContext value={takeovers}>
              <SessionTalk
                sessionId={sessionId}
                waiting={{
                  queue: state.queue,
                  onTakeBack: () => void takeBack(),
                  onSendNow: () => stop.mutate({ sessionId }),
                }}
                cwd={session.cwd}
                retrying={state.retrying}
                onRetry={status === "online" ? retry : undefined}
                shining={wordsThatShine(state.config)}
                tasks={state.tasks}
                endedTasks={state.endedTasks}
                onStopTask={onStopTask}
                onSeeTasks={onSeeTasks}
                agentIcon={<AgentIcon agent={agentId} />}
                shows={shows?.sessionId === sessionId ? shows : undefined}
                onAnswer={onAnswer}
                onPicture={openPicture}
                onFile={(path) => openTab({ kind: "file", path })}
                quoting={{
                  onAdd: (text) => unsent.addSelection(sessionId, { from: "chat", text }),
                  onAside: isSide ? undefined : (text) => void quoteAside(text),
                }}
                readWhole={readWhole}
                drawPicture={drawPicture}
                drawLinked={drawLinked}
                {...readingPlace(sessionId, () => there.readEnd(sessionId))}
                onNearEndChange={onNearEndChange}
              />
            </TakeoversContext>
          </SecretContext>
        ) : (
          <NotConnected place={place} />
        )}
      </ChatRoom>
    </AppIconContext>
  )
}

/** Alone, as it is drawn again with every key. */
function Writing({ chat, ...composer }: { chat: string } & Omit<ComponentProps<typeof AgentComposer>, "unsent">) {
  return <AgentComposer {...composer} unsent={useUnsent(chat)} />
}

/** Alone, as it is drawn again with every word that comes. */
function SessionTalk({
  sessionId,
  tasks,
  endedTasks,
  ...talk
}: { sessionId: string } & Omit<
  ComponentProps<typeof Talk>,
  "timeline" | "readable" | "history" | "onEarlier" | "onLater" | "onToEnd" | "earlierComes" | "inline"
>) {
  const { timeline, loaded, readable, history } = useSession(sessionId, usePage().active)
  const { node, view } = usePlace(sessionId)
  // Its computer is away: what this browser kept may be days old.
  const shown = useMemo(() => (readable && !loaded ? atRest(timeline) : timeline), [timeline, loaded, readable])
  const inTalk = useAppInTalk(sessionId, loaded ? timeline : undefined)
  const height = inTalk?.height
  return (
    <AppInTalkContext value={inTalk}>
      <Talk
        {...talk}
        readable={readable}
        timeline={shown}
        tasks={loaded ? tasks : undefined}
        endedTasks={loaded ? endedTasks : undefined}
        history={loaded ? history : Number.POSITIVE_INFINITY}
        onEarlier={(around, isClose) => void node.readEarlier(sessionId, around, isClose)}
        onLater={(around) => void node.readLater(sessionId, around)}
        onToEnd={() => node.toEnd(sessionId)}
        earlierComes={view.status === "online"}
        inline={inTalk && height !== undefined ? { id: inTalk.app.id, height } : undefined}
      />
    </AppInTalkContext>
  )
}

/** Where the person does by hand what the agent asks of them, and which of it they are at. */
function useTakeovers({ id: sessionId, takeover }: Session, place: Place, tabs: BenchTab[]): Takeovers {
  const navigator = useAppNavigator()
  const { isHere, name } = place
  const computerId = placeKey(place)
  // The page it is on. For a side chat that is the chat it is beside.
  const { sessionId: page = sessionId } = usePage().entry.params
  const bringTab = useBringTab(sessionId)
  const [taken, setTaken] = useState<string>()
  const tabId = takeover?.terminal?.tabId
  // They can also close it. Then the card has its other answer again.
  const isGone = tabId !== undefined && !tabs.some(({ id }) => id === tabId)
  return useMemo(
    () => ({
      computer: name,
      isHere,
      taken: isGone ? undefined : taken,
      onTake: ({ id, takeover: { terminal } }) => {
        if (terminal && isGone)
          return toast.error("This terminal was closed", { sticker: "terminal", detail: terminal.title })
        setTaken(id)
        if (terminal) bringTab()(terminal.tabId)
        else if (!isHere) navigator.to(sessionPages.computer, { sessionId: page, computerId }, { search: { take: id } })
      },
    }),
    [navigator, page, bringTab, name, isHere, computerId, isGone, taken],
  )
}

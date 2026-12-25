import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  AgentComposer,
  AppIconContext,
  ComputerNameContext,
  BackgroundShelf,
  EditingLine,
  ChatRoom,
  MentionIconContext,
  type OnSecret,
  putBack,
  SecretContext,
  type Takeovers,
  TakeoversContext,
  wordsThatShine,
  openModels,
} from "@veynode/chat"
import { atRest, withComing } from "@veynode/chat/log"
import { usePage, useStackState } from "@veynode/navigation/react"
import {
  type BenchTab,
  type Mention,
  type PromptContent,
  REFUSALS_SINCE,
  type Session,
  tabOfTakeover,
} from "@veynode/protocol"
import { toast } from "@veynode/ui"
import { useAtom } from "jotai"
import { type ComponentProps, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react"

import { Disconnected } from "../../../data/link"
import { nodes, useOfSession, usePlace, useSession } from "../../../data/node"
import { isGone, type Place, placeKey } from "../../../data/nodes"
import { keepSent } from "../../../data/pictures"
import { nodeMutation } from "../../../data/queries"
import { opensAt, readingPlace } from "../../../data/reading"
import { editOf, NEW_CHAT, unsent, useUnsent } from "../../../data/unsent"
import { sessionPages, useAppNavigator } from "../../../navigation"
import { AgentIcon } from "../../../shell/AgentIcon"
import { SessionAppIcon } from "../../../shell/AppIcon"
import { connected } from "../../../shell/connected"
import { ComputersNotAllowed } from "../../../shell/ComputerUseNotice"
import { ConnectionLine } from "../../../shell/ConnectionLine"
import { startLike } from "../../../shell/new-chat"
import { NotConnected } from "../../../shell/NotConnected"
import { newsOf } from "../../../shell/reach"
import { tell } from "../../../shell/tell"
import { contextQuery } from "../queries"
import { useOpenFile } from "../use-open-file"
import { useBringTab, useOpenTab } from "../use-tabs"
import { useQuota } from "../use-quota"
import { shownItemAtom, useTaskActions } from "../use-tasks"
import { useUsing } from "./use-using"
import { useAtWorkBeside } from "./use-at-work"
import { AppInTalkContext, useAppInTalk } from "./app-in-talk"
import { useOpenSteps } from "./StepsOverlay"
import { FindInstead, FindRoom } from "./FindRoom"
import { backToComposer } from "./finding"
import { Talk } from "./Talk"
import { MentionIcon } from "./MentionIcon"
import { SideChatNotice } from "./SideChatNotice"
import { useConfigure } from "./use-configure"
import { useEditing } from "./use-editing"
import { useMentions } from "./use-mentions"
import { useRowParts } from "./use-row-parts"
import { useShownBeside } from "./use-shown-beside"

const computerName = (of: string) => nodes.at(of)?.name

/** The talk of a session, and where the person writes. */
export function SessionRoom({ session, action }: { session: Session; action?: ReactNode }) {
  const { id: sessionId } = session
  const place = usePlace(sessionId)
  const { node: there } = place
  const { status, agents, removedAgents } = place.view
  const told = useOfSession(sessionId, (view) => view.state)
  const readable = useOfSession(sessionId, (view) => view.readable)
  const loaded = useOfSession(sessionId, (view) => view.loaded)
  const gone = isGone(place)
  const showsTalk = (readable && (loaded || status !== "outdated")) || status === "online"
  const works = session.status !== "idle" && !gone
  // That it worked is in the session itself, which the node sends.
  const stop = useMutation(nodeMutation("session/cancel", there))
  const sendNow = () => stop.mutate({ sessionId })
  const { config, onConfigure } = useConfigure(sessionId, told.config, (configId, value) =>
    there.request("session/configure", { sessionId, configId, value }),
  )
  const state = useMemo(() => ({ ...told, config }), [told, config])
  const note = useMutation(nodeMutation("app/note", there))
  const context = useQuery(contextQuery(session))
  const quota = useQuota(session, false)
  const onNearEndChange = useCallback((near: boolean) => there.seesEnd(sessionId, near), [there, sessionId])
  const parts = useRowParts(session)
  const navigator = useAppNavigator()
  // Not a mutation: react-query keeps what those are given.
  const composer = useRef<HTMLDivElement>(null)
  const { editing, sent, ...edit } = useEditing(session, composer)
  /** Where what is in the composer is kept. */
  const writingIn = editing === undefined ? sessionId : editOf(sessionId)
  const goToChat = useCallback((id: string) => navigator.to(sessionPages.session, { sessionId: id }), [navigator])
  const hasModels = state.config.some(({ category }) => category === "model")
  const changeModel = useCallback(() => {
    backToComposer(sessionId)
    openModels(composer.current)
  }, [sessionId])
  const onSecret = useCallback<OnSecret>(
    (requestId, secret) => there.request("session/secret", { sessionId, requestId, secret }).then(() => {}, tell),
    [there, sessionId],
  )
  const queries = useQueryClient()
  const { onStop: onStopTask, onSee: onSeeTasks, onGoal } = useTaskActions(sessionId)
  const [shows, show] = useAtom(shownItemAtom)
  const drawAppIcon = useCallback(
    (server: string, size: number) => <SessionAppIcon sessionId={sessionId} server={server} size={size} />,
    [sessionId],
  )
  // A side chat is itself a tab beside its chat, and so is what it leads to.
  const beside = session.parentSessionId ?? sessionId
  const drawMention = useCallback(
    (mention: Mention, size: number) => <MentionIcon mention={mention} beside={beside} size={size} />,
    [beside],
  )
  const takeBack = async (ids: string[]) => {
    const taken = await Promise.allSettled(ids.map((promptId) => there.unqueue(sessionId, promptId)))
    // The agent has read the others meanwhile.
    const prompts = taken.flatMap((one) => (one.status === "fulfilled" && one.value ? [one.value] : []))
    if (prompts.length === 0) return
    backToComposer(sessionId)
    unsent.change(sessionId, (now) => putBack(now, prompts))
  }
  const takeQueue = () => void takeBack(state.queue.map(({ id }) => id))
  const isSide = session.parentSessionId !== undefined
  const using = useUsing(sessionId)
  // It may not be installed any more.
  const { agent: agentId = "" } = session
  const agent = [...agents, ...removedAgents].find(({ id }) => id === agentId) ?? { id: agentId, name: agentId }
  const bringTab = useBringTab(beside)
  const askAside = async (prompt: PromptContent[]) => {
    const bring = bringTab()
    bring(await there.request("bench/open", { sessionId: beside, kind: "chat", ...(prompt.length > 0 && { prompt }) }))
  }
  /** A new chat with the same agent in the same folder, or a new side chat beside the same one. */
  const startAfresh = (words: string) => {
    if (isSide) return void askAside(words ? [{ type: "text", text: words }] : []).catch(tell)
    if (words) unsent.add(NEW_CHAT, words)
    startLike(navigator, sessionId)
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
  const runShell = async (command: string) => {
    try {
      await there.request("session/shell", { sessionId, command })
    } catch (error) {
      if (!(error instanceof Disconnected) || status !== "online") throw error
      // Nobody knows whether it arrived. Back in the composer by itself it would be run twice; gone, it is to be typed again.
      toast.offer("The connection was lost", "Put back", () => unsent.add(sessionId, `!${command}`), {
        sticker: "laptop",
        detail: `This may still run, and its output then comes to the chat: ${command}`,
      })
    }
  }
  const openTab = useOpenTab(beside)
  const openFile = useOpenFile(session, session.parentSessionId)
  const openSteps = useOpenSteps(sessionId)
  const takeovers = useTakeovers(session, place, state.bench.tabs)
  useTakeFromAddress(session, loaded && status === "online", takeovers.onTake)
  // A side chat only reads, so there is no mode to choose.
  const shown = useMemo(
    () => (isSide ? { ...state, config: state.config.filter(({ category }) => category !== "mode") } : state),
    [isSide, state],
  )
  return (
    <AppIconContext value={drawAppIcon}>
      <ComputerNameContext value={computerName}>
        <MentionIconContext value={drawMention}>
          <FindRoom key={sessionId} session={session}>
            <ChatRoom
              chat={sessionId}
              action={action}
              composer={
                <div ref={composer}>
                  <ComputersNotAllowed sessionId={sessionId} className="mx-auto mb-2 w-full max-w-3xl" />
                  {!isSide && <SideChatNotice sessionId={sessionId} className="mx-auto mb-2 w-full max-w-3xl" />}
                  <FindInstead session={session} />
                  <BackgroundShelf
                    tasks={loaded && !gone ? state.tasks : undefined}
                    endedTasks={loaded ? state.endedTasks : undefined}
                    works={works}
                    agentIcon={<AgentIcon agent={agentId} />}
                    onStop={onStopTask}
                    onSee={onSeeTasks}
                    onWorkflow={(id) => show({ sessionId, id })}
                    goal={loaded && !gone ? state.goal : undefined}
                    onGoal={onGoal}
                    wakes={loaded && !gone ? state.wakes : undefined}
                    using={using}
                    instead={
                      editing !== undefined && newsOf(place) === undefined
                        ? { isShown: true, line: <EditingLine onCancel={edit.onCancel} /> }
                        : { isShown: newsOf(place) !== undefined, line: <ConnectionLine place={place} /> }
                    }
                  />
                  <Writing
                    chat={sessionId}
                    unsentIn={writingIn}
                    agent={agent.name}
                    state={shown}
                    running={works}
                    onSend={(prompt) => {
                      keepSent(queries, sessionId, prompt)
                      return editing === undefined ? there.prompt(sessionId, prompt) : edit.onSend(editing, prompt)
                    }}
                    onAside={isSide || editing !== undefined ? undefined : askAside}
                    onAfresh={editing === undefined ? startAfresh : undefined}
                    onShell={editing === undefined ? runShell : undefined}
                    onRecall={() => there.request("session/prompts", { sessionId })}
                    place={place}
                    beside={beside}
                    isSide={isSide}
                    onStop={() => stop.mutate({ sessionId, stay: true })}
                    onSendNow={sendNow}
                    onLeave={editing === undefined ? undefined : edit.onCancel}
                    // A side chat is for a question of now: nothing tells that one was answered hours later.
                    onLater={
                      isSide || editing !== undefined
                        ? undefined
                        : state.later && (() => navigator.openOverlay("send-later", { param: sessionId }))
                    }
                    onTakeBack={takeQueue}
                    onConfigure={onConfigure}
                    onForget={(appId) => note.mutate({ sessionId, appId, text: null })}
                    // What is chosen there goes to the chat the tab belongs to.
                    onFolder={isSide ? undefined : () => openTab({ kind: "files" })}
                    context={{
                      details: context.data,
                      failed: context.isPaused || (context.isError && !context.isFetching),
                      // Nothing is said of them when they cannot be read: the context is what was asked for.
                      limits: quota.limits,
                      onOpen: () => {
                        void context.refetch()
                        void quota.read().catch(() => {})
                      },
                    }}
                    onPicture={parts.onPicture}
                  />
                </div>
              }
            >
              {showsTalk ? (
                <SecretContext value={onSecret}>
                  <TakeoversContext value={takeovers}>
                    <SessionTalk
                      {...parts}
                      sent={sent}
                      onChat={goToChat}
                      editing={editing}
                      onChangeModel={hasModels && status === "online" ? changeModel : undefined}
                      sessionId={sessionId}
                      waiting={{
                        queue: state.queue,
                        later: state.later,
                        goesOnAt: state.goesOnAt,
                        onTakeBack: takeQueue,
                        onSendNow: sendNow,
                        onTakeLater: (id) => void takeBack([id]),
                      }}
                      shining={wordsThatShine(state.config)}
                      tasks={state.tasks}
                      onStopTask={onStopTask}
                      shows={shows?.sessionId === sessionId ? shows : undefined}
                      onSteps={openSteps}
                      onFile={openFile}
                      quoting={{
                        onAdd: (text) => {
                          backToComposer(sessionId)
                          unsent.addSelection(writingIn, { from: "chat", text })
                        },
                        onAside: isSide ? undefined : (text) => void quoteAside(text),
                      }}
                      {...readingPlace(sessionId, () => there.readEnd(sessionId))}
                      onNearEndChange={onNearEndChange}
                    />
                  </TakeoversContext>
                </SecretContext>
              ) : (
                <NotConnected place={place} />
              )}
            </ChatRoom>
          </FindRoom>
        </MentionIconContext>
      </ComputerNameContext>
    </AppIconContext>
  )
}

type WritingProps = Omit<ComponentProps<typeof AgentComposer>, "unsent" | "mentions"> & {
  chat: string
  /** Where what is written is kept. */
  unsentIn: string
  place: Place
  /** The chat with the tabs: another one for a side chat. */
  beside: string
  isSide: boolean
}

/** Alone, as it is drawn again with every key. */
function Writing({ chat, unsentIn, place, beside, isSide, ...composer }: WritingProps) {
  const tabs = useOfSession(beside, (view) => view.state.bench.tabs)
  const mentions = useMentions(place, chat, { tabs, beside }, isSide)
  return <AgentComposer {...composer} unsent={useUnsent(unsentIn)} mentions={mentions} />
}

/** Alone, as it is drawn again with every word that comes. */
function SessionTalk({
  sessionId,
  tasks,
  ...talk
}: { sessionId: string } & Omit<
  ComponentProps<typeof Talk>,
  "timeline" | "readable" | "history" | "onEarlier" | "onLater" | "onToEnd" | "earlierComes" | "inline"
>) {
  const { timeline, coming, loaded, readable, history } = useSession(sessionId, usePage().active)
  const place = usePlace(sessionId)
  const { node, view } = place
  const gone = isGone(place)
  // Its computer is away: what is here may be days old.
  const isOld = readable && (!loaded || gone)
  const shown = useMemo(() => {
    const all = withComing(timeline, coming)
    return isOld ? atRest(all) : all
  }, [timeline, coming, isOld])
  const inTalk = useAppInTalk(sessionId, loaded ? timeline : undefined)
  useShownBeside(sessionId, loaded ? timeline : undefined, talk.onShown)
  useAtWorkBeside(sessionId)
  const height = inTalk?.height
  return (
    <AppInTalkContext value={inTalk}>
      <Talk
        {...talk}
        defaultPosition={opensAt(sessionId, timeline)}
        readable={readable}
        timeline={shown}
        tasks={loaded && !gone ? tasks : undefined}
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

/**
 * A notification leads to what is to be done by hand, not only to the chat: its address names the request (`take`). It
 * goes there once, and the way back is to the chat. One that is settled by then leaves the person in the chat.
 */
function useTakeFromAddress({ id: sessionId, takeover }: Session, isKnown: boolean, onTake: Takeovers["onTake"]) {
  const navigator = useAppNavigator()
  const { stack, search } = useStackState()
  const top = stack.at(-1)
  const isHere = top?.name === sessionPages.session && top.params.sessionId === sessionId
  const take = isHere ? new URLSearchParams(search).get("take") : null
  const request = isKnown && takeover?.requestId === take ? takeover : undefined
  useEffect(() => {
    if (!request) return
    navigator.to(sessionPages.session, { sessionId }, { replace: true })
    const { requestId: id, ...asked } = request
    onTake({ id, takeover: asked })
  }, [request, navigator, sessionId, onTake])
}

/** Where the person does by hand what the agent asks of them, and which of it they are at. */
function useTakeovers({ id: sessionId, takeover }: Session, place: Place, tabs: BenchTab[]): Takeovers {
  const navigator = useAppNavigator()
  const { isHere, name } = place
  const refuses = place.view.protocol >= REFUSALS_SINCE
  const computerId = placeKey(place)
  // The page it is on. For a side chat that is the chat it is beside.
  const { sessionId: page = sessionId } = usePage().entry.params
  const bringTab = useBringTab(sessionId)
  const { mutate: run } = useMutation(nodeMutation("session/run", place.node))
  const [taken, setTaken] = useState<string>()
  const tabId = takeover && tabOfTakeover(takeover)
  // They can also close it. Then the card has its other answer again.
  const isGone = tabId !== undefined && !tabs.some(({ id }) => id === tabId)
  return useMemo(
    () => ({
      computer: name,
      isHere,
      refuses,
      taken: isGone ? undefined : taken,
      running: isGone || !takeover?.runs ? undefined : takeover.requestId,
      onRun: ({ id: requestId, takeover: { terminal } }) =>
        run(
          { sessionId, requestId },
          {
            // Not before: the page that shows the terminal types it in. Where it was typed in already they press Return.
            onSettled: () => {
              if (!terminal || isGone) return
              setTaken(requestId)
              bringTab()(terminal.tabId)
            },
          },
        ),
      onTake: ({ id, takeover }) => {
        const { terminal, web } = takeover
        if (terminal && isGone)
          return toast.error("This terminal was closed", { sticker: "terminal", detail: terminal.title })
        if (web && isGone) return toast.error("This page was closed", { detail: web.site })
        setTaken(id)
        const tabId = tabOfTakeover(takeover)
        if (tabId !== undefined) bringTab()(tabId)
        else if (!isHere) navigator.to(sessionPages.computer, { sessionId: page, computerId }, { search: { take: id } })
      },
    }),
    [navigator, page, bringTab, name, isHere, refuses, computerId, isGone, taken, run, sessionId, takeover],
  )
}

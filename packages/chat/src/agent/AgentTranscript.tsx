import type { BackgroundTask, Command } from "@veynode/protocol"
import { use, useEffect, useMemo, useRef, useState } from "react"

import { AppsContext } from "../apps/AppCard"
import { type Around, type Arrival, MessageList, type Quoting, type ReadingPlace } from "../transcript/MessageList"
import { type Said, Spoken } from "../transcript/Spoken"
import type { GoTo, PlaceInRow } from "../transcript/use-go-to"
import { AgentRow } from "./AgentRow"
import { LastLine } from "./LastLine"
import { detailOf } from "./NoticeLine"
import { agentRowHeight, agentSamples } from "./row-heights"
import { RowContexts, type RowParts } from "./RowContexts"
import { isStill, isUnanswered, roomHeldFor, rowsOf } from "./rows"
import { type Timeline, type TimelineItem, waits } from "./timeline"
import type { TaskActions } from "./TaskRow"
import { TurnEnd } from "./TurnEnd"
import { CommandsContext } from "./commands"
import { ShiningContext } from "./ultracode"
import { useDensity } from "./use-density"
import { WaitingPrompts, type WaitingPromptsProps } from "./WaitingPrompts"
import { TasksContext } from "./workflow"

const NO_COMMANDS: Command[] = []

export type AgentTranscriptProps = ReadingPlace &
  RowParts & {
    timeline: Timeline
    /** What the person wrote while the agent works, and what they can do with it. */
    waiting?: WaitingPromptsProps | undefined
    quoting?: Quoting | undefined
    /**
     * Up to where the timeline is history, as entries that were read again after a while away: it does not arrive. What
     * is there when the transcript opens is history in any case.
     */
    history?: number | undefined
    /** Reads the part of the log before the timeline: see `MessageList`. */
    onEarlier?: ((around: Around, isClose: boolean) => void) | undefined
    /** Reads the part of the log after a timeline that was cut. */
    onLater?: ((around: Around) => void) | undefined
    /** Reads the end of the log then. */
    onToEnd?: (() => Promise<void>) | undefined
    /** It can come now: without a connection it waits for that, and nothing says that it is on its way. */
    earlierComes?: boolean | undefined
    /** The App that runs in the conversation itself, by its id, and how high it is. */
    inline?: { id: string; height: number } | undefined
    /** The commands of the agent: a prompt that names one shows it. */
    commands?: Command[] | undefined
    /** The words that do something in a prompt to this agent (see `wordsThatShine`). */
    shining?: RegExp | undefined
    /** What the agent does in the background. Undefined: nobody knows. */
    tasks?: BackgroundTask[] | undefined
    onStopTask?: TaskActions["onStop"]
    /** The entry of a message that is being changed: what came after it is about to go, and looks so. */
    editing?: number | undefined
    /** Brings an item into view, by its id, or a `place` in its row: another object each time it is asked for. */
    shows?: { id: string; place?: PlaceInRow | undefined } | undefined
    /**
     * A line of steps was pressed, by what a `StepsDialog` finds it with: it leads there, as on a phone. Without it a line
     * opens in place, and one that waits for the person always does. Keep it the same function.
     */
    onSteps?: ((line: string) => void) | undefined
  }

/**
 * An agent's session, from the first prompt to what it does now. Put it in a ChatRoom.
 */
export function AgentTranscript({
  timeline,
  waiting,
  quoting,
  history = 0,
  onEarlier,
  onLater,
  onToEnd,
  earlierComes,
  inline,
  cwd,
  retrying,
  commands = NO_COMMANDS,
  shining,
  tasks,
  onStopTask,
  editing,
  shows,
  sent,
  onChat,
  onRetry,
  onSignIn,
  onChangeModel,
  goOn,
  onAnswer,
  onPicture,
  onSteps,
  readWhole,
  drawPicture,
  drawLinked,
  drawPoster,
  drawVideo,
  onMedia,
  onShown,
  ...place
}: AgentTranscriptProps) {
  const { cut } = timeline
  const [{ first, was }, setFirst] = useState({ first: timeline.seq, was: history })
  // The end of its log is gone, as a message was changed: what is in its place now is news.
  if (was !== history) setFirst({ first: Number.isFinite(was) ? Math.min(first, history) : first, was: history })
  const opened = Math.max(first, history)
  const all = useMemo(() => rowsOf(timeline), [timeline])
  const density = useDensity()
  const rows = all.map((one) => {
    const { item } = one
    const row = editing !== undefined && item.seq > editing ? { ...one, goes: true } : one
    if (item.kind === "image" || (item.kind === "prompt" && item.images.length > 0)) return { ...row, density }
    return inline && item.kind === "tool" && item.app?.id === inline.id ? { ...row, appHeight: inline.height } : row
  })
  const end = rows.at(-1)
  // A line of steps says it itself.
  const still = isStill(timeline, end) && end?.still === undefined
  // It was asked to go on, and nothing came of that yet.
  const newest = timeline.items.at(-1)
  const again = newest?.kind === "notice" && newest.past === true

  const apps = use(AppsContext) !== null
  const prompt = all.findLast(({ item }) => item.kind === "prompt")?.item
  // One that waited has come already.
  const risen = prompt?.kind === "prompt" && prompt.seq > opened && !prompt.waited ? prompt.id : undefined
  const queue = waiting?.queue
  /** Those that waited when the log was read, also when it is read again: they are history as well. */
  const [{ before, by }, setBefore] = useState(() => ({ before: new Set(queue?.map(({ id }) => id)), by: history }))
  if (by !== history) setBefore({ before: new Set([...before, ...(queue ?? []).map(({ id }) => id)]), by: history })
  const arrivals = useMemo<Arrival[]>(
    () =>
      [...(risen === undefined ? [] : [risen]), ...(queue ?? []).flatMap(({ id }) => (before.has(id) ? [] : [id]))].map(
        (id) => ({ id, how: "sent" }),
      ),
    [risen, queue, before],
  )

  const known = useMemo(() => (tasks ? { all: tasks, onStop: onStopTask } : null), [tasks, onStopTask])

  const goTo = useRef<GoTo>(null)
  // Not what was asked for before it was here.
  const [showed] = useState(shows)
  useEffect(() => {
    return shows && shows !== showed ? goTo.current?.(shows.id, shows.place) : undefined
  }, [shows, showed])

  return (
    <RowContexts
      {...{
        items: timeline.items,
        retrying,
        onRetry,
        onSignIn,
        onChangeModel,
        goOn,
        readWhole,
        drawPicture,
        drawLinked,
        drawPoster,
        drawVideo,
        onMedia,
        onShown,
        sent,
        onChat,
      }}
    >
      <CommandsContext value={commands}>
        <ShiningContext value={shining}>
          <TasksContext value={known}>
            <MessageList
              rows={rows}
              samples={agentSamples}
              height={(row, width, by) => agentRowHeight(row, width, by, apps)}
              arrivals={arrivals}
              still={timeline.seq <= opened}
              holdsRoom={roomHeldFor(timeline)}
              onEarlier={timeline.earlier && onEarlier}
              onLater={cut && onLater}
              onToEnd={cut && onToEnd}
              earlierComes={earlierComes}
              asks={rows.find(({ item, nested }) => waits(item) || nested.some(waits))?.id ?? cut?.find(waits)?.id}
              quoting={quoting}
              goTo={goTo}
              {...place}
              after={
                end && (
                  <>
                    <LastLine
                      end={end}
                      at={still ? timeline.at : undefined}
                      again={again}
                      arrives={end.item.kind === "prompt" && end.item.seq > opened && !again}
                      // Why it takes long is said then.
                      unanswered={!retrying && isUnanswered(timeline) ? { onChangeModel, onRetry } : undefined}
                    />
                    {waiting && <WaitingPrompts {...waiting} />}
                  </>
                )
              }
            >
              {({ item, steps, still, fails, pictures, nested, time, live, running, ends, endedAt, latest }) => (
                <>
                  <AgentRow
                    item={item}
                    steps={steps}
                    still={still}
                    fails={fails}
                    pictures={pictures}
                    nested={nested}
                    time={time}
                    live={live}
                    running={running}
                    cwd={cwd}
                    onAnswer={onAnswer}
                    onPicture={onPicture}
                    onSteps={onSteps}
                  />
                  {ends && <TurnEnd words={ends} at={endedAt} latest={latest} />}
                </>
              )}
            </MessageList>
            <Heard timeline={timeline} opened={opened} />
          </TasksContext>
        </ShiningContext>
      </CommandsContext>
    </RowContexts>
  )
}

/** What is said to screen readers: what the agent waits for, that it works, and its words when they are complete. */
function Heard({ timeline: { items, running, seq, cut }, opened }: { timeline: Timeline; opened: number }) {
  const asks = items.find(waits) ?? cut?.find(waits)
  // Not what a subagent says to itself.
  const own = items.filter((item) => item.parent === undefined)
  const last = own.at(-1)
  // An answer that was being written when the page opened is news when it is done.
  const [begun] = useState(() => (running && last?.kind === "text" ? last.id : undefined))
  const news = own
    .slice(own.findLastIndex((item) => item.kind === "prompt") + 1)
    .filter((item) => (item.seq > opened || item.id === begun) && !(item.kind === "notice" && item.past))
    .flatMap((item): Said[] => {
      if (item.kind === "notice")
        return [{ id: item.id, text: `${item.title} ${detailOf(item) ?? ""}`, alert: item.tone !== "info" }]
      return item.kind === "text" && !(running && item === last) ? [{ id: item.id, text: item.text }] : []
    })
  const asked = asks ? askedIn(asks) : ""
  const status = asks ? `Needs your answer: ${asked}` : running ? "Working" : seq > opened ? "Done" : ""
  return <Spoken status={status} news={news} />
}

function askedIn(item: TimelineItem): string {
  if (item.kind === "question") return item.message
  if (item.kind === "takeover") return item.takeover.task
  if (item.kind === "secret") return item.secret.what
  return item.kind === "tool" ? item.title : ""
}

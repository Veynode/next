import type { BackgroundTask, EndedTask } from "@veynode/protocol"
import { type ReactNode, use, useEffect, useMemo, useRef, useState } from "react"

import { AppsContext } from "../apps/AppCard"
import { type Around, type Arrival, MessageList, type Quoting, type ReadingPlace } from "../transcript/MessageList"
import { type Said, Spoken } from "../transcript/Spoken"
import { AgentRow } from "./AgentRow"
import { tasksOf } from "./background"
import { LastLine } from "./LastLine"
import { detailOf, type OnRetry } from "./NoticeLine"
import { agentRowHeight, agentSamples } from "./row-heights"
import { RowContexts, type RowParts } from "./RowContexts"
import { isStill, isUnanswered, rowsOf } from "./rows"
import { type Timeline, type TimelineItem, waits } from "./timeline"
import type { TaskActions } from "./TaskRow"
import { TurnEnd } from "./TurnEnd"
import { ShiningContext } from "./ultracode"
import { BesideContext, useBackground } from "./use-background"
import { useDensity } from "./use-density"
import { WaitingPrompts, type WaitingPromptsProps } from "./WaitingPrompts"
import { TasksContext } from "./workflow"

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
    /** Stops what nothing came of so far, and asks for the same anew. Without it nobody can. */
    onAnew?: OnRetry | undefined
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
    /** The words that do something in a prompt to this agent (see `wordsThatShine`). */
    shining?: RegExp | undefined
    /** What the agent does in the background. Undefined: nobody knows. */
    tasks?: BackgroundTask[] | undefined
    /** What it did there since the person's last prompt. */
    endedTasks?: EndedTask[] | undefined
    onStopTask?: TaskActions["onStop"]
    /** The person sees that one of them failed. Keep it the same function. */
    onSeeTasks?: TaskActions["onSee"]
    /** The mark of the agent. */
    agentIcon?: ReactNode
    /** Brings an item into view, by its id: another object each time it is asked for. */
    shows?: { id: string } | undefined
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
  shining,
  tasks,
  endedTasks,
  onStopTask,
  onSeeTasks,
  agentIcon,
  shows,
  onRetry,
  onSignIn,
  onChangeModel,
  onAnew,
  goOn,
  onAnswer,
  onPicture,
  onSteps,
  readWhole,
  drawPicture,
  drawLinked,
  onMedia,
  ...place
}: AgentTranscriptProps) {
  const { cut } = timeline
  const [first] = useState(timeline.seq)
  const opened = Math.max(first, history)
  const all = useMemo(() => rowsOf(timeline), [timeline])
  const density = useDensity()
  const rows = all.map((row) => {
    const { item } = row
    if (item.kind === "image" || (item.kind === "prompt" && item.images.length > 0)) return { ...row, density }
    return inline && item.kind === "tool" && item.app?.id === inline.id ? { ...row, appHeight: inline.height } : row
  })
  const end = rows.at(-1)
  // A line of steps says it itself.
  const still = isStill(timeline, end) && end?.still === undefined
  // It was asked to go on, and nothing came of that yet.
  const newest = timeline.items.at(-1)
  const again = newest?.kind === "notice" && newest.past === true
  /** The failure after which it was, until the next prompt: its card went for what comes now. */
  const failed = timeline.items.findLast((item) => item.kind === "prompt" || (item.kind === "notice" && item.past))

  const apps = use(AppsContext) !== null
  const prompt = all.findLast(({ item }) => item.kind === "prompt")?.item
  // One that waited has come already.
  const sent = prompt?.kind === "prompt" && prompt.seq > opened && !prompt.waited ? prompt.id : undefined
  const queue = waiting?.queue
  /** Those that waited when the log was read, also when it is read again: they are history as well. */
  const [{ before, by }, setBefore] = useState(() => ({ before: new Set(queue?.map(({ id }) => id)), by: history }))
  if (by !== history) setBefore({ before: new Set([...before, ...(queue ?? []).map(({ id }) => id)]), by: history })
  const arrivals = useMemo<Arrival[]>(
    () =>
      [...(sent === undefined ? [] : [sent]), ...(queue ?? []).flatMap(({ id }) => (before.has(id) ? [] : [id]))].map(
        (id) => ({ id, how: "sent" }),
      ),
    [sent, queue, before],
  )

  const known = useMemo(() => (tasks ? { all: tasks, onStop: onStopTask } : null), [tasks, onStopTask])

  const goTo = useRef<(id: string) => void>(null)
  // Not what was asked for before it was here.
  const [showed] = useState(shows)
  useEffect(() => {
    if (shows && shows !== showed) goTo.current?.(shows.id)
  }, [shows, showed])
  const background = useBackground({
    tasks: useMemo(() => (tasks ? tasksOf(tasks, endedTasks) : []), [tasks, endedTasks]),
    works: timeline.running,
    agentIcon,
    onStop: onStopTask,
    onSee: onSeeTasks,
    onWorkflow: (id) => (rows.some((row) => row.id === id) ? () => goTo.current?.(id) : undefined),
  })
  /** The last row says it itself when it has the place of the line under the talk (see `LastLine`). */
  const beside =
    end && (end.ends || (end.item.kind === "thought" && !still)) ? { id: end.id, words: background.words } : null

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
        onMedia,
      }}
    >
      <ShiningContext value={shining}>
        <TasksContext value={known}>
          <BesideContext value={beside}>
            <MessageList
              rows={rows}
              samples={agentSamples}
              height={(row, width, by) => agentRowHeight(row, width, by, apps)}
              arrivals={arrivals}
              still={timeline.seq <= opened}
              holdsRoom={failed?.kind === "notice" ? failed.id : undefined}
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
                      unanswered={!retrying && isUnanswered(timeline) ? { onChangeModel, onAnew } : undefined}
                      beside={background.words}
                    />
                    {waiting && <WaitingPrompts {...waiting} />}
                  </>
                )
              }
            >
              {({ id, item, steps, still, fails, pictures, nested, time, live, running, ends, endedAt, latest }) => (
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
                  {ends && <TurnEnd row={id} words={ends} at={endedAt} latest={latest} />}
                </>
              )}
            </MessageList>
            <Heard timeline={timeline} opened={opened} />
            {background.list}
          </BesideContext>
        </TasksContext>
      </ShiningContext>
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

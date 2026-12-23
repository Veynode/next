import { use, useEffect, useMemo, useState } from "react"

import { AppsContext } from "../apps/AppCard"
import { type Around, type Arrival, MessageList, type Quoting, type ReadingPlace } from "../transcript/MessageList"
import { type Said, Spoken } from "../transcript/Spoken"
import { AgentRow } from "./AgentRow"
import { type DrawPicture, DrawPictureContext } from "./pictures"
import { agentRowHeight, agentSamples } from "./row-heights"
import { rowsOf } from "./rows"
import { runs } from "./steps"
import { type Timeline, type TimelineItem, waits } from "./timeline"
import type { OnAnswer } from "./types"
import { WaitingPrompts, type WaitingPromptsProps } from "./WaitingPrompts"
import { type ReadWhole, WholeContext } from "./whole"

export type AgentTranscriptProps = ReadingPlace & {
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
  /** The session's folder: paths in it are shown from there. */
  cwd: string
  /** Keep it the same function: every item gets it. */
  onAnswer: OnAnswer
  /** A picture was pressed, by its id in `picturesOf`. Keep it the same function, too. */
  onPicture?: ((id: string) => void) | undefined
  /**
   * Reads the long texts of a call that has ended, when the person opens it (see `ToolItem.more` and `wholeOf`). Keep it
   * the same function.
   */
  readWhole?: ReadWhole | undefined
  /** Draws a picture that the node only named (see `pictures.ts` of the protocol). Keep it the same function. */
  drawPicture?: DrawPicture | undefined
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
  onAnswer,
  onPicture,
  readWhole,
  drawPicture,
  ...place
}: AgentTranscriptProps) {
  const { items, running, cut } = timeline
  const [first] = useState(timeline.seq)
  const opened = Math.max(first, history)
  const all = useMemo(() => rowsOf(timeline), [timeline])
  const rows = inline
    ? all.map((row) =>
        row.item.kind === "tool" && row.item.app?.id === inline.id ? { ...row, appHeight: inline.height } : row,
      )
    : all
  const end = rows.at(-1)
  const last = end?.steps?.at(-1)?.item ?? end?.item
  const working = running && !(end?.steps?.some(runs) ?? busy(last)) && ![...items, ...(cut ?? [])].some(holdsUp)

  const apps = use(AppsContext) !== null
  const prompt = rows.findLast(({ item }) => item.kind === "prompt")?.item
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

  return (
    <WholeContext value={readWhole ?? null}>
      <DrawPictureContext value={drawPicture ?? null}>
        <MessageList
          rows={rows}
          samples={agentSamples}
          height={(row, width, by) => agentRowHeight(row, width, by, apps)}
          arrivals={arrivals}
          still={timeline.seq <= opened}
          onEarlier={timeline.earlier && onEarlier}
          onLater={cut && onLater}
          onToEnd={cut && onToEnd}
          earlierComes={earlierComes}
          asks={rows.find(({ item, nested }) => waits(item) || nested.some(waits))?.id ?? cut?.find(waits)?.id}
          quoting={quoting}
          {...place}
          // It has its line also when it says nothing, so the talk stays where it is as it comes and goes.
          // Words that come show it by themselves: under them it waits until they have stopped for a while.
          after={
            last && (
              <>
                <div className="mt-3 h-5">
                  {working && <Working after={last.kind === "text" ? timeline.seq : undefined} />}
                </div>
                {waiting && waiting.queue.length > 0 && <WaitingPrompts {...waiting} />}
              </>
            )
          }
        >
          {({ item, steps, nested, time, live, running }) => (
            <AgentRow
              item={item}
              steps={steps}
              nested={nested}
              time={time}
              live={live}
              running={running}
              cwd={cwd}
              onAnswer={onAnswer}
              onPicture={onPicture}
            />
          )}
        </MessageList>
        <Heard timeline={timeline} opened={opened} />
      </DrawPictureContext>
    </WholeContext>
  )
}

/** So long words have to have stopped before it says so. */
const QUIET_MS = 800

/** `after`: words came with this entry of the log. */
function Working({ after }: { after: number | undefined }) {
  const [quiet, setQuiet] = useState<number>()
  useEffect(() => {
    if (after === undefined) return
    const timer = setTimeout(() => setQuiet(after), QUIET_MS)
    return () => clearTimeout(timer)
  }, [after])
  if (after !== undefined && quiet !== after) return null
  return (
    <div data-working={after === undefined ? undefined : "text"}>
      <p data-slot="shimmer" className="text-sm">
        Working…
      </p>
    </div>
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
    .filter((item) => item.seq > opened || item.id === begun)
    .flatMap((item): Said[] => {
      if (item.kind === "notice")
        return [{ id: item.id, text: `${item.title} ${item.detail ?? ""}`, alert: item.tone === "error" }]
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

/** The agent does nothing until it is answered. What the person does by hand, or is asked to give, is beside its work. */
const holdsUp = (item: TimelineItem) => item.kind !== "takeover" && item.kind !== "secret" && waits(item)

/** Whether an item shows by itself that work goes on. */
const busy = (item: TimelineItem | undefined) =>
  item?.kind === "tool" ? item.status === "running" : item?.kind === "thought" && item.endedAt === undefined

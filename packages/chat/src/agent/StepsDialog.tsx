import {
  Button,
  DialogHeader,
  DialogScroll,
  DialogTitle,
  TraceDescription,
  TraceLine,
  TraceSpark,
  useRise,
} from "@veynode/ui"
import { ReasoningText } from "@veynode/ui/markdown"
import type { BackgroundTask, ToolKind } from "@veynode/protocol"
import { type ReactNode, type RefObject, use, useLayoutEffect, useMemo, useRef, useState } from "react"

import { Counts } from "../parts/Counts"
import { Elapsed } from "../parts/Elapsed"
import { InDialogContext } from "../parts/in-dialog"
import { type Kept, KeptContext } from "../parts/kept"
import { thoughtFor } from "../parts/ThinkingLine"
import { AgentRow, type AgentRowProps, Nested, secondsOf } from "./AgentRow"
import { LoneChange } from "./FileChange"
import { RowContexts, type RowParts } from "./RowContexts"
import { type OpenedLine, openedIn, rowsOf } from "./rows"
import { fileName, Line, useRunWords } from "./StepRun"
import {
  editIn,
  editsOf,
  type FileEdit,
  filesOf,
  linesOf,
  runs,
  shorten,
  type Step,
  type StepLine,
  wordsOf,
} from "./steps"
import { ThinkingContext } from "./thinking"
import { atRest, isWorkflow, type Timeline, type ToolItem, waits, type WorkflowItem } from "./timeline"
import { commandOf, editAt, isAsking, outcomeOf, ToolDetails } from "./ToolStep"
import { useWhole } from "./whole"
import { TasksContext, useStanding } from "./workflow"
import { WorkflowAgents } from "./WorkflowAgents"

export type StepsDialogProps = RowParts & {
  timeline: Timeline
  /** What the line gave to `onSteps`. */
  line: string
  /** What runs in the background: how a workflow goes. Without them that is not known. */
  tasks?: BackgroundTask[] | undefined
  /** In place of steps that are not in the timeline. */
  missing: ReactNode
  /** Back to the talk, where something waits for the person. */
  onAsked: () => void
}

/**
 * What a line of steps leads to where it does not open in place: all that is in a dialog, which goes on as the work does.
 * What is there alone is seen at once, and of several each is a line that opens.
 */
export function StepsDialog({ timeline, line, tasks, missing, onAsked, ...parts }: StepsDialogProps) {
  const now = useMemo(() => openedIn(rowsOf(timeline), line), [timeline, line])
  // A page lets go of the beginning of a long talk. Then it stays as it was, and nobody hears any more how it goes on.
  const last = useRef(timeline)
  if (now) last.current = timeline
  const known = last.current
  const before = useMemo(() => (now ? undefined : openedIn(rowsOf(atRest(known)), line)), [now, known, line])
  const background = useMemo(() => (tasks ? { all: tasks, onStop: undefined } : null), [tasks])
  const opened = now ?? before
  if (!opened) return missing
  const { cwd, onAnswer, onPicture, ...drawn } = parts
  const asked = timeline.items.some(waits) ? onAsked : undefined
  const workflow = opened.steps.map(({ item }) => item).find(isWorkflow)
  return (
    <RowContexts items={timeline.items} {...drawn}>
      <InDialogContext value={true}>
        {workflow ? (
          <TasksContext value={background}>
            <OpenedWorkflow item={workflow} onAsked={asked} />
          </TasksContext>
        ) : (
          <Opened opened={opened} {...{ cwd, onAnswer, onPicture }} onAsked={asked} />
        )}
      </InDialogContext>
    </RowContexts>
  )
}

type RowProps = Pick<AgentRowProps, "cwd" | "onAnswer" | "onPicture">

function Opened({ opened, onAsked, ...row }: RowProps & { opened: OpenedLine; onAsked: (() => void) | undefined }) {
  const { steps, live, running, file } = opened
  const { cwd } = row
  const state = useWent(opened, cwd)
  const isBusy = state.since !== undefined
  const area = useRef<HTMLDivElement>(null)
  useEnd(area, isBusy)

  const all = linesOf(steps)
  const edited = file === undefined ? undefined : editsOf(steps[0]!)[file]
  const lines = edited ? all.filter(({ path }) => path === edited.path) : all
  const alone = lines.length === 1 ? lines[0] : undefined
  // What was there alone stays open as others come beside it.
  const [kept] = useState<Kept>(() => ({
    values: new Map(alone && [[alone.step ? `${alone.step.item.id} open` : fileName(alone.path), true]]),
    onChange: () => {},
  }))
  return (
    <KeptContext value={kept}>
      <Head words={useTitle(lines, running)} onAsked={onAsked} {...state} />
      <DialogScroll ref={area}>
        <div data-slot="steps" data-alone={alone ? "" : undefined}>
          {alone ? (
            <Alone
              line={alone}
              editOf={file === undefined ? undefined : editAt(file)}
              live={live}
              running={running}
              {...row}
            />
          ) : (
            lines.map((line) => (
              <Line
                key={line.step?.item.id ?? line.path}
                line={line}
                cwd={cwd}
                draw={(step) => <AgentRow {...step} live={false} running={running} {...row} />}
              />
            ))
          )}
        </div>
      </DialogScroll>
    </KeptContext>
  )
}

/**
 * The agents of a workflow. More of them come with each phase: the dialog is as high from the beginning if it runs as it
 * opens, and stays so.
 */
function OpenedWorkflow({ item, onAsked }: { item: WorkflowItem; onAsked: (() => void) | undefined }) {
  const { status, phases, failed, since } = useStanding(item)
  const [tall] = useState(status === "running")
  return (
    <>
      <Head
        words="Workflow"
        onAsked={onAsked}
        since={since}
        outcome={failed > 0 ? `${failed} failed` : status === "failed" ? "Failed" : undefined}
        failed
      />
      <DialogScroll>
        <div data-slot="steps" data-alone="" data-tall={tall ? "" : undefined}>
          <Subject>{item.workflow.title}</Subject>
          <WorkflowAgents id={item.id} phases={phases} runs={status === "running"} />
        </div>
      </DialogScroll>
    </>
  )
}

/** `words`: one or two. What several steps did is in their list, and what one did is under this. */
function Head({ words, onAsked, ...state }: StateProps & { words: string; onAsked: (() => void) | undefined }) {
  const rise = useRise(words)
  return (
    <DialogHeader className="pr-10">
      <DialogTitle className="leading-normal">
        <span ref={rise} className="line-clamp-1">
          {words}
        </span>
      </DialogTitle>
      <div data-slot="steps-state">
        {onAsked ? (
          <Button
            size="sm"
            className="after:absolute after:-inset-2.5"
            aria-label="Needs your answer"
            onClick={onAsked}
          >
            Answer
          </Button>
        ) : (
          <State {...state} />
        )}
      </div>
    </DialogHeader>
  )
}

function useTitle(lines: StepLine[], running: boolean): string {
  const thinking = use(ThinkingContext)
  const [line] = lines as [StepLine]
  if (lines.length > 1) return `${lines.length} steps`
  if (line.step) return kindOf(line.step, running ? thinking : undefined)
  return isNew(line) ? "Write" : "Edit"
}

const KINDS: Record<ToolKind, string> = {
  read: "Read",
  edit: "Edit",
  delete: "Delete",
  move: "Move",
  search: "Search",
  execute: "Shell",
  think: "Think",
  fetch: "Fetch",
  switch_mode: "Plan",
  other: "Tool",
}

/** `thinking`: the word for it while the turn runs. */
function kindOf({ item, nested }: Step, thinking: string | undefined): string {
  if (item.kind === "thought")
    return thinking !== undefined && item.endedAt === undefined ? thinking : thoughtFor(secondsOf(item))
  return nested.length > 0 ? "Subagent" : KINDS[item.toolKind]
}

/** Nothing was in the file, or there was none. */
function isNew({ path, calls }: Extract<StepLine, { path: string }>): boolean {
  const { leftOut, oldText } = editIn(path)(calls) ?? {}
  return leftOut ? leftOut.before === 0 : !oldText
}

type StateProps = {
  /** It goes on, since then. */
  since?: number | undefined
  edits?: FileEdit[]
  /** How it ended, when it is not simply done. */
  outcome?: string | undefined
  failed?: boolean
}

/** Since when it goes on, or how it went. The files in a list say themselves how much they changed. */
function useWent({ steps, live, running, still, isFolded, file }: OpenedLine, cwd: string): StateProps {
  const { since, failed } = useRunWords({ steps, live, still, cwd })
  const [step] = steps as [Step]
  const { item } = step
  // What came last is being read while nothing runs: it goes on nevertheless.
  if (isFolded) {
    if (live) return { since: since ?? still ?? item.startedAt }
    return { edits: linesOf(steps).length > 1 ? NO_EDITS : filesOf(steps), outcome: failed, failed: true }
  }
  if (item.kind === "thought") return running && runs(step) ? { since: item.startedAt } : {}
  if (item.status === "running" && !isAsking(item)) return { since: item.startedAt }
  const edits = editsOf(step)
  return {
    edits: file === undefined ? edits : edits.slice(file, file + 1),
    outcome: outcomeOf(item),
    failed: item.status === "failed",
  }
}

const NO_EDITS: FileEdit[] = []

function State({ since, edits = NO_EDITS, outcome, failed = false }: StateProps) {
  if (since !== undefined)
    return (
      <TraceLine status="running">
        <TraceSpark />
        <span className="sr-only">Working</span>
        <Elapsed since={since} />
      </TraceLine>
    )
  if (outcome !== undefined)
    return <TraceDescription className={failed ? "text-destructive" : undefined}>{outcome}</TraceDescription>
  return <Counts edits={edits} />
}

type AloneProps = RowProps &
  Pick<AgentRowProps, "live" | "running"> & {
    line: StepLine
    /** Which part of its call the line is about, when that is not all it did to the file. */
    editOf: ((calls: ToolItem[]) => FileEdit | undefined) | undefined
  }

function Alone({ line, editOf, ...row }: AloneProps) {
  const { cwd } = row
  if (!line.step) {
    const path = shorten(line.path, cwd)
    return (
      <>
        <Subject>{path}</Subject>
        <LoneChange name={fileName(line.path)} path={path} calls={line.calls} editOf={editOf ?? editIn(line.path)} />
      </>
    )
  }
  const { item, nested } = line.step
  if (item.kind === "thought")
    return (
      <div className="text-sm leading-relaxed">
        <ReasoningText>{item.text}</ReasoningText>
      </div>
    )
  const file = item.toolKind === "read" ? item.locations[0]?.path : undefined
  return (
    <>
      {/* A command without words for it is under its own name. */}
      {(commandOf(item) === undefined || item.purpose !== undefined) && (
        <Subject>{file === undefined ? wordsOf(item, cwd) : shorten(file, cwd)}</Subject>
      )}
      <LoneTool item={item} onPicture={row.onPicture}>
        {nested.length > 0 && <Nested nested={nested} {...row} />}
      </LoneTool>
    </>
  )
}

/** What it is about, whole: in the talk its line is cut. */
const Subject = ({ children }: { children: string }) => <p data-slot="steps-subject">{children}</p>

/** The beginning of a long text is there until all of it is. */
function LoneTool({
  item,
  onPicture,
  children,
}: Pick<RowProps, "onPicture"> & { item: ToolItem; children: ReactNode }) {
  const { calls, error } = useWhole(item.id, [item], true)
  return (
    <ToolDetails item={calls[0] ?? item} onPicture={onPicture} error={error}>
      {children}
    </ToolDetails>
  )
}

/**
 * Who is at the end of what grows stays there, as in the talk. What they open does not carry its line away, and who
 * reads what is done stays where they are as the next step begins.
 */
function useEnd(area: RefObject<HTMLElement | null>, grows: boolean) {
  const isAtEnd = useRef(true)
  const follows = useRef(grows)
  useLayoutEffect(() => {
    const view = area.current
    const inside = view?.firstElementChild
    if (!view || !inside) return
    const onScroll = () => {
      isAtEnd.current = view.scrollHeight - view.scrollTop - view.clientHeight < 2
    }
    const onClick = () => {
      isAtEnd.current = false
    }
    const watch = new ResizeObserver(() => {
      if (!isAtEnd.current) return
      if (follows.current) view.scrollTop = view.scrollHeight
      else onScroll()
    })
    watch.observe(inside)
    view.addEventListener("scroll", onScroll, { passive: true })
    view.addEventListener("click", onClick)
    return () => {
      watch.disconnect()
      view.removeEventListener("scroll", onScroll)
      view.removeEventListener("click", onClick)
    }
  }, [area])
  useLayoutEffect(() => {
    const view = area.current
    // Its last lines come as it ends.
    if (view && isAtEnd.current && follows.current !== grows) view.scrollTop = view.scrollHeight
    follows.current = grows
  }, [area, grows])
}

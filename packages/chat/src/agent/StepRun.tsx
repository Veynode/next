import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceLine,
  TraceSpark,
  TraceTitle,
  useRise,
} from "@veynode/ui"
import { Fragment, type ReactNode, use, useMemo } from "react"

import { Counts } from "../parts/Counts"
import { Elapsed } from "../parts/Elapsed"
import { useKept } from "../parts/kept"
import { FileChange } from "./FileChange"
import { editsOf, filesOf, nowOf, runs, shorten, type Step, summaryOf } from "./steps"
import { ThinkingContext } from "./thinking"
import type { ToolItem } from "./timeline"
import { useBeside } from "./use-background"
import { useQuiet } from "./use-quiet"

/**
 * All an agent did between two of its messages, as one line: what it is at while it works, then what it did. Between two
 * steps it says there that it thinks, once the last one could be read. It opens to the steps, where a file that was
 * changed more than once is there once.
 */
export function StepRun({
  id,
  steps,
  live,
  still,
  cwd,
  children,
}: {
  id: string
  steps: Step[]
  /** More may come. */
  live: boolean
  /** None of them runs, and the turn goes on: when the last thing came. */
  still: number | undefined
  cwd: string
  /** Draws a step that is no change to a file. */
  children: (step: Step) => ReactNode
}) {
  const [open, setOpen] = useKept(`${id} steps`, false)
  const files = useMemo(() => (live && !open ? [] : filesOf(steps)), [live, open, steps])
  const { did, failed } = useMemo(() => summaryOf(steps, cwd), [steps, cwd])
  const running = steps.some(runs)
  const quiet = useQuiet(steps, still)
  const thinking = use(ThinkingContext)
  const beside = useBeside(steps[0]!.item.id, live)
  const now = quiet === undefined ? nowOf(steps, cwd) : { words: undefined, since: quiet }
  const words = live ? (now.words ?? thinking) : did
  // The same words move as well when the star before them goes.
  const title = useRise(`${live} ${words}`)
  return (
    <div data-slot="step-run" className="flex w-full max-w-2xl min-w-0 flex-col wrap-break-word">
      <Trace>
        <TraceCollapsible open={open} onOpenChange={setOpen}>
          <div className="flex min-w-0 items-center gap-1.5">
            <TraceCollapsibleTrigger tabIndex={-1} className="">
              <TraceLine {...((running || still !== undefined) && { status: "running" as const })}>
                {live && <TraceSpark />}
                <TraceTitle ref={title}>{words}</TraceTitle>
                {/* Open, the step that runs says it itself. */}
                {live && now.since !== undefined && !(open && running) && <Elapsed since={now.since} />}
                {!live && <Counts edits={files} />}
                {!live && failed && <TraceDescription className="text-destructive">{failed}</TraceDescription>}
                {/* Without motion there is no light over the words. */}
                {running && <TraceDescription className="hidden motion-reduce:inline">Running</TraceDescription>}
              </TraceLine>
            </TraceCollapsibleTrigger>
            {beside}
          </div>
          <TraceCollapsibleContent className="ml-0 flex flex-col gap-3">
            {open && <Steps steps={steps} cwd={cwd} draw={children} />}
          </TraceCollapsibleContent>
        </TraceCollapsible>
      </Trace>
    </div>
  )
}

function Steps({ steps, cwd, draw }: { steps: Step[]; cwd: string; draw: (step: Step) => ReactNode }) {
  const calls = new Map<string, ToolItem[]>()
  for (const step of steps)
    for (const path of new Set(editsOf(step).map((edit) => edit.path)))
      if (step.item.kind === "tool") calls.set(path, [...(calls.get(path) ?? []), step.item])
  const drawn = new Set<string>()
  return steps.map((step) => {
    const paths = step.nested.length > 0 ? [] : editsOf(step).map(({ path }) => path)
    if (paths.length === 0) return <Fragment key={step.item.id}>{draw(step)}</Fragment>
    return paths.map((path) => {
      if (drawn.has(path)) return null
      drawn.add(path)
      return (
        <FileChange
          key={path}
          name={`file ${path}`}
          path={shorten(path, cwd)}
          calls={calls.get(path) ?? []}
          editOf={(items) => filesOf(items.map((item) => ({ item, nested: [] }))).find((file) => file.path === path)}
          open={false}
        />
      )
    })
  })
}

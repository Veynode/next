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
import { type ReactNode, use, useMemo } from "react"

import { Counts } from "../parts/Counts"
import { Elapsed } from "../parts/Elapsed"
import { useKept } from "../parts/kept"
import { FileChange } from "./FileChange"
import type { Row } from "./rows"
import { editIn, filesOf, linesOf, nowOf, runs, shorten, type Step, type StepLine, summaryOf } from "./steps"
import { ThinkingContext } from "./thinking"
import { BesideContext, useBeside } from "./use-background"
import { useQuiet } from "./use-quiet"

/**
 * All an agent did between two of its messages, as one line: what it is at while it works, then what it did. Between two
 * steps it says there that it thinks, once the last one could be read. It opens to a card with a cell for each step, where
 * a file that was changed more than once is there once.
 */
export function StepRun({
  id,
  steps,
  live,
  still,
  cwd,
  onSteps,
  children,
}: {
  id: string
  steps: Step[]
  /** More may come. */
  live: boolean
  /** None of them runs, and the turn goes on: when the last thing came. */
  still: number | undefined
  cwd: string
  /** It opens in a dialog and not here: see `AgentTranscript`. */
  onSteps?: ((line: string) => void) | undefined
  /** Draws a step that is no change to a file. */
  children: (step: Step) => ReactNode
}) {
  const [chosen, setOpen] = useKept(`${id} steps`, false)
  const open = chosen && !onSteps
  const files = useMemo(() => (live && !open ? [] : filesOf(steps)), [live, open, steps])
  const running = steps.some(runs)
  const { words, since, failed } = useRunWords({ steps, live, still, cwd })
  const beside = useBeside(id, live)
  // The same words move as well when the star before them goes.
  const title = useRise(`${live} ${words}`)
  return (
    <div data-slot="step-run" className="flex w-full max-w-2xl min-w-0 flex-col wrap-break-word">
      <Trace>
        <TraceCollapsible open={open} onOpenChange={onSteps ? () => onSteps(id) : setOpen}>
          <div data-fold-row="" className="flex min-w-0 items-center gap-1.5">
            <TraceCollapsibleTrigger
              tabIndex={-1}
              dialog={onSteps !== undefined}
              // As wide as its words with something beside it, or that would stand at the end of the line.
              {...(beside && { className: "w-auto" })}
            >
              <TraceLine {...((running || still !== undefined) && { status: "running" as const })}>
                {live && <TraceSpark />}
                <TraceTitle ref={title}>{words}</TraceTitle>
                {/* Open, the step that runs says it itself. */}
                {since !== undefined && !(open && running) && <Elapsed since={since} />}
                {!live && <Counts edits={files} />}
                {failed && <TraceDescription className="text-destructive">{failed}</TraceDescription>}
                {/* Without motion there is no light over the words. */}
                {running && <TraceDescription className="hidden motion-reduce:inline">Running</TraceDescription>}
              </TraceLine>
            </TraceCollapsibleTrigger>
            {beside}
          </div>
          <TraceCollapsibleContent>
            {open && (
              // The first step begins with the same item, and what is said beside that is said above.
              <BesideContext value={null}>
                <div data-slot="step-card">
                  {linesOf(steps).map((line) => (
                    <Line key={line.step?.item.id ?? line.path} line={line} cwd={cwd} draw={children} />
                  ))}
                </div>
              </BesideContext>
            )}
          </TraceCollapsibleContent>
        </TraceCollapsible>
      </Trace>
    </div>
  )
}

/** What several steps say of themselves in one line: what goes on, and since when, or what was done. */
export function useRunWords({ steps, live, still, cwd }: Pick<Row, "live" | "still"> & { steps: Step[]; cwd: string }) {
  const { did, failed } = useMemo(() => summaryOf(steps, cwd), [steps, cwd])
  const quiet = useQuiet(steps, still)
  const thinking = use(ThinkingContext)
  if (!live) return { words: did, since: undefined, failed }
  const now = quiet === undefined ? nowOf(steps, cwd) : { words: undefined, since: quiet }
  return { words: now.words ?? thinking, since: now.since, failed: undefined }
}

/** What tells a changed file from the others in its row. */
export const fileName = (path: string) => `file ${path}`

/** One of what they open to. */
export function Line({ line, cwd, draw }: { line: StepLine; cwd: string; draw: (step: Step) => ReactNode }) {
  if (line.step) return draw(line.step)
  const { path, calls } = line
  return <FileChange name={fileName(path)} path={shorten(path, cwd)} calls={calls} editOf={editIn(path)} />
}

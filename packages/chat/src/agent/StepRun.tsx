import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceLine,
  TraceTitle,
} from "@veynode/ui"
import { Fragment, type ReactNode, useMemo } from "react"

import { Counts } from "../parts/Counts"
import { useKept } from "../parts/kept"
import { FileChange } from "./FileChange"
import { editsOf, filesOf, nowOf, runs, shorten, type Step, summaryOf } from "./steps"
import type { ToolItem } from "./timeline"

/**
 * All an agent did between two of its messages, as one line: what it is at while it works, then what it did. It opens
 * to the steps, where a file that was changed more than once is there once.
 */
export function StepRun({
  id,
  steps,
  live,
  cwd,
  children,
}: {
  id: string
  steps: Step[]
  /** More may come. */
  live: boolean
  cwd: string
  /** Draws a step that is no change to a file. */
  children: (step: Step) => ReactNode
}) {
  const [open, setOpen] = useKept(`${id} steps`, false)
  const files = useMemo(() => (live && !open ? [] : filesOf(steps)), [live, open, steps])
  const { did, failed } = useMemo(() => summaryOf(steps, cwd), [steps, cwd])
  const running = steps.some(runs)
  return (
    <div data-slot="step-run" className="flex w-full max-w-2xl min-w-0 flex-col wrap-break-word">
      <Trace>
        <TraceCollapsible open={open} onOpenChange={setOpen}>
          <TraceCollapsibleTrigger tabIndex={-1} className="">
            <TraceLine {...(running && { status: "running" as const })}>
              <TraceTitle>{live ? nowOf(steps, cwd) : did}</TraceTitle>
              {!live && <Counts edits={files} />}
              {!live && failed && <TraceDescription className="text-destructive">{failed}</TraceDescription>}
              {/* Without motion there is no light over the words. */}
              {running && <TraceDescription className="hidden motion-reduce:inline">Running</TraceDescription>}
            </TraceLine>
          </TraceCollapsibleTrigger>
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

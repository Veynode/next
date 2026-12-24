import { Dialog, DialogContent, DialogHeader, DialogTitle, Popover, PopoverContent, useIsMobile } from "@veynode/ui"
import { createContext, type ReactNode, type RefObject, use, useEffect, useLayoutEffect, useRef, useState } from "react"

import { StateMark } from "../parts/StateMark"
import { countOf, type Task, wordsOf } from "./background"
import { type TaskActions, TaskRow } from "./TaskRow"

/** That all of it is done is said for so long. */
const DONE_MS = 2500
const TITLE = "Background tasks"

/**
 * What the agent does in the background: `words` for the line under the talk, which open the `list`. The words are in
 * one place or another as the talk goes on, so the list is not in them and stays open.
 */
export function useBackground({
  tasks,
  works,
  agentIcon,
  onStop,
  onSee,
  onWorkflow,
}: TaskActions & {
  tasks: Task[]
  works: boolean
  agentIcon: ReactNode
  /** Goes to the card of a workflow, by the call that started it. Undefined when that is not here. */
  onWorkflow: (toolCallId: string) => (() => void) | undefined
}): { words: DrawWords; list: ReactNode } {
  const phone = useIsMobile()
  const [asked, setOpen] = useState(false)
  const [button, setButton] = useState<HTMLElement | null>(null)
  const last = useRef<Place>(undefined)
  const { running, failed } = countOf(tasks)
  const isDone = useJustDone(running, failed === 0 && tasks.some(({ how }) => how === "completed"))
  const open = asked && tasks.length > 0
  // It closed as nothing is left in it. The next task is not to open it.
  if (asked && !open) setOpen(false)
  // An agent that works again when they are done says so itself.
  const isSaid = running > 0 || failed > 0 || (isDone && !works) || open

  const rows = tasks.map((task) => {
    const go = task.workflow && onWorkflow(task.workflow.toolCallId)
    const onOpen = go && (() => (setOpen(false), go()))
    return (
      <li key={task.id}>
        <TaskRow task={task} agentIcon={agentIcon} onStop={onStop} onSee={onSee} onOpen={onOpen} />
      </li>
    )
  })
  return {
    words: (place) =>
      isSaid && (
        <Words
          ref={setButton}
          place={place}
          last={last}
          running={running}
          failed={failed}
          open={open}
          onClick={() => setOpen(!open)}
        />
      ),
    list: phone ? (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="gap-3">
          <DialogHeader>
            <DialogTitle className="leading-normal">{TITLE}</DialogTitle>
          </DialogHeader>
          <ul data-slot="task-list" className="-mx-6">
            {rows}
          </ul>
        </DialogContent>
      </Dialog>
    ) : (
      <Popover
        open={open}
        onOpenChange={(to, { event }) => {
          // The button closes it by itself.
          if (to || !button?.contains(event.target as Node | null)) setOpen(to)
        }}
      >
        <PopoverContent
          // At the start of their line, wherever in it the words are now.
          anchor={
            button && {
              contextElement: button,
              getBoundingClientRect: () => {
                const { top, height } = button.getBoundingClientRect()
                return new DOMRect(button.parentElement?.getBoundingClientRect().left, top, 0, height)
              },
            }
          }
          alignOffset={-8}
          side="top"
          align="start"
          aria-label={TITLE}
          className="max-h-[min(28rem,var(--available-height))] w-[380px] max-w-(--available-width) overflow-y-auto p-1.5"
        >
          <h2 className="px-2.5 pt-1.5 pb-1 text-xs font-medium text-muted-foreground">{TITLE}</h2>
          <ul data-slot="task-list">{rows}</ul>
        </PopoverContent>
      </Popover>
    ),
  }
}

/** The last one has just ended, and none failed. */
function useJustDone(running: number, isDone: boolean): boolean {
  const [before, setBefore] = useState(running)
  const [now, setNow] = useState(false)
  if (before !== running) {
    setBefore(running)
    setNow(running === 0 && isDone)
  }
  useEffect(() => {
    if (!now) return
    const timer = setTimeout(() => setNow(false), DONE_MS)
    return () => clearTimeout(timer)
  }, [now])
  return now && isDone
}

/** Where the words are: they begin the line, or stand after its Thinking, or in a row after what the agent is at or did. */
type Place = "line" | "thinking" | "at work" | "worked" | undefined
export type DrawWords = (place: NonNullable<Place>) => ReactNode

function Words({
  ref,
  place,
  last,
  running,
  failed,
  open,
  onClick,
}: {
  ref: (button: HTMLElement | null) => void
  place: Place
  /** Where they were last, in another line perhaps. */
  last: RefObject<Place>
  running: number
  failed: number
  open: boolean
  onClick: () => void
}) {
  const button = useRef<HTMLButtonElement>(null)
  // They do not jump to where they are now, they come there.
  useLayoutEffect(() => {
    if (last.current !== place) button.current?.animate({ opacity: [0, 1] }, { duration: 300, easing: "ease-out" })
    last.current = place
  }, [last, place])
  useLayoutEffect(() => {
    ref(button.current)
    return () => ref(null)
  }, [ref])
  const isBrief = place === "thinking" || place === "at work"
  const words = wordsOf(running, failed, isBrief)
  return (
    <button
      ref={button}
      type="button"
      data-slot="background"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={running > 0 && failed > 0 ? `${words}, ${failed} failed` : undefined}
      onClick={onClick}
    >
      {!isBrief && <StateMark state={running > 0 ? "running" : failed > 0 ? "failed" : "done"} />}
      <span>{words}</span>
      {failed > 0 && (running > 0 || isBrief) && <i />}
    </button>
  )
}

/** The words, when the last row has the place of the line under the talk, and the item that row begins with. */
export const BesideContext = createContext<{ id: string; words: DrawWords } | null>(null)

/** `works`: the row says what the agent is at. */
export function useBeside(id: string, works: boolean): ReactNode {
  const beside = use(BesideContext)
  return beside?.id === id ? beside.words(works ? "at work" : "worked") : null
}

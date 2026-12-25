import { useNodes } from "../../data/node"
import { useAppNavigator } from "../../navigation"
import { Dot } from "../../shell/Dot"
import { AgentIcon } from "../../shell/AgentIcon"
import { NotConnected } from "../../shell/NotConnected"
import { Empty, Page } from "../../shell/Page"
import { newsOf } from "../../shell/reach"
import { hasScheduled, isAsking, lookOf, type Scheduled, scheduledOn } from "../../shell/scheduled"
import { Action, Actions, Button, Sticker } from "@veynode/ui"
import { usePageHere } from "../../shell/use-fit"
import { useSetAtom } from "jotai"
import { ChevronRightIcon, PlusIcon } from "lucide-react"
import { useState } from "react"

import { type Draft, draftFrom, draftsAtom, EXAMPLES, repeatFrom } from "./draft"
import { repeatOf, shortWhen, whereOf } from "./words"

/** What agents do at set times, on all computers: a row for each task. */
export function ScheduledPage() {
  const navigator = useAppNavigator()
  const { places } = useNodes()
  const all = scheduledOn(places)
  const isPaused = ({ task }: Scheduled) => task.paused !== undefined
  const isOver = ({ task, run }: Scheduled) => task.next === undefined && run?.state !== "running"
  const rest = all.filter((one) => !isAsking(one))
  const groups: [string, Scheduled[]][] = [
    ["Needs you", all.filter(isAsking)],
    ["On", rest.filter((one) => !isPaused(one) && !isOver(one))],
    ["Paused", rest.filter(isPaused)],
    ["Over", rest.filter((one) => !isPaused(one) && isOver(one))],
  ]
  const add = () => navigator.openOverlay("task")
  if (!hasScheduled(places)) {
    const online = places.some(({ view }) => view.status === "online")
    return (
      <Page>
        {online ? <Empty title="Update Veynode on your computer to schedule tasks" /> : <NotConnected main />}
      </Page>
    )
  }
  return (
    <Page
      action={
        // Without a task the page itself has the button.
        all.length > 0 && (
          <Button variant="ghost" size="icon" aria-label="New task" onClick={add}>
            <PlusIcon />
          </Button>
        )
      }
    >
      {all.length === 0 ? (
        <NoTasks onAdd={add} />
      ) : (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 pt-5 pb-[calc(2rem+var(--stack-inset-bottom,0px))]">
          {groups.map(
            ([title, inside]) =>
              inside.length > 0 && (
                <section key={title}>
                  <h2 className="mb-2 px-3 text-sm text-muted-foreground">{title}</h2>
                  <Actions>
                    {inside.map((one) => (
                      <TaskRow key={one.task.id} {...one} />
                    ))}
                  </Actions>
                </section>
              ),
          )}
        </div>
      )}
    </Page>
  )
}

/** What it is for: tasks to begin with, each of which opens the dialog with it written. */
function NoTasks({ onAdd }: { onAdd: () => void }) {
  const setDrafts = useSetAtom(draftsAtom)
  const [first] = useState(() => draftFrom(undefined, Date.now()))
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-6 px-4 py-6 pb-[calc(1.5rem+var(--stack-inset-bottom,0px))]">
      <Sticker kind="calendar" size={88} />
      <h2 className="text-center text-xl font-semibold text-balance">Let an agent work while you are away</h2>
      <div className="w-full">
        <Actions>
          {EXAMPLES.map((one) => (
            <Action
              key={one.name}
              name={one.name}
              detail={repeatOf(repeatFrom({ ...first, ...one }))}
              end={<ChevronRightIcon className="size-4 flex-none text-muted-foreground" />}
              onClick={() => {
                // What the person wrote themselves and did not send yet stays.
                const isOwn = ({ text }: Draft) => text !== "" && EXAMPLES.every((example) => example.text !== text)
                setDrafts((all) => (all[""] && isOwn(all[""]) ? all : { ...all, "": { ...first, ...one } }))
                onAdd()
              }}
            />
          ))}
        </Actions>
      </div>
      <Button onClick={onAdd}>New task</Button>
    </div>
  )
}

function TaskRow(one: Scheduled) {
  const navigator = useAppNavigator()
  const pageHere = usePageHere()
  const { place, task, run, session } = one
  const look = lookOf(one)
  const asks = look === "asks"
  const plan = [repeatOf(task.when), whereOf(place, task)].filter(Boolean).join(" · ")
  const detail = asks
    ? (session?.asking?.text ?? session?.takeover?.task)
    : run?.state === "running"
      ? (newsOf(place) ?? "Working")
      : task.paused === "failures"
        ? `Paused after 3 failures: ${run?.said ?? ""}`
        : look
          ? run?.said
          : plan
  return (
    <Action
      icon={<AgentIcon agent={task.agent} size="row" />}
      name={task.name}
      detail={<span className="block truncate">{detail || plan}</span>}
      onClick={() => navigator.to(pageHere("/scheduled/$taskId"), { taskId: task.id })}
      end={
        asks ? (
          <span className="flex-none font-medium text-primary">Answer</span>
        ) : (
          <span className="flex flex-none items-center gap-2 text-muted-foreground tabular-nums">
            {look && <Dot look={look} />}
            {task.next !== undefined && shortWhen(task.next)}
          </span>
        )
      }
    />
  )
}

import { useNodes } from "../../data/node"
import { useAppNavigator } from "../../navigation"
import { Dot } from "../../shell/Dot"
import { AgentIcon } from "../../shell/AgentIcon"
import { NotConnected } from "../../shell/NotConnected"
import { Empty, Page } from "../../shell/Page"
import { newsOf } from "../../shell/reach"
import { hasScheduled, isAsking, lookOf, type Scheduled, scheduledOn } from "../../shell/scheduled"
import { Action, Actions, Button } from "@veynode/ui"
import { PlusIcon } from "lucide-react"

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
        <Button variant="ghost" size="icon" aria-label="New task" onClick={add}>
          <PlusIcon />
        </Button>
      }
    >
      {all.length === 0 ? (
        <Empty title="An agent can do something every morning, and tell you what came of it">
          <Button onClick={add}>New task</Button>
        </Empty>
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

function TaskRow(one: Scheduled) {
  const navigator = useAppNavigator()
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
      onClick={() => navigator.to("/scheduled/$taskId", { taskId: task.id })}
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

import { useMutation, useQuery } from "@tanstack/react-query"
import { Link, PageScroll, useMode, usePage } from "@veynode/navigation/react"
import type { ScheduledRun, ScheduledTask, Session } from "@veynode/protocol"
import {
  Action,
  Actions,
  Button,
  Item,
  ItemActions,
  ItemContent,
  ItemTitle,
  PageRow,
  Spinner,
  SwitchAction,
  useCopy,
} from "@veynode/ui"
import { MessageResponse } from "@veynode/ui/markdown"
import { ChevronRightIcon, PlayIcon, Trash2Icon } from "lucide-react"
import { type ReactNode, useEffect } from "react"

import { useNodes } from "../../data/node"
import { isGone, type Place } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { useAppNavigator } from "../../navigation"
import { Dot } from "../../shell/Dot"
import { ConnectionLine } from "../../shell/ConnectionLine"
import { BackButton, Empty, TitleBar } from "../../shell/Page"
import { newsOf } from "../../shell/reach"
import { isAsking, type Scheduled, scheduledOn } from "../../shell/scheduled"
import { useWhyMissing } from "../../shell/use-session-of"
import { NO_FOLDER } from "../agents/folder-name"
import { useSessionLink } from "../agents/session-link"
import { useAnswer } from "../agents/use-answer"
import { resultQuery } from "./queries"
import { CHANGES, repeatOf, shortWhen, whereOf } from "./words"

/** One task: what came of it last, the runs before that, and how it is set up. */
export function TaskPage() {
  const { entry, active, backTo, goBack } = usePage()
  const wide = useMode() !== "stack"
  const { places } = useNodes()
  const one = scheduledOn(places).find(({ task }) => task.id === entry.params.taskId)
  const why = useWhyMissing()
  const node = one?.place.node
  const run = useMutation(nodeMutation("scheduled/run", node))
  const id = one?.task.id
  const isNew = one?.task.runs.some(({ seen, state }) => !seen && state !== "running") ?? false
  useEffect(() => {
    if (active && isNew && id !== undefined) node?.request("scheduled/see", { id }).catch(() => {})
  }, [active, isNew, id, node])
  const isRunning = one?.run?.state === "running"
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-background">
      <TitleBar
        title={one?.task.name ?? entry.title}
        // On a wide screen the list is not beside it.
        icon={wide && backTo && <BackButton onClick={goBack} />}
        onBack={backTo && goBack}
      >
        {one && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Run now"
            title="Run now"
            disabled={isRunning || run.isPending}
            onClick={() => run.mutate({ id: one.task.id })}
          >
            <PlayIcon />
          </Button>
        )}
      </TitleBar>
      <PageScroll className="flex flex-col">
        {one ? (
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-7 px-4 pt-5 pb-[calc(2rem+var(--stack-inset-bottom,0px))]">
            {newsOf(one.place) !== undefined && (
              <div className="flex items-center gap-2 px-3 text-sm text-muted-foreground">
                <ConnectionLine place={one.place} />
              </div>
            )}
            <Last {...one} onRun={() => run.mutate({ id: one.task.id })} />
            <Before {...one} />
            <Setup {...one} />
          </div>
        ) : (
          <Empty
            title={why?.replace("This chat", "This task") ?? "Connecting"}
            sticker={why === undefined ? undefined : "calendar"}
            state="gone"
          />
        )}
      </PageScroll>
    </div>
  )
}

function Last(one: Scheduled & { onRun: () => void }) {
  const { place, task, run, session, onRun } = one
  const linkTo = useSessionLink()
  if (!run)
    return (
      <Result time={undefined} title="It has not run yet">
        {task.next !== undefined && <p className="text-muted-foreground">The first time: {shortWhen(task.next)}</p>}
      </Result>
    )
  const chat = (name: string, isMain = false) =>
    session && (
      <Button variant={isMain ? "default" : "secondary"} nativeButton={false} render={<Link to={linkTo(session.id)} />}>
        {name}
      </Button>
    )
  const time = timeOfRun(run)
  if (session && isAsking(one))
    return (
      <Result time={time} title="Waits for you">
        <Asks session={session} chat={session.asking?.command ? chat("Open chat") : chat("Answer in chat", true)} />
      </Result>
    )
  if (run.state === "running")
    return (
      <Result
        time={time}
        title={
          <span className="flex items-center gap-2">
            {!isGone(place) && <Spinner />}
            {isGone(place) ? "Was working" : "Working"}
          </span>
        }
      >
        <Buttons>{chat("Open chat")}</Buttons>
      </Result>
    )
  if (run.state === "done") return <Done place={place} task={task} run={run} chat={chat("Continue in chat", true)} />
  return (
    <Result time={time} title={run.state === "failed" ? "Did not finish" : "You stopped it"}>
      {run.state === "failed" && run.said && <p>{run.said}</p>}
      <Buttons>
        <Button onClick={onRun}>Run again</Button>
        {chat("Open chat")}
      </Buttons>
    </Result>
  )
}

function Done({ place, task, run, chat }: { place: Place; task: ScheduledTask; run: ScheduledRun; chat: ReactNode }) {
  const { data } = useQuery(resultQuery(place, task.id, run))
  const text = data ?? run.said ?? "It ended without a word"
  const [copied, copy] = useCopy()
  return (
    <Result time={timeOfRun(run)} title={undefined}>
      <MessageResponse>{text}</MessageResponse>
      <Buttons>
        {chat}
        <Button variant="secondary" onClick={() => void copy(text)}>
          {copied ? "Copied" : "Copy"}
        </Button>
      </Buttons>
    </Result>
  )
}

/** What a run waits for. Nobody says yes to what they do not see whole: that is in its chat. */
function Asks({ session, chat }: { session: Session; chat: ReactNode }) {
  const { give, isGiven } = useAnswer(session)
  const { asking, takeover } = session
  const command = asking?.command
  if (!command)
    return (
      <>
        <p>{asking?.text ?? takeover?.task}</p>
        <Buttons>{chat}</Buttons>
      </>
    )
  return (
    <>
      <code className="block rounded-2xl bg-(--surface) px-3.5 py-2.5 font-mono text-sm wrap-anywhere whitespace-pre-wrap">
        {asking.text}
      </code>
      <Buttons>
        <Button disabled={isGiven} onClick={(press) => give(press, true)}>
          Allow once
        </Button>
        {command.always !== undefined && (
          <Button variant="secondary" disabled={isGiven} onClick={(press) => give(press, "always")}>
            Always for this task
          </Button>
        )}
        <Button variant="secondary" disabled={isGiven} onClick={(press) => give(press, false)}>
          Deny
        </Button>
        {chat}
      </Buttons>
    </>
  )
}

const Buttons = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap gap-2 pt-1">{children}</div>

function Result({ time, title, children }: { time: string | undefined; title: ReactNode; children?: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5 px-3 text-[15px] leading-6 max-md:text-base">
      {time && <p className="text-sm text-muted-foreground">{time}</p>}
      {title && <h2 className="text-lg font-semibold">{title}</h2>}
      {children}
    </section>
  )
}

/** When it was, and that it was late: the computer slept or was off at its time. */
const timeOfRun = ({ at, due }: ScheduledRun) =>
  due === undefined
    ? shortWhen(at)
    : `${shortWhen(at)}, late: due ${shortWhen(due)}, when the computer was asleep or off`

const WORDS: Record<ScheduledRun["state"], string> = {
  running: "Working",
  done: "Done",
  failed: "Did not finish",
  stopped: "You stopped it",
  skipped: "Did not run",
}

function Before({ place, task, run }: Scheduled) {
  const navigator = useAppNavigator()
  const linkTo = useSessionLink()
  const runs = task.runs.filter((one) => one !== run)
  if (runs.length === 0) return null
  return (
    <Group title={run ? "Before" : "Runs"}>
      {runs.map((one) => {
        const isDone = one.state === "done"
        const name = isDone ? (one.said ?? WORDS.done) : WORDS[one.state]
        const detail = [timeOfRun(one), isDone ? undefined : one.said].filter(Boolean).join(" · ")
        const isThere = one.sessionId !== undefined && place.node.has(one.sessionId)
        const row = { name: <span className="block truncate">{name}</span>, detail }
        return (
          <Action
            key={one.id}
            {...row}
            disabled={!isThere}
            onClick={() => navigator.navigate(linkTo(one.sessionId!))}
            end={
              <span className="flex flex-none items-center gap-2 text-muted-foreground">
                {one.state === "failed" && <Dot look="failed" />}
                {isThere && <ChevronRightIcon className="size-4" />}
              </span>
            }
          />
        )
      })}
    </Group>
  )
}

function Setup({ place, task }: Scheduled) {
  const navigator = useAppNavigator()
  const { node, view } = place
  const pause = useMutation(nodeMutation("scheduled/pause", node))
  const forbid = useMutation(nodeMutation("scheduled/forbid", node))
  const edit = () => navigator.openOverlay("task", { param: task.id })
  const agent = [...view.agents, ...view.removedAgents].find(({ id }) => id === task.agent)?.name ?? task.agent
  const isOver = task.next === undefined && !task.paused
  return (
    <>
      <Group title="Settings">
        <PageRow name="Task" value={task.text} onClick={edit} />
        <PageRow name="When" value={repeatOf(task.when)} onClick={edit} />
        <PageRow name="Folder" value={whereOf(place, task) || NO_FOLDER} onClick={edit} />
        <PageRow name="Agent" value={agent} onClick={edit} />
        <PageRow name="Changes" value={CHANGES[task.changes]} onClick={edit} />
        {!isOver && (
          <SwitchAction
            name="On"
            // From the press on.
            checked={pause.isPending ? !pause.variables.paused : task.paused === undefined}
            onChange={(on) => pause.mutate({ id: task.id, paused: !on })}
          />
        )}
      </Group>
      {task.allowed.length > 0 && (
        <Group title="Always allowed">
          {task.allowed.map(({ id, text }) => (
            <div key={id} role="listitem">
              <Item size="sm">
                <ItemContent className="min-w-0">
                  <ItemTitle className="wrap-anywhere">{text}</ItemTitle>
                </ItemContent>
                <ItemActions className="flex-none">
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-label={`Remove: ${text}`}
                    onClick={() => forbid.mutate({ id: task.id, allowance: id })}
                  >
                    Remove
                  </Button>
                </ItemActions>
              </Item>
            </div>
          ))}
        </Group>
      )}
      <Actions destructive>
        <Action
          icon={<Trash2Icon />}
          name="Delete"
          onClick={() => navigator.openOverlay("delete-task", { param: task.id })}
        />
      </Actions>
    </>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 px-3 text-sm text-muted-foreground">{title}</h2>
      <Actions>{children}</Actions>
    </section>
  )
}

import { saidOf, spent, useSeconds } from "@veynode/chat"
import { Link } from "@veynode/navigation/react"
import type { BackgroundTask, BenchTab } from "@veynode/protocol"
import {
  Actions,
  Button,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
  ROW_STICKER,
  Sticker,
} from "@veynode/ui"
import { type ReactNode, useState } from "react"

import { useNodes } from "../../data/node"
import type { Place } from "../../data/nodes"
import { sessionPages, useAppNavigator } from "../../navigation"
import { AgentIcon } from "../../shell/AgentIcon"
import { connected } from "../../shell/connected"
import { NotConnected } from "../../shell/NotConnected"
import { Empty, Page } from "../../shell/Page"
import { hasRunning, type RunningGroup, runningOn } from "../../shell/running"
import { SessionIcon } from "../agents/SessionIcon"
import { useSessionLink } from "../agents/session-link"
import { closeTabs } from "../bench/close-tabs"
import { TabIcon, titleOf } from "../bench/look"
import { paramOf } from "../bench/tab-menu"
import { useGlobalHref } from "../bench/use-global"
import { useTaskActions } from "../bench/use-tasks"

/** What agents do in the background and the tabs that are open, on all computers, by the chat they are beside. */
export function RunningPage() {
  const { places } = useNodes()
  const groups = runningOn(places)
  if (!hasRunning(places)) {
    const online = places.some(({ view }) => view.status === "online")
    return (
      <Page>
        {online ? <Empty title="Update Veynode on your computer to see what runs there" /> : <NotConnected main />}
      </Page>
    )
  }
  return (
    <Page>
      {groups.length === 0 ? (
        <Empty title="Nothing is running" />
      ) : (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 pt-5 pb-[calc(2rem+var(--stack-inset-bottom,0px))]">
          {groups.map((group) => (
            <Group key={group.id} {...group} where={places.length > 1 ? group.place.name : undefined} />
          ))}
        </div>
      )}
    </Page>
  )
}

/** `where`: its computer, when there are several. */
function Group({ id, place, session, tasks, tabs, where }: RunningGroup & { where: string | undefined }) {
  const navigator = useAppNavigator()
  const linkTo = useSessionLink()
  const globalHref = useGlobalHref()
  const name = session ? session.title || "New chat" : "Tabs"
  const about = [where, session?.archivedAt !== undefined && "Archived"].filter(Boolean).join(" · ")
  return (
    <section aria-label={name}>
      <div className="mb-1.5 flex h-8 items-center gap-2 px-3 text-sm max-md:h-10 max-md:text-base">
        <Link
          to={session ? linkTo(id) : globalHref()}
          className="flex min-w-0 items-center gap-2 font-medium hover:underline"
        >
          {session ? <SessionIcon session={session} size={18} /> : <Sticker kind="tabs" size={20} />}
          <span className="truncate">{name}</span>
        </Link>
        {about && <span className="flex-none text-xs text-muted-foreground max-md:text-sm">{about}</span>}
        {tabs.length > 1 && (
          <Button
            variant="ghost"
            size="sm"
            className="-mr-1 ml-auto flex-none text-muted-foreground"
            onClick={() => close(place, tabs)}
          >
            Close all tabs
          </Button>
        )}
      </div>
      <Actions>
        {tasks.map(({ sessionId, task }) => (
          <TaskRow
            key={`${sessionId} ${task.id}`}
            sessionId={sessionId}
            task={task}
            agent={session?.agent}
            to={linkTo(id)}
          />
        ))}
        {tabs.map(({ sessionId, tab }) => (
          <Row
            key={`${sessionId} ${tab.id}`}
            icon={<TabIcon sessionId={sessionId} tab={tab} size={ROW_STICKER} />}
            name={titleOf(sessionId, tab)}
            detail={kindOf(tab, titleOf(sessionId, tab))}
            to={
              session
                ? navigator.href(sessionPages.bench, { sessionId }, { tab: tab.id })
                : globalHref(paramOf(sessionId, tab.id))
            }
          >
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Close ${titleOf(sessionId, tab)}`}
              onClick={() => close(place, [{ sessionId, tab }])}
            >
              Close
            </Button>
          </Row>
        ))}
      </Actions>
    </section>
  )
}

type TaskRowProps = { sessionId: string; task: BackgroundTask; agent: string | undefined; to: string }

function TaskRow({ sessionId, task, agent, to }: TaskRowProps) {
  const { onStop } = useTaskActions(sessionId)
  const [stopping, setStopping] = useState(false)
  const { title, line, since } = saidOf(task)
  const seconds = useSeconds(since)
  const { kind, workflow } = task
  return (
    <Row
      icon={
        kind === "agent" && !workflow ? (
          <AgentIcon agent={agent} size="row" />
        ) : (
          <Sticker kind={workflow ? "workflow" : kind === "command" ? "terminal" : "gear"} size="row" />
        )
      }
      name={title}
      detail={[...line, ...(seconds === undefined ? [] : [spent(seconds)])].join(" · ")}
      to={to}
    >
      {task.canStop && onStop && (
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Stop ${title}`}
          disabled={stopping}
          onClick={() => {
            setStopping(true)
            void onStop(task.id).finally(() => setStopping(false))
          }}
        >
          Stop
        </Button>
      )}
    </Row>
  )
}

type RowProps = { icon: ReactNode; name: string; detail: string; to: string; children: ReactNode }

/** All of it leads to the thing, but for the button at its end. */
const Row = ({ icon, name, detail, to, children }: RowProps) => (
  <div role="listitem" className="relative">
    <Item size="sm">
      <ItemMedia variant="icon">{icon}</ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle>
          <Link to={to} title={name} className="after:absolute after:inset-0">
            {name}
          </Link>
        </ItemTitle>
        {detail && <ItemDescription>{detail}</ItemDescription>}
      </ItemContent>
      <ItemActions className="relative -mr-2 flex-none">{children}</ItemActions>
    </Item>
  </div>
)

const KINDS: Record<BenchTab["kind"], string> = {
  blank: "Tab",
  details: "Details",
  file: "File",
  files: "Files",
  desktop: "Desktop",
  screen: "Desktop",
  web: "Browser",
  own: "App",
  app: "App",
  chat: "Side chat",
  terminal: "Terminal",
}

/** What it is, and of a page where that is: only what its name does not say already. */
const kindOf = (tab: BenchTab, name: string): string =>
  [KINDS[tab.kind], tab.kind === "web" && URL.canParse(tab.url) && new URL(tab.url).host]
    .filter((word) => word && word !== name)
    .join(" · ")

/** What would end with its tab can be taken back for a minute. */
function close(place: Place, tabs: RunningGroup["tabs"]): void {
  if (!connected(place.node)) return
  const sessions = [...new Set(tabs.map(({ sessionId }) => sessionId))]
  closeTabs(
    sessions.map((sessionId) => ({
      place,
      sessionId,
      tabs: tabs.filter((one) => one.sessionId === sessionId).map(({ tab }) => tab),
    })),
  )
}

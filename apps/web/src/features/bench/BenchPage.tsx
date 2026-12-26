import { useMode, usePage } from "@veynode/navigation/react"
import { isOnScreen, type Session, tabOfTakeover } from "@veynode/protocol"
import { Button, Notice, Spinner } from "@veynode/ui"
import { type ComponentProps, useEffect, useRef } from "react"

import { useAnySession, useNodes, useOfSession, usePlace } from "../../data/node"
import { placeKey, showsDesktop } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { NoChat, NotConnected } from "../../shell/NotConnected"
import { BackButton, Empty } from "../../shell/Page"
import { useRoom } from "../../shell/Sheet"
import { useTabSteps } from "../../shell/use-shortcuts"
import { appAskIn } from "./app-ask"
import { BenchPane } from "./BenchPane"
import { BenchToggle } from "./BenchToggle"
import { BlankPage } from "./BlankPage"
import { carry, land, putBack } from "./carry"
import { type FromAbove, offered, screenOf } from "./kinds"
import { appsFrom, offeredApps, placesBeside } from "./offered-apps"
import { Panes } from "./Panes"
import { countOf, isSplit, type Layout, MOST_PANES, panesOf, paneWith, type Side, splitOff, stacked } from "./split"
import { MOVE_TO_CHAT, MOVE_TO_GLOBAL, paramOf } from "./tab-menu"
import { useBenchZone } from "./use-bench-zone"
import { useBenchTabs } from "./use-tabs"

const SIDES: Side[] = ["left", "right", "top", "bottom"]

/** The one in the bench's upper right corner. */
const inCorner = (layout: Layout): number =>
  isSplit(layout) ? inCorner(layout.parts[layout.across ? 1 : 0]) : layout.id

/** Beside a session: its tabs, which the node keeps, in one pane or in several. */
export function BenchPage(fromAbove: FromAbove) {
  const { entry, backTo, goBack, active } = usePage()
  const sessionId = entry.params.sessionId ?? ""
  const phone = useMode() === "stack"
  const back = phone && backTo && <BackButton onClick={goBack} />
  const place = usePlace(sessionId)
  const { status, agents, config, servers, webEngines } = place.view
  const loaded = useOfSession(sessionId, (view) => view.loaded)
  const appAsk = useOfSession(sessionId, (view) => appAskIn(view))
  const bench = useBenchTabs(sessionId, { isBench: true })
  const navigator = useAppNavigator()
  const { tabs, panes, layout, used, front, select } = bench
  const frontAsks = useOfSession(
    sessionId,
    (view) => front?.kind === "app" && appAskIn(view, front.appId) !== undefined,
  )
  const session = useAnySession(sessionId)
  const hasAgent = session?.agent !== undefined
  const hasDesktop = showsDesktop(place)
  const hasWeb = webEngines !== undefined
  const offers = offered(config, { hasAgent, hasDesktop, hasWeb })
  // Without an agent there is no conversation they could belong to.
  const apps = hasAgent ? offeredApps(servers) : []

  const section = useRef<HTMLElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const measured = useRoom(section)
  const room = measured ?? { columns: 1, rows: 1 }
  // Without room for them side by side, they stand one above the other until there is.
  const drawn = countOf(layout, true) > room.columns ? stacked(layout) : layout
  const columns = countOf(drawn, true)

  /** Where the tab can get a pane of its own beside this one. */
  const sidesOf = (tab: string, pane: number) =>
    SIDES.filter((side) => {
      const next = splitOff({ layout, used }, tab, pane, side, "blank").layout
      if (panesOf(next).length > MOST_PANES) return false
      const fits = countOf(next, true) <= room.columns
      if (!fits && (side === "left" || side === "right")) return false
      return countOf(fits ? next : stacked(next), false) <= room.rows
    })
  useBenchZone({
    sessionId,
    panes: box,
    sidesOf,
    onLand: (id, { pane, side }) => (side ? bench.splitOff(id, side, pane) : bench.moveOver(id, pane)),
  })
  /** The tab that is held outside the strips. */
  const held = useRef<string>(undefined)

  useTabSteps(panes.find(({ id }) => id === used)?.tabs.map(({ id }) => id) ?? [], front?.id, active, select)

  const use = (pane: number) => {
    const id = panes.find((one) => one.id === pane)?.front?.id
    if (used !== pane && id !== undefined) select(id)
  }
  // A press in an App is the App's own to hear. That the focus went there is all the page is told.
  useEffect(() => {
    const left = () => {
      const { activeElement } = document
      const pane = activeElement?.matches("iframe") && activeElement.closest<HTMLElement>("[data-pane]")
      // One that this window has itself is not in the pane, but over it.
      const web = activeElement?.matches("webview") && tabs.find(({ id }) => activeElement.id === id)
      if (web && web.id !== front?.id) return select(web.id)
      if (pane) use(Number(pane.dataset.pane))
    }
    window.addEventListener("blur", left)
    return () => window.removeEventListener("blur", left)
  })

  const places = (id: string) => {
    const from = paneWith({ layout, used }, id)?.id ?? used
    const sides = sidesOf(id, from)
    const order = panesOf(layout).map((pane) => pane.id)
    const next = order[(order.indexOf(from) + 1) % order.length]!
    return [
      ...(sides.includes("right") ? [{ label: "Split right", onChoose: () => bench.splitOff(id, "right", from) }] : []),
      ...(sides.includes("bottom")
        ? [{ label: "Split down", onChoose: () => bench.splitOff(id, "bottom", from) }]
        : []),
      ...(next === from ? [] : [{ label: "Move to next pane", onChoose: () => bench.moveOver(id, next) }]),
      ...(bench.canLeave(id)
        ? [
            ...(bench.canGoGlobal(id) ? [{ label: MOVE_TO_GLOBAL, onChoose: () => bench.toGlobal(id) }] : []),
            {
              label: MOVE_TO_CHAT,
              onChoose: () => navigator.openOverlay("move-tab", { param: paramOf(sessionId, id) }),
            },
          ]
        : []),
    ]
  }
  // What it waits for is what the person is at. An App in front asks for itself, whoever else waits.
  const takeover = session?.takeover
  const isAtIt =
    frontAsks ||
    (takeover !== undefined &&
      takeover.requestId === session?.asking?.requestId &&
      (front?.kind === "desktop" ? isOnScreen(takeover) : front !== undefined && tabOfTakeover(takeover) === front.id))

  return (
    <section
      ref={section}
      data-slot="bench"
      aria-label="Bench"
      data-columns={columns > 1 ? columns : undefined}
      className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background"
    >
      {!phone && (
        // Only where the bench covers the session, and at the place of the session's own, which is there to press beside it.
        <div className="absolute top-[var(--stack-inset-top,0px)] right-2 z-10 flex h-(--title-bar) items-center @min-[720px]:hidden">
          <BenchToggle sessionId={sessionId} />
        </div>
      )}
      {!session || !loaded ? (
        <>
          {back && <div className="flex flex-none px-2 pt-[calc(var(--stack-inset-top,0px)+8px)]">{back}</div>}
          {!session ? (
            <NoChat />
          ) : status !== "online" ? (
            <NotConnected place={place} />
          ) : (
            <div className="grid flex-1 place-items-center">
              <Spinner />
            </div>
          )}
        </>
      ) : (
        <div ref={box} className="relative flex min-h-0 flex-1">
          {measured && (
            <Panes layout={drawn} onResize={bench.resize}>
              {({ id }) => {
                const nth = panes.findIndex((pane) => pane.id === id)
                const pane = panes[nth]!
                return (
                  <BenchPane
                    key={id}
                    id={id}
                    label={panes.length === 1 ? "Bench" : `Pane ${nth + 1}`}
                    session={session}
                    tabs={pane.tabs}
                    front={pane.front}
                    fromAbove={fromAbove}
                    back={nth === 0 && back}
                    corner={
                      // The bench's own button is there.
                      !phone && id === inCorner(drawn) && <div className="w-9 flex-none @min-[720px]:hidden" />
                    }
                    notice={
                      nth === 0 &&
                      session.status === "waiting" &&
                      !isAtIt && (
                        // Only where the bench covers the conversation: beside it the question itself is there to see.
                        <Notice className="mx-3 my-2 @min-[720px]:hidden">
                          <span className="min-w-0 flex-1 truncate">
                            {appAsk
                              ? "An App"
                              : (agents.find((agent) => agent.id === session.agent)?.name ?? session.agent)}{" "}
                            is waiting for your answer
                          </span>
                          <Button size="sm" onClick={goBack}>
                            Show
                          </Button>
                        </Notice>
                      )
                    }
                    empty={
                      bench.gone && !pane.front ? (
                        <Empty title="This tab was closed" sticker="tabs" state="gone" />
                      ) : (
                        <BlankBeside
                          groups={[{ sessionId, offers, apps, hasWeb }]}
                          session={session}
                          opening={bench.opening}
                          onOpen={(_, what) => bench.open({ ...what, instead: (pane.front ?? front)?.id })}
                          onReopen={tabs.length === 0 && bench.canReopen ? bench.reopen : undefined}
                        />
                      )
                    }
                    canReopen={bench.canReopen}
                    onUse={() => use(id)}
                    onNew={() => bench.open({ kind: "blank" })}
                    onSelect={select}
                    onClose={bench.close}
                    onMove={bench.move}
                    onReopen={bench.reopen}
                    places={phone ? undefined : places}
                    onCarry={
                      phone
                        ? undefined
                        : (id, at) => {
                            const tab = at && tabs.find((one) => one.id === id)
                            held.current = tab?.id
                            if (tab) carry({ sessionId, tab }, at)
                            else putBack()
                          }
                    }
                    onLand={() => land(() => held.current !== undefined && bench.letGo([held.current]))}
                  />
                )
              }}
            </Panes>
          )}
        </div>
      )}
    </section>
  )
}

/** A blank tab beside a chat. Alone, as it is drawn again with all news of every computer. */
function BlankBeside({ session, groups, ...blank }: { session: Session } & ComponentProps<typeof BlankPage>) {
  const { id: sessionId } = session
  const place = usePlace(sessionId)
  const { places } = useNodes()
  const elsewhere = placesBeside(place, places).map((other) => {
    const { name, view } = other
    return {
      sessionId,
      of: placeKey(other),
      place: other,
      offers: showsDesktop(other) && view.global ? [screenOf(view.global.session.id, name)] : [],
      // Without an agent there is no conversation they could belong to.
      apps: session.agent === undefined ? [] : appsFrom(other, place),
      hasWeb: false,
    }
  })
  // With things of others beside them it has to be said whose these are, too.
  const isAlone = elsewhere.every(({ offers, apps }) => offers.length + apps.length === 0)
  const own = isAlone ? groups : groups.map((group) => ({ ...group, place }))
  return <BlankPage {...blank} groups={own} session={session} elsewhere={elsewhere} />
}

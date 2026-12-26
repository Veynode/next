import { useMode, usePage, useStackState } from "@veynode/navigation/react"
import { type BenchTab, engineOf, isLocalAddress, type Session } from "@veynode/protocol"
import { Button, Picker, Toggle } from "@veynode/ui"
import { useAtom, useSetAtom } from "jotai"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BugIcon,
  EllipsisIcon,
  MessageSquarePlusIcon,
  SmartphoneIcon,
} from "lucide-react"
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react"

import { usePlace } from "../../../data/node"
import { type Place, yoursAt } from "../../../data/nodes"
import { unsent } from "../../../data/unsent"
import { windowBridge } from "../../../data/web"
import { Divider } from "../../../shell/Divider"
import { useFinder } from "../../../shell/finders"
import { areKeysFree } from "../../../shell/keys-free"
import { NotConnected } from "../../../shell/NotConnected"
import { Empty } from "../../../shell/Page"
import { tell } from "../../../shell/tell"
import { useIsDark } from "../../../shell/theme"
import { useIsVisible } from "../../../shell/use-visible"
import { OUTSIDE, openOutside } from "../links"
import { paramOf } from "../tab-menu"
import { useOpenTab } from "../use-tabs"
import { useTalk } from "../use-talk"
import { AddressBar } from "./AddressBar"
import { AllowBrowser } from "./AllowBrowser"
import { Debug, type DebugPart } from "./Debug"
import { FindBar } from "./FindBar"
import { NoBrowser } from "./NoBrowser"
import { hostOf, type LivePage, problemOf } from "./page"
import { pictureOfPage } from "./pick"
import { OverPage } from "./OverPage"
import { PageMenu } from "./PageMenu"
import { Picking } from "./Picking"
import { SentNote } from "./SentNote"
import { sentAtom } from "./sent"
import { FIT, nameOfSize, SIZES, sizesAtom, zoomed, zoomsAtom } from "./sizes"
import { Stage } from "./Stage"
import { showsPages, useLivePage, usePageView } from "./use-page"
import { mutedAtom } from "./use-page-sound"
import { YoursAsks, YoursOff } from "./YourBrowser"

type Tab = Extract<BenchTab, { kind: "web" }>

/** A dev server that is being started answers after a moment. */
const RETRY_MS = 2_000
const USUAL_SHARE = 0.4

/** A web page beside a session, on the session's computer: `localhost` is that one's, wherever the person is. */
export function WebTab({ session, tab }: { session: Session; tab: Tab }) {
  const place = usePlace(session.id)
  const { webEngines, config, status } = place.view
  // The person's own is another program, also for the window on that computer.
  const isHere = !yoursAt(place) && showsPages(place.isHere)
  if (status !== "online" && !isHere) return <NotConnected place={place} />
  if (!isHere && webEngines && engineOf(webEngines, config.web) === undefined) return <NoBrowser place={place} />
  // Another browser has another page.
  return <Browser key={isHere ? "here" : config.web.engine} session={session} tab={tab} place={place} isHere={isHere} />
}

function Browser({ session, tab, place, isHere }: { session: Session; tab: Tab; place: Place; isHere: boolean }) {
  const { active } = usePage()
  const [attempt, setAttempt] = useState(0)
  const page = useLivePage(place.node, session.id, tab, { isHere, isSeen: active, attempt })
  const view = usePageView(page)
  const isVisible = useIsVisible()
  // It ended while nobody looked, by itself or to spare the computer it runs on.
  const comeBack = useEffectEvent(() => {
    if (page?.view().status === "ended") setAttempt(attempt + 1)
  })
  useEffect(() => {
    if (isVisible) comeBack()
  }, [isVisible])
  const yours = yoursAt(place)
  const { link, own } = place.view.webEngines ?? {}
  if (!page || !view) return null
  if (yours && view.status === "opening" && link === "asks") return <YoursAsks place={place} yours={yours.name} />
  if (yours && view.status === "ended" && link === "off")
    return <YoursOff place={place} yours={yours.name} onRetry={() => setAttempt(attempt + 1)} />
  if (view.status === "ended" && own?.isBlocked)
    return <AllowBrowser place={place} sessionId={session.id} onRetry={() => setAttempt(attempt + 1)} />
  if (view.status === "taken" || view.status === "ended")
    return (
      <Instead
        title={view.status === "taken" ? "This page is open on another device now" : (view.why ?? "The page has ended")}
        isGone={view.status === "ended"}
      >
        <Button variant="outline" onClick={() => setAttempt(attempt + 1)}>
          {view.status === "taken" ? "Show it here" : "Open again"}
        </Button>
      </Instead>
    )
  return <Shown session={session} tab={tab} place={place} page={page} isHere={isHere} isSeen={active} />
}

/** In place of the page, in the middle of what the phone leaves free. */
function Instead({ isGone, ...said }: { title: string; isGone: boolean; children?: ReactNode }) {
  return (
    <div className="flex flex-1 pb-[var(--stack-inset-bottom,0px)]">
      <Empty {...said} sticker="globe" state={isGone ? "gone" : undefined} />
    </div>
  )
}

function Shown({
  session,
  tab,
  place,
  page,
  isHere,
  isSeen,
}: {
  session: Session
  tab: Tab
  place: Place
  page: LivePage
  isHere: boolean
  isSeen: boolean
}) {
  const view = usePageView(page)
  const { url, isLoading, canGoBack, canGoForward, lines, loads, problem, isLeaving, isAudible, uses } = view
  const yours = yoursAt(place)
  const open = useOpenTab(session.id)
  const talk = useTalk()
  const phone = useMode() === "stack"
  const address = useRef<HTMLInputElement>(null)
  const [sizes, setSizes] = useAtom(sizesAtom)
  const [muted, setMuted] = useAtom(mutedAtom)
  const isMuted = muted[tab.id] === true
  const [zooms, setZooms] = useAtom(zoomsAtom)
  const zoom = zooms[tab.id] ?? 1
  const zoomBy = (step: -1 | 0 | 1) => setZooms((all) => ({ ...all, [tab.id]: zoomed(all[tab.id] ?? 1, step) }))
  /** How often it was asked for. Undefined: it is closed. */
  const [finds, setFinds] = useState<number>()
  const find = () => setFinds((count = 0) => count + 1)
  const box = useRef<HTMLDivElement>(null)
  useFinder(box, isSeen && url !== "", false, find)
  const [isPicking, setPicking] = useState(false)
  const setSent = useSetAtom(sentAtom)
  const [part, setPart] = useState<DebugPart>()
  const [share, setShare] = useState(USUAL_SHARE)
  // As the app is, until the person wants to see it the other way.
  const [chosenDark, setDark] = useState<boolean>()
  const appDark = useIsDark()
  const dark = chosenDark ?? appDark
  const body = useRef<HTMLDivElement>(null)
  // A session that is a terminal has nobody to tell.
  const hasAgent = session.agent !== undefined
  const errors =
    lines.reduce((sum, { level, times }) => sum + (level === "error" ? times : 0), 0) ||
    loads.filter(({ status = 0 }) => status >= 400).length

  useEffect(() => {
    page.onWindow = (url) => open({ kind: "web", url })
  }, [page, open])
  const zoomNow = useEffectEvent(zoomBy)
  useEffect(() => {
    page.onFind = () => setFinds((count = 0) => count + 1)
    page.onZoom = (step) => zoomNow(step)
    return () => {
      page.onFind = page.onZoom = undefined
    }
  }, [page])
  const isEmpty = url === ""
  useEffect(() => {
    if (isEmpty && isSeen && !phone && areKeysFree()) address.current?.focus()
  }, [isEmpty, isSeen, phone])
  const refused = problem?.includes("CONNECTION_REFUSED") === true && isLocalAddress(url)
  useEffect(() => {
    if (!refused || !isSeen) return
    // One that builds the page first may take longer than that to answer.
    const timer = setInterval(() => page.view().isLoading || page.reload(), RETRY_MS)
    return () => clearInterval(timer)
  }, [page, refused, isSeen])
  const { search } = useStackState()
  const hear = useEffectEvent((command: "reload" | "address") => {
    // The bench can show more than one: the address names the one that is used.
    const named = new URLSearchParams(search).get("tab")
    if (named !== null && named !== tab.id && named !== paramOf(session.id, tab.id)) return
    if (command === "address") address.current?.focus()
    else page.reload()
  })
  useEffect(
    () =>
      isSeen
        ? windowBridge()?.listen((said) => {
            if ("command" in said && (said.command === "reload" || said.command === "address")) hear(said.command)
          })
        : undefined,
    [isSeen],
  )

  /** It has what is typed next. On a touch screen that would bring up the keyboard. */
  const focusPage = () => {
    if (!matchMedia("(pointer: fine)").matches) return
    const at = isHere ? document.getElementById(tab.id) : body.current?.querySelector<HTMLElement>("[data-page-keys]")
    at?.focus({ preventScroll: true })
  }

  const added = () => {
    talk.show()
  }
  const picture = async () => {
    const made = await pictureOfPage(page, page.view().title || "page")
    await unsent.addMade(session.id, made, body.current?.getBoundingClientRect())
    added()
  }
  const choose = (id: string) => {
    const size = SIZES.find((one) => one.id === id)
    const chosen = size && { width: size.width, height: size.height, mobile: size.mobile }
    setSizes((sizes) => ({ ...sizes, [tab.id]: chosen }))
  }
  const more = [
    ...(phone && yours && !isEmpty ? [{ name: "Reload", onClick: () => page.reload() }] : []),
    ...(phone && canGoForward ? [{ name: "Forward", onClick: () => void page.step(1) }] : []),
    ...(phone ? [{ name: "Console and network", onClick: () => setPart(part ? undefined : "console") }] : []),
    ...(hasAgent && !isEmpty ? [{ name: "Add a picture to Context", onClick: () => void picture().catch(tell) }] : []),
    ...(isEmpty ? [] : [{ name: "Find in page", onClick: find }]),
    ...(isEmpty || sizes[tab.id]
      ? []
      : [
          { name: "Zoom in", onClick: () => zoomBy(1) },
          { name: "Zoom out", onClick: () => zoomBy(-1) },
          ...(zoom === 1 ? [] : [{ name: `Back to 100% from ${Math.round(zoom * 100)}%`, onClick: () => zoomBy(0) }]),
        ]),
    ...(page.prints && !isEmpty ? [{ name: "Save as PDF", onClick: () => void page.print().catch(tell) }] : []),
    { name: dark ? "Show in light" : "Show in dark", onClick: () => setDark(!dark) },
    { name: "Reload without cache", onClick: () => page.reload(true) },
    // That would sign them out where they are signed in for everything else.
    ...(yours ? [] : [{ name: "Clear this site's data", onClick: () => void page.clearSite().catch(tell) }]),
    // On another device `localhost` is that device.
    ...(/^https?:/.test(url) && (place.isHere || !isLocalAddress(url))
      ? [{ name: OUTSIDE, onClick: () => openOutside(url) }]
      : []),
    ...(isHere ? [{ name: "Developer tools", onClick: () => page.openTools() }] : []),
  ]
  return (
    <div ref={box} className="flex min-h-0 flex-1 flex-col">
      {talk.mark}
      <div
        role="toolbar"
        aria-label="Browser"
        data-slot="page-bar"
        className="flex h-10 flex-none items-center gap-0.5 border-b px-2 max-md:h-12 max-md:gap-1 in-data-stack-tight:hidden"
      >
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Back in the page"
          title="Back"
          disabled={!canGoBack}
          onClick={() => void page.step(-1)}
        >
          <ArrowLeftIcon />
        </Button>
        {!phone && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Forward in the page"
            title="Forward"
            disabled={!canGoForward}
            onClick={() => void page.step(1)}
          >
            <ArrowRightIcon />
          </Button>
        )}
        <AddressBar
          ref={address}
          url={url}
          yours={yours?.name}
          sound={
            isAudible || isMuted
              ? { isMuted, onMute: (on) => setMuted((all) => ({ ...all, [tab.id]: on })) }
              : undefined
          }
          uses={uses}
          isLoading={isLoading}
          onGo={(written) => {
            page.go(written)
            focusPage()
          }}
          onReload={() => page.reload()}
          onStop={() => page.stop()}
          onStopDevices={() => page.stopDevices()}
        />
        {hasAgent && (
          <Toggle
            size="sm"
            className="ml-0.5 w-7 px-0"
            aria-label="Comment on an element"
            title="Comment on an element"
            disabled={isEmpty || problem !== undefined}
            pressed={isPicking}
            onPressedChange={setPicking}
          >
            <MessageSquarePlusIcon />
          </Toggle>
        )}
        <Picker
          title="Size"
          align="end"
          className="w-56"
          button={<Button variant="ghost" size="icon-sm" aria-label="Size" title="Size" />}
          choices={[
            { id: FIT, name: "Fit" },
            ...SIZES.map(({ id, name, width, height }) => ({ id, name: `${name}, ${width} × ${height}` })),
          ]}
          value={nameOfSize(sizes[tab.id])}
          onChoose={choose}
        >
          <SmartphoneIcon />
        </Picker>
        {!phone && (
          <Toggle
            size="sm"
            className={`${errors > 0 ? "px-1.5 text-destructive" : "w-7 px-0"}`}
            aria-label={errors > 0 ? `Console and network, ${errors} errors` : "Console and network"}
            title="Console and network"
            pressed={part !== undefined}
            onPressedChange={(on) => setPart(on ? "console" : undefined)}
          >
            <BugIcon />
            {errors > 0 && <span className="text-xs tabular-nums">{errors > 99 ? "99+" : errors}</span>}
          </Toggle>
        )}
        <Picker
          title="Page"
          align="end"
          className="w-56"
          button={<Button variant="ghost" size="icon-sm" aria-label="More" title="More" />}
          choices={[]}
          value={undefined}
          onChoose={() => {}}
          more={more}
        >
          <EllipsisIcon />
        </Picker>
      </div>
      {finds !== undefined && (
        <FindBar
          page={page}
          asked={finds}
          onClose={() => {
            setFinds(undefined)
            focusPage()
          }}
        />
      )}
      <div ref={body} className="flex min-h-0 flex-1 flex-col">
        <Stage tabId={tab.id} page={page} isHere={isHere} isSeen={isSeen} isPicking={isPicking} dark={dark}>
          {(drawn) => (
            <>
              {isEmpty && <div className="absolute inset-0 bg-background" />}
              {problem !== undefined && (
                <div className="absolute inset-0 flex bg-background pb-[var(--page-foot,0px)]">
                  {isLeaving ? (
                    <Empty title={`Loading ${hostOf(url)}`} />
                  ) : (
                    <Empty
                      title={problemOf(problem, url, place.isHere ? "this computer" : place.name)}
                      sticker="globe"
                      state="failed"
                    >
                      <Button variant="outline" onClick={() => page.reload()}>
                        Try again
                      </Button>
                    </Empty>
                  )}
                </div>
              )}
              {isPicking && !problem && (
                <Picking
                  page={page}
                  sessionId={session.id}
                  drawn={drawn}
                  onAdded={added}
                  onSent={() => {
                    setPicking(false)
                    setSent((all) => ({ ...all, [tab.id]: {} }))
                  }}
                  onEnd={() => setPicking(false)}
                />
              )}
              <PageMenu page={page} isHere={place.isHere} onOpen={(url) => open({ kind: "web", url })} />
              <SentNote
                session={session}
                tabId={tab.id}
                page={page}
                isAway={isPicking}
                onTalk={phone ? () => talk.show() : undefined}
              />
              <OverPage
                page={page}
                node={place.node}
                sessionId={session.id}
                dark={dark}
                takesKeys={() => !page.isAgents && (areKeysFree() || document.activeElement?.id === tab.id)}
                onDone={focusPage}
              />
            </>
          )}
        </Stage>
        {part && (
          <>
            <Divider
              label="Resize the console"
              upright={false}
              share={share}
              shareAt={({ clientY }) => {
                const box = body.current?.getBoundingClientRect()
                return box && Math.min(0.8, Math.max(0.15, (box.bottom - clientY) / box.height))
              }}
              onDraw={setShare}
              onShare={setShare}
              onStep={(by) => setShare(Math.min(0.8, Math.max(0.15, share - by * 0.05)))}
              onReset={() => setShare(USUAL_SHARE)}
            />
            <div className="flex min-h-0 flex-none" style={{ height: `${share * 100}%` }}>
              <Debug
                page={page}
                sessionId={session.id}
                canAdd={hasAgent}
                part={part}
                onPart={setPart}
                onAdded={added}
                onClose={() => setPart(undefined)}
              />
            </div>
          </>
        )}
      </div>
    </div>
  )
}

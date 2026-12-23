import { useQuery } from "@tanstack/react-query"
import { usePage } from "@veynode/navigation/react"
import type { DesktopShown, ScreenWindow } from "@veynode/protocol"
import { Button, Notice, Picker, Spinner } from "@veynode/ui"
import { useSetAtom } from "jotai"
import {
  ChevronLeft,
  CircleQuestionMarkIcon,
  CommandIcon,
  MaximizeIcon,
  MinimizeIcon,
  MonitorIcon,
  PinIcon,
  SmartphoneIcon,
} from "lucide-react"
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"

import { type Place, placeKey } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { computerUser, useStopComputerUse } from "../../shell/computer-use"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { NotConnected } from "../../shell/NotConnected"
import { Empty, TitleBar } from "../../shell/Page"
import { usePinnedDesktop } from "../../shell/pinned-desktops"
import { FullScreenBar } from "./FullScreenBar"
import { cssOf, Pointer, type Shape, shapeOf } from "./Pointer"
import { permissionsQuery } from "./queries"
import { type DesktopScreen, openScreen } from "./screen"
import { ScrollStick } from "./ScrollStick"
import { SoundPanel } from "./SoundPanel"
import { type ChatBeside, openDesktopAtom, type OpenDesktop } from "./shortcuts"
import { TouchKeys } from "./TouchKeys"
import { TouchPad } from "./TouchPad"
import { useFullScreen } from "./use-full-screen"
import { useHands } from "./use-hands"
import { useSound } from "./use-sound"
import { useView } from "./use-view"
import { useWindow } from "./use-window"
import type { Audio } from "./wire"
import { ZoomHint } from "./ZoomHint"

/**
 * The computer of which one window is shown by itself. A phone that is turned may get the page anew, in the other
 * layout of the app: it is drawn before the old one goes, and goes on so.
 */
let aloneOn: string | undefined
/** The display that was chosen on each computer, as long as the app is open. */
const chosen = new Map<string | undefined, string>()

/**
 * Whether the keys may go to a screen that came up beside a chat: not while the person writes there, went to another chat
 * or goes through the tabs with the arrow keys.
 */
const areKeysFree = () => {
  const at = document.activeElement
  if (!at || at === document.body) return true
  return at.closest("[data-pane]") !== null && !at.matches('[role="tab"]:focus-visible')
}

/** Buttons on one ground. One that is on has its own. */
const GROUP = "flex w-fit rounded-lg bg-muted [&>:not([data-on])]:bg-transparent"

const onVisible = (tell: () => void) => {
  document.addEventListener("visibilitychange", tell)
  return () => document.removeEventListener("visibilitychange", tell)
}
/** Not while the browser shows another tab, or the phone another app. */
const useIsVisible = () =>
  useSyncExternalStore(
    onVisible,
    () => !document.hidden,
    () => true,
  )

/**
 * The screen of a computer the person does not sit at. Whoever looks at it controls it, until they look at something else or another page is
 * opened on it. Beside a chat they only watch while its agent works, or it could not use that computer.
 */
export function Desktop({
  place,
  beside,
  notice,
  onBack,
}: {
  place: Place
  /** It is in a tab beside a chat, which has a title and the way back already. */
  beside?: {
    agentWorks: boolean
    /** What takes a picture of the screen along with the next words. A terminal has nobody to tell. */
    chat: Pick<ChatBeside, "id" | "show"> | undefined
  }
  /** Between the title and the screen, which a keyboard does not cover. */
  notice?: ReactNode
  onBack: (() => void) | undefined
}) {
  const { name, node: there } = place
  const key = placeKey(place)
  const frame = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const pointer = useRef<HTMLDivElement>(null)
  const screen = useRef<DesktopScreen>(undefined)
  const [pad, setPad] = useState<HTMLDivElement | null>(null)
  /** Of the picture, its width by its height. */
  const [ratio, setRatio] = useState(1.6)
  const online = place.view.status === "online"
  /** By another page. */
  const [taken, setTaken] = useState(false)
  // A page can be there before it is seen, and stays under the next one.
  const isOpen = usePage().active
  const isVisible = useIsVisible()
  const isSeen = isOpen && isVisible
  const agentWorks = beside?.agentWorks === true
  /** The person wants the control all the same, until the agent is done. */
  const [insists, setInsists] = useState(false)
  if (insists && !agentWorks) setInsists(false)
  const yields = agentWorks && !insists
  const control = isSeen && !taken && !yields
  /** One window by itself, in the shape of this page. */
  const [alone, setAlone] = useState(() => key === aloneOn)
  /** Where it is. Null: nothing there is in front. */
  const [shownWindow, setShownWindow] = useState<ScreenWindow | null>()
  /** How often a computer has answered that it can do that: each connection is to be asked again. */
  const [fits, setFits] = useState(0)
  const [display, setDisplay] = useState(() => chosen.get(place.id))
  /** What the computer has said of itself. */
  const [facts, setFacts] = useState<DesktopShown>()
  // An older node does not say it, and is on a Mac.
  const system = facts?.system ?? "mac"
  /** What it can do with sound. */
  const [audio, setAudio] = useState<Audio>()
  /** Of the pointer there. */
  const [pointerShape, setPointerShape] = useState<Shape>()
  const [drags, setDrags] = useState(false)
  const [shown, setShown] = useState(false)
  const [error, setError] = useState<string>()
  const [attempt, setAttempt] = useState(0)
  // With an error there is no button any more, for the microphone neither.
  const active = control && shown && online && error === undefined
  const agentUses = computerUser(place)?.isBlocked === false
  const { stop, isStopping } = useStopComputerUse(place)
  const pin = usePinnedDesktop(key)
  const navigator = useAppNavigator()
  const { onSound, ...sounds } = useSound({ screen, there: audio, active })
  const hear = useEffectEvent(onSound)

  const full = useFullScreen(isOpen && shown && error === undefined)

  // The engine needs the same permissions, and only says that it could not start.
  const { data: use } = useQuery({ ...permissionsQuery(place), enabled: error !== undefined && online })

  useEffect(() => {
    // Unseen it would go on in both computers. The last picture stays until the next one.
    if (!online || !isSeen || !canvas.current) return
    const picture = canvas.current
    const one = openScreen(
      there.desktop,
      picture,
      { control, display },
      {
        shown: () => {
          setShown(true)
          setRatio(picture.width / picture.height)
        },
        cursor: (cursor) => {
          const shape = shapeOf(cursor)
          setPointerShape(shape)
          if (control) picture.style.cursor = cssOf(shape)
        },
        opened: (there) => {
          setFacts(there)
          if (there.fits) setFits((times) => times + 1)
          // Another display may be shown by now, which has no windows for a phone.
          else setAlone(false)
        },
        audio: setAudio,
        sound: hear,
        window: setShownWindow,
        closed: (end) => {
          if ("error" in end) return setError(end.error)
          setTaken(true)
          setAlone(false)
        },
      },
    )
    screen.current = one
    return () => {
      picture.style.cursor = ""
      setPointerShape(undefined)
      setShownWindow(undefined)
      setFits(0)
      setAudio(undefined)
      one.close()
    }
  }, [there, online, isSeen, control, display, attempt])

  useEffect(() => {
    if (!alone) return
    aloneOn = key
    return () => {
      aloneOn = undefined
    }
  }, [alone, key])

  const isTab = beside !== undefined
  /** The person has asked for the screen. In a tab the control also comes back by itself, while they do something else. */
  const isAsked = useRef(true)
  // A mouse says where it points, but keys need the field. On a phone that would bring up the keyboard.
  useEffect(() => {
    if (!active) return
    const takesKeys = !isTab || (isAsked.current && areKeysFree())
    isAsked.current = false
    if (takesKeys && matchMedia("(pointer: fine)").matches) field.current?.focus({ preventScroll: true })
  }, [active, isTab])

  const direct = active && alone && !!shownWindow
  const view = useView({ frame, canvas, pointer, active: active && !direct })
  const one = useWindow({
    frame,
    canvas,
    wanted: active && alone && fits > 0,
    shown: direct ? shownWindow : undefined,
    fit: (size) => screen.current?.fit(size),
  })
  const { held, hold, press, roll } = useHands({
    canvas,
    pad,
    field,
    active,
    direct,
    send: (input) => screen.current?.send(input),
    onPoint: direct ? one.point : view.point,
    onPan: one.pan,
    onZoom: direct ? one.zoom : view.zoom,
    onDrag: setDrags,
  })

  // The shortcuts are a dialog over this page, which only knows what is open.
  const setOpenDesktop = useSetAtom(openDesktopAtom)
  const pressThere = useEffectEvent(press)
  const chatId = beside?.chat?.id
  const showChat = useEffectEvent(() => beside?.chat?.show())
  const hasWindows = facts?.windows === true
  useEffect(() => {
    if (!active) return
    const opened = () => {
      if (!screen.current) throw new Error("No desktop is open")
      return screen.current
    }
    const own: OpenDesktop = {
      name,
      system,
      press: (codes) => pressThere(codes),
      clipboard: async (text) => await opened().clipboard(text),
      chat:
        chatId === undefined
          ? undefined
          : {
              id: chatId,
              show: () => showChat(),
              picture: async () => {
                const picture = await opened().copy()
                if (!picture) throw new Error("There is no picture yet")
                return picture
              },
              windows: hasWindows ? async () => await opened().windows() : undefined,
              capture: async (window) => await opened().capture(window),
            },
    }
    setOpenDesktop(own)
    return () => setOpenDesktop((now) => (now === own ? undefined : now))
  }, [active, name, system, chatId, hasWindows, setOpenDesktop])

  const tool = (label: string, icon: ReactNode, onClick: () => void) => (
    <Button
      variant="secondary"
      size="icon"
      className="flex-none [--control:40px]"
      aria-label={label}
      title={label}
      // The field keeps the keyboard.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {icon}
    </Button>
  )
  const bar = (children?: ReactNode) => (
    <>
      {isTab ? (
        // With fingers all of that is under the picture.
        <div className="flex h-10 flex-none items-center pr-1 pl-4 **:data-[slot=button]:[--control:32px] pointer-coarse:hidden">
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{name}</span>
          <div className="mr-2 flex gap-1.5">{children}</div>
        </div>
      ) : (
        <TitleBar wide title={name} icon={<ComputerIcon place={place} size={24} />} onBack={onBack}>
          <div className="mr-2 flex gap-1.5 max-md:mr-1 pointer-fine:**:data-[slot=button]:[--control:32px]">
            {tool(pin.label, <PinIcon className={pin.isPinned ? "fill-current" : ""} />, pin.toggle)}
            {children}
          </div>
        </TitleBar>
      )}
      {notice}
    </>
  )
  if (error !== undefined)
    return (
      <>
        {bar()}
        <Empty title={error}>
          {/* Only the person at that computer can give them. */}
          {use && use.missing.length > 0 && <p>On {name}, open Settings, Computer use, and allow what is missing.</p>}
          <Button
            variant="outline"
            onClick={() => {
              setError(undefined)
              setShown(false)
              setAttempt(attempt + 1)
            }}
          >
            Try again
          </Button>
        </Empty>
      </>
    )
  if (!online && !shown)
    return (
      <>
        {bar()}
        <NotConnected place={place} />
      </>
    )
  const showAlone = () => {
    setAlone(!alone)
    if (!alone) return
    setShownWindow(undefined)
    screen.current?.fit(null)
  }
  const shape = (className: string) =>
    active &&
    fits > 0 && (
      <Button
        variant="secondary"
        size="icon"
        className={`hidden [--control:40px] pointer-coarse:inline-flex ${className}`}
        aria-label={alone ? "Whole desktop" : "One window"}
        onMouseDown={(e) => e.preventDefault()}
        onClick={showAlone}
      >
        {alone && shownWindow === undefined ? <Spinner /> : alone ? <MonitorIcon /> : <SmartphoneIcon />}
      </Button>
    )
  const { displays = [], display: shownDisplay } = facts ?? {}
  const tools = active && (
    <>
      <SoundPanel {...sounds} name={name} field={field} inBar={full.on} />
      {displays.length > 1 && !alone && (
        <Picker
          title="Displays"
          button={
            <Button
              variant="secondary"
              size="icon"
              className="flex-none [--control:40px]"
              aria-label="Displays"
              title="Displays"
            />
          }
          choices={displays}
          value={shownDisplay}
          onChoose={(id) => {
            chosen.set(place.id, id)
            setDisplay(id)
          }}
          className="w-auto min-w-48"
        >
          <MonitorIcon />
        </Picker>
      )}
    </>
  )
  const shortcuts = active && tool("Shortcuts", <CommandIcon />, () => navigator.openOverlay("desktop-shortcuts"))
  const toggleFull = () => {
    full.toggle()
    // Where the keys went may be gone with the chat.
    if (active) field.current?.focus({ preventScroll: true })
  }
  // Only with a mouse: a phone gives the picture all it has already.
  const fullScreen =
    shown &&
    tool(full.on ? "Leave full screen" : "Full screen", full.on ? <MinimizeIcon /> : <MaximizeIcon />, toggleFull)
  const news = !online
    ? "Not connected"
    : taken
      ? "Another page took over"
      : agentUses
        ? control
          ? "The agent waits"
          : "An agent uses it"
        : yields
          ? "You only watch while the agent works"
          : active && alone && shownWindow === null
            ? "No window to show, or it is in full screen"
            : undefined
  return (
    <div
      // A tap on the picture is for the computer, which has the keyboard.
      data-stack-keep-keyboard=""
      // On a phone on its side the rest of the app makes room: see app.css.
      data-remote-screen={full.on ? "full" : ""}
      className={`relative flex min-h-0 flex-1 flex-col pb-[var(--stack-inset-bottom,0px)] sideways:bg-black sideways:pb-0 ${
        full.on ? "bg-black" : ""
      }`}
    >
      <div className="sideways:hidden">
        {full.on ? (
          <>
            {notice}
            <FullScreenBar>
              {tools}
              {shortcuts}
              {fullScreen}
            </FullScreenBar>
          </>
        ) : (
          bar(
            <>
              <div className="contents pointer-coarse:hidden">
                {tools}
                {shortcuts}
                {fullScreen}
              </div>
              {shape("")}
            </>,
          )
        )}
      </div>
      <div
        ref={frame}
        className={`relative min-h-0 flex-1 overflow-clip [-webkit-touch-callout:none] select-none pointer-coarse:m-0 ${full.on ? "" : "mx-3 my-2"} ${
          // The buttons on both sides would cover the window.
          alone
            ? "sideways:mr-[calc(var(--stack-inset-right,0px)+72px)] sideways:ml-[calc(var(--stack-inset-left,0px)+64px)]"
            : active
              ? // The trackpad gets the rest.
                "pointer-coarse:aspect-(--picture) pointer-coarse:max-h-[60%] pointer-coarse:flex-none sideways:aspect-auto sideways:max-h-none sideways:flex-1"
              : ""
        }`}
        style={{ "--picture": ratio } as CSSProperties}
      >
        <canvas
          ref={canvas}
          aria-label={`Screen of ${name}`}
          className={`size-full origin-top-left object-contain ${shown ? "" : "invisible"} ${active ? "touch-none" : ""}`}
        />
        {active && !direct && <Pointer ref={pointer} shape={pointerShape} drags={drags} />}
        {active && shown && <ZoomHint />}
        {/* In the picture and not outside it: iOS moves the page to where the field is. */}
        <textarea
          ref={field}
          aria-label={`Keys for ${name}`}
          tabIndex={active ? 0 : -1}
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          className="pointer-events-none absolute bottom-1/2 left-1/2 size-px resize-none text-base opacity-0"
        />
        {!shown && <Spinner className="absolute inset-0 m-auto sideways:text-white" />}
      </div>
      <Notice
        className={
          news
            ? `mx-3 my-2 sideways:absolute sideways:bottom-1 sideways:left-1/2 sideways:-translate-x-1/2 sideways:shadow-lg ${
                full.on ? "absolute bottom-1 left-1/2 -translate-x-1/2 shadow-lg" : ""
              }`
            : "sr-only"
        }
      >
        <span className="min-w-0 flex-1 truncate">{news ?? (control ? "In control" : "Watching")}</span>
        {(taken || yields) && online && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              isAsked.current = true
              setTaken(false)
              setInsists(true)
            }}
          >
            Control here
          </Button>
        )}
        {agentUses && (
          <Button size="sm" variant="outline" disabled={isStopping} onClick={stop}>
            Stop agent
          </Button>
        )}
      </Notice>
      {active && (
        <div className="hidden flex-none grid-cols-[1fr_auto_1fr] items-center gap-1.5 px-3 pt-2.5 pointer-coarse:grid sideways:hidden">
          <div className={GROUP}>{tools}</div>
          {/* In one window a finger scrolls by itself. */}
          {alone ? <span /> : <ScrollStick onScroll={roll} />}
          <div className={`${GROUP} justify-self-end`}>
            {tool("How to use", <CircleQuestionMarkIcon />, () => navigator.openOverlay("desktop-guide"))}
            {shortcuts}
            {isTab && shape("")}
          </div>
        </div>
      )}
      {active && !alone && <TouchPad ref={setPad} drags={drags} />}
      {active && (
        <TouchKeys
          system={system}
          held={held}
          onHold={hold}
          onPress={press}
          onKeyboard={() => field.current?.focus({ preventScroll: true })}
        />
      )}
      {/* Beside the picture, and what is between the buttons is still the picture's. */}
      <div className="pointer-events-none absolute top-3 bottom-3 left-[calc(var(--stack-inset-left,0px)+12px)] hidden flex-col gap-1.5 *:pointer-events-auto sideways:flex">
        {onBack && (
          <Button
            variant="secondary"
            size="icon"
            className="flex-none [--control:40px]"
            aria-label="Back"
            onClick={onBack}
          >
            <ChevronLeft />
          </Button>
        )}
        {tools}
        {shortcuts}
        <span className="pointer-events-none! flex-1" />
        {shape("flex-none")}
      </div>
    </div>
  )
}

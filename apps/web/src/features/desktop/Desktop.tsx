import { useQuery } from "@tanstack/react-query"
import { usePage } from "@veynode/navigation/react"
import type { DesktopShown } from "@veynode/protocol"
import { Button, Notice, Picker, Spinner } from "@veynode/ui"
import { useAtomValue, useSetAtom } from "jotai"
import {
  CameraIcon,
  ChevronLeft,
  CircleQuestionMarkIcon,
  ClipboardIcon,
  CommandIcon,
  MaximizeIcon,
  MinimizeIcon,
  MonitorIcon,
} from "lucide-react"
import { type CSSProperties, type ReactNode, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react"

import type { Place } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { computerUseQuery, computerUsers, useStopComputerUse } from "../../shell/computer-use"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { areKeysFree } from "../../shell/keys-free"
import { NotConnected } from "../../shell/NotConnected"
import { Empty, TitleBar } from "../../shell/Page"
import { LeaveHint, ZoomHint } from "../../shell/pad/hints"
import { Pointer, type Shape } from "../../shell/pad/Pointer"
import { TouchPad } from "../../shell/pad/TouchPad"
import { useView } from "../../shell/pad/use-view"
import { seenOf, type Size, type View, wholeScale } from "../../shell/pad/view"
import { newsOf } from "../../shell/reach"
import { isMac, written } from "../../shell/shortcuts"
import { useIsVisible } from "../../shell/use-visible"
import { addScreen } from "./add-screen"
import { useWork } from "./Choice"
import { FullScreenBar } from "./FullScreenBar"
import { cssOf, shapeOf } from "./pointer-shape"
import { type DesktopScreen, openScreen } from "./screen"
import { ScrollStick } from "./ScrollStick"
import { SoundPanel } from "./SoundPanel"
import { type ChatBeside, openDesktopAtom, type OpenDesktop } from "./shortcuts"
import { TouchKeys } from "./TouchKeys"
import { useFullScreen } from "./use-full-screen"
import { type Stream, useHands } from "./use-hands"
import { useSound } from "./use-sound"
import type { Audio } from "./wire"

/** The display that was chosen on each computer, as long as the app is open. */
const chosen = new Map<string | undefined, string>()

/** Buttons on one ground. One that is on has its own. */
const GROUP = "flex w-fit rounded-lg bg-muted [&>:not([data-on])]:bg-transparent"

/**
 * The screen of a computer the person does not sit at. Whoever looks at it controls it, until they look at something else or another page is
 * opened on it. Beside a chat they only watch while its agent works, or it could not use that computer.
 */
export function Desktop({
  place,
  beside,
  chat,
  notice,
  onBack,
}: {
  place: Place
  /** It is in a tab, which has a title and the way back already. */
  beside?: {
    /** Which computer it is, where the tab does not say it. */
    title: string | undefined
    agentWorks: boolean
    /** It came up because the agent used it: control would keep all agents from it, so the person has to want that. */
    onlyWatches: boolean
  }
  /** What takes a picture of the screen along with the next words. A terminal has nobody to tell. */
  chat: Pick<ChatBeside, "id" | "show"> | undefined
  /** Between the title and the screen, which a keyboard does not cover. */
  notice?: ReactNode
  onBack: (() => void) | undefined
}) {
  const { name, node: there } = place
  /** The keys that leave the picture: see `useHands`. */
  const leaving = written("Shift+Esc", isMac())
  const root = useRef<HTMLDivElement>(null)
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
  /** The person wants the control all the same, until an agent begins again. */
  const [insists, setInsists] = useState(false)
  const [worked, setWorked] = useState(agentWorks)
  if (worked !== agentWorks) {
    setWorked(agentWorks)
    if (agentWorks) setInsists(false)
  }
  const yields = (agentWorks || beside?.onlyWatches === true) && !insists
  const control = isSeen && !taken && !yields
  /** It only watched, and gets the control once the agent is done, until the person asks for it or looks at it anew. */
  const [waits, setWaits] = useState(false)
  if (yields !== waits && (yields || !isSeen)) setWaits(yields)
  const comesBack = control && waits
  const [display, setDisplay] = useState(() => chosen.get(place.id))
  /** What the computer has said of itself. */
  const [facts, setFacts] = useState<DesktopShown>()
  const system = facts?.system ?? "mac"
  /** What it can do with sound. */
  const [audio, setAudio] = useState<Audio>()
  /** Of the pointer there. */
  const [pointerShape, setPointerShape] = useState<Shape>()
  const [drags, setDrags] = useState(false)
  const [shown, setShown] = useState(false)
  /** `paused`: it has ended, and the next one comes. The last picture stays, and all that is around it. */
  const [stream, setStream] = useState<Stream>("opening")
  const [error, setError] = useState<string>()
  const [attempt, setAttempt] = useState(0)
  // With an error there is no button any more, for the microphone neither.
  const active = control && shown && online && error === undefined
  /** It looks so, also while the page slides away or is under another one: nothing is to jump then. */
  const [looksActive, setLooksActive] = useState(active)
  if (isSeen && looksActive !== active) setLooksActive(active)
  const agentUses = computerUsers(place).some((user) => !user.isBlocked)
  const { stop, isStopping } = useStopComputerUse(place)
  const navigator = useAppNavigator()
  const { onSound, ...sounds } = useSound({ screen, there: audio, active })
  const hear = useEffectEvent(onSound)

  const full = useFullScreen(isOpen && shown && error === undefined)

  /** The canvas is as large as the frame, with the whole picture in the middle. */
  const show = (box: Size, view: View | undefined) => {
    const picture = canvas.current
    if (!picture) return
    if (!view) return void (picture.style.transform = "")
    const whole = wholeScale(box, picture)
    const by = view.scale / whole
    const [emptyX, emptyY] = [box.width - picture.width * whole, box.height - picture.height * whole]
    picture.style.transform = `translate(${view.left - (emptyX / 2) * by}px, ${view.top - (emptyY / 2) * by}px) scale(${by})`
  }
  // The keyboard takes from the trackpad and not from the picture, which has its share of the height there is without it.
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const room = { width: 0, height: 0 }
    const observer = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = el
      if (width === room.width && height <= room.height) return
      Object.assign(room, { width, height })
      el.style.setProperty("--room", `${height}px`)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [error, online, shown])
  const view = useView({ frame, picture: canvas, pointer, active: looksActive, show })
  /** The display of the last picture. */
  const pictured = useRef<string>(undefined)
  const lookAnew = useEffectEvent((of: string | undefined) => {
    // How far the person had gone into the other one means nothing here.
    if (pictured.current !== undefined && pictured.current !== of) view.whole()
    pictured.current = of
  })

  // The engine needs the same permissions, and only says that it could not start.
  const { data: use } = useQuery({ ...computerUseQuery(place), enabled: error !== undefined && online })
  // The engine speaks of a terminal then, but it is Veynode that needs it.
  const isForbidden = use?.program !== undefined && use.missing.includes("screen_recording")
  const [wasForbidden, setWasForbidden] = useState(false)
  const tryAgain = () => {
    setError(undefined)
    setShown(false)
    setAttempt(attempt + 1)
  }
  if (error !== undefined && isForbidden !== wasForbidden) {
    setWasForbidden(isForbidden)
    // The person has given the permission, and nothing else was in the way.
    if (wasForbidden) tryAgain()
  }

  useEffect(() => {
    // Unseen it would go on in both computers. The last picture stays until the next one.
    if (!online || !isSeen || !canvas.current) return
    const picture = canvas.current
    let shows: string | undefined
    const one = openScreen(
      there.desktop,
      picture,
      { control, comesBack, display },
      {
        shown: () => {
          setShown(true)
          setStream("live")
          setRatio(picture.width / picture.height)
          lookAnew(shows)
        },
        paused: () => setStream("paused"),
        cursor: (cursor) => {
          const shape = shapeOf(cursor)
          setPointerShape(shape)
          if (control) picture.style.cursor = cssOf(shape)
        },
        opened: (there) => {
          shows = there.display
          setFacts(there)
        },
        audio: setAudio,
        sound: hear,
        closed: (end) => {
          if ("error" in end) return setError(end.error)
          setTaken(true)
        },
      },
    )
    screen.current = one
    return () => {
      picture.style.cursor = ""
      setPointerShape(undefined)
      setAudio(undefined)
      setStream("opening")
      one.close()
    }
  }, [there, online, isSeen, control, comesBack, display, attempt])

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

  const { held, hold, press, keepDown, roll } = useHands({
    canvas,
    pad,
    field,
    active,
    stream,
    system,
    send: (input) => screen.current?.send(input),
    onPoint: view.point,
    onZoom: view.zoom,
    onDrag: setDrags,
    onLeave: () => {
      const buttons = [...(root.current?.querySelectorAll("button") ?? [])]
      buttons.find((button) => !button.disabled && button.checkVisibility())?.focus()
    },
  })

  // The shortcuts are a dialog over this page, which only knows what is open.
  const setOpenDesktop = useSetAtom(openDesktopAtom)
  const pressThere = useEffectEvent(press)
  const chatId = chat?.id
  const goToChat = () => {
    // The picture covers it then.
    if (full.on) full.toggle()
    chat?.show()
  }
  const showChat = useEffectEvent(goToChat)
  const viewNow = useEffectEvent(() => view.now())
  const openChat = useAtomValue(openDesktopAtom)?.chat
  const { busy: isAdding, act: add } = useWork(goToChat)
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
              seen: () => {
                const [box, picture] = [frame.current?.getBoundingClientRect(), canvas.current]
                if (!box || !picture) return undefined
                const { part, place } = seenOf(box, picture, viewNow())
                return { part, place: { ...place, x: box.x + place.x, y: box.y + place.y } }
              },
              capture: async (window) => await opened().capture(window),
            },
    }
    setOpenDesktop(own)
    return () => setOpenDesktop((now) => (now === own ? undefined : now))
  }, [active, name, system, chatId, hasWindows, setOpenDesktop])

  const tool = (label: string, icon: ReactNode, onClick: () => void, disabled = false) => (
    <Button
      variant="secondary"
      size="icon"
      className="flex-none [--control:40px]"
      aria-label={label}
      title={label}
      disabled={disabled}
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
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{beside.title}</span>
          <div className="mr-2 flex gap-1.5">{children}</div>
        </div>
      ) : (
        <TitleBar wide title={name} icon={<ComputerIcon place={place} size={24} />} onBack={onBack}>
          <div className="mr-2 flex gap-1.5 max-md:mr-1 pointer-fine:**:data-[slot=button]:[--control:32px]">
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
        <Empty
          title={isForbidden ? "macOS does not let Veynode show this screen yet" : error}
          sticker="monitor"
          state={isForbidden ? undefined : "failed"}
        >
          {/* Only the person at that computer can give them. */}
          {use && use.missing.length > 0 && <p>On {name}, open Settings, Computer use, and allow what is missing.</p>}
          <Button variant="outline" onClick={tryAgain}>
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
  const { displays = [], display: shownDisplay } = facts ?? {}
  const tools = looksActive && (
    <>
      <span className="hidden self-center px-1 text-xs whitespace-nowrap text-muted-foreground group-has-[textarea:focus]/screen:pointer-fine:block">
        {leaving} to leave
      </span>
      <SoundPanel {...sounds} name={name} field={field} inBar={full.on} />
      {displays.length > 1 && (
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
            // It may be the one that was chosen before, which was gone for a while.
            setAttempt(attempt + 1)
          }}
          className="w-auto min-w-48"
        >
          <MonitorIcon />
        </Picker>
      )}
      {chat &&
        tool(
          "Add a picture to Context",
          <CameraIcon />,
          () => {
            if (openChat?.id === chat.id) add(() => addScreen(openChat, true))
          },
          isAdding,
        )}
    </>
  )
  const shortcuts = looksActive && tool("Shortcuts", <CommandIcon />, () => navigator.openOverlay("desktop-shortcuts"))
  const clipboard =
    looksActive && tool("Clipboard", <ClipboardIcon />, () => navigator.openOverlay("desktop-clipboard"))
  const toggleFull = () => {
    full.toggle()
    // Where the keys went may be gone with the chat.
    if (active) field.current?.focus({ preventScroll: true })
  }
  // Only with a mouse: a phone gives the picture all it has already.
  const fullScreen =
    shown &&
    tool(full.on ? "Leave full screen" : "Full screen", full.on ? <MinimizeIcon /> : <MaximizeIcon />, toggleFull)
  const isComing = place.reach === "lapse" || place.reach === "reconnecting"
  const news =
    !online && !isComing
      ? (newsOf(place, true) ?? "Not connected")
      : taken
        ? "Another page took over"
        : agentUses
          ? control
            ? "The agent waits"
            : "An agent uses it"
          : yields
            ? "You only watch while the agent works"
            : undefined
  return (
    <div
      ref={root}
      // A tap on the picture is for the computer, which has the keyboard.
      data-stack-keep-keyboard=""
      // On a phone on its side the rest of the app makes room: see app.css.
      data-remote-screen={full.on ? "full" : ""}
      className={`group/screen @container-[size]/desk relative flex min-h-0 flex-1 flex-col pb-[var(--stack-inset-bottom,0px)] sideways:bg-black sideways:pb-0 ${
        full.on ? "bg-black" : ""
      }`}
    >
      <div className="sideways:hidden">
        {full.on ? (
          <>
            {notice}
            <FullScreenBar>
              {tools}
              {clipboard}
              {shortcuts}
              {fullScreen}
            </FullScreenBar>
          </>
        ) : (
          bar(
            <div className="contents pointer-coarse:hidden">
              {tools}
              {clipboard}
              {shortcuts}
              {fullScreen}
            </div>,
          )
        )}
      </div>
      <div
        ref={frame}
        className={`relative min-h-0 flex-1 overflow-clip [-webkit-touch-callout:none] select-none pointer-coarse:m-0 ${full.on ? "" : "mx-3 my-2"} ${
          // The trackpad gets the rest.
          looksActive
            ? "pointer-coarse:aspect-(--picture) pointer-coarse:w-full pointer-coarse:max-h-[calc(var(--room,100%)*0.6)] pointer-coarse:flex-initial sideways:aspect-auto sideways:max-h-none sideways:flex-1"
            : ""
        }`}
        style={{ "--picture": ratio } as CSSProperties}
      >
        <canvas
          ref={canvas}
          aria-label={`Screen of ${name}`}
          className={`size-full origin-top-left object-contain ${shown ? "" : "invisible"} ${active ? "touch-none" : ""}`}
        />
        {looksActive && <Pointer ref={pointer} shape={pointerShape} drags={drags} />}
        {looksActive && shown && <ZoomHint />}
        {looksActive && full.on && <LeaveHint keys={leaving} />}
        {/* In the picture and not outside it: iOS moves the page to where the field is. */}
        <textarea
          ref={field}
          data-takes-keys=""
          aria-label={`Keys for ${name}. ${leaving} leaves them for the buttons`}
          tabIndex={active ? 0 : -1}
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          className="pointer-events-none absolute bottom-1/2 left-1/2 size-px resize-none text-base opacity-0"
        />
        {!shown && <Spinner className="absolute inset-0 m-auto sideways:text-white" />}
        {shown && (stream === "paused" || place.reach === "reconnecting") && (
          <p className="pointer-events-none absolute inset-0 m-auto flex size-fit animate-in items-center gap-1.5 rounded-full bg-black/65 px-3 py-1 text-xs text-white fade-in">
            <Spinner /> Reconnecting
          </p>
        )}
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
              setWaits(false)
              // What they see is what they want to control, and not the display they had before the agent.
              if (yields && facts?.display !== undefined) setDisplay(facts.display)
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
      {looksActive && (
        <div className="hidden flex-none grid-cols-[1fr_auto_1fr] items-center gap-1.5 px-3 pt-2.5 pointer-coarse:grid sideways:hidden in-data-stack-keyboard:[@container_desk_(max-height:480px)]:hidden">
          <div className={GROUP}>{tools}</div>
          <ScrollStick onScroll={roll} />
          <div className={`${GROUP} justify-self-end`}>
            {clipboard}
            {tool("How to use", <CircleQuestionMarkIcon />, () => navigator.openOverlay("desktop-guide"))}
            {shortcuts}
          </div>
        </div>
      )}
      {looksActive && <TouchPad ref={setPad} drags={drags} />}
      {looksActive && (
        <TouchKeys
          system={system}
          held={held}
          onHold={hold}
          onPress={press}
          onDown={keepDown}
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
        {clipboard}
        {shortcuts}
      </div>
    </div>
  )
}

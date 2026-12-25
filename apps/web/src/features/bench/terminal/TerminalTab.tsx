import type { MainTerminal, Session } from "@veynode/protocol"
import { usePage, useStackState } from "@veynode/navigation/react"
import { Button, Notice, SelectionBar, Spinner, toast } from "@veynode/ui"
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "lucide-react"
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react"

import { Disconnected } from "../../../data/link"
import { useNode, usePlace } from "../../../data/node"
import { unsent } from "../../../data/unsent"
import { isGlobal, useAppNavigator } from "../../../navigation"
import { Empty } from "../../../shell/Page"
import { ConnectionLine } from "../../../shell/ConnectionLine"
import { newsOf } from "../../../shell/reach"
import { terminalLook } from "../../../shell/terminal-look"
import type { Terminal } from "../../../data/terminals"
import { paramOf } from "../tab-menu"
import { useTalk } from "../use-talk"
import type { Screen, Selected } from "./screen"

/** The screens there are already. One of them is there again at once, without a frame that is empty. */
const screens = new WeakMap<Terminal, Screen>()

/** Under another page it goes on for so long, so that there is a picture when that one is swiped away. */
const COVERED_MS = 1000

type TerminalTabProps = {
  session: Session
  tab: MainTerminal & { title?: string }
  /** It is in no tab: the session is this terminal. */
  main?: boolean
}

/** A shell in the session's folder. It runs on the node, and goes on when nobody looks at it. */
export function TerminalTab({ session, tab, main = false }: TerminalTabProps) {
  const navigator = useAppNavigator()
  const place = useRef<HTMLDivElement>(null)
  const [control, setControl] = useState(false)
  const [selected, setSelected] = useState<Selected>()
  const talk = useTalk()
  const [error, setError] = useState<string>()
  const at = usePlace(session.id)
  const { node: there, view } = at
  const online = view.status === "online"
  const terminal = there.terminals.get(session.id, tab.id)
  const [screen, setScreen] = useState(() => screens.get(terminal))
  // On a phone the bench covers a session that is a terminal. A page built under a pressed link is not in front either,
  // but not in the stack yet.
  const { entry, active } = usePage()
  const isCovered = useStackState().stack.includes(entry) && !active
  const isInGlobal = isGlobal(entry)
  // The other computers' look like this one's.
  const config = useNode().config.terminal
  // Before the browser moves what is scrolled in it.
  useLayoutEffect(() => screen?.themeChanged(), [screen, config])

  useLayoutEffect(() => {
    const { transition, search } = navigator.getState()
    const { kind, from } = transition
    const named = new URLSearchParams(search).get("tab")
    // The bench that is open beside the next session too is not what the person went there for. Nor is one that is
    // only there in another pane.
    const asked =
      (main || isInGlobal || kind === "initial" || from.some(({ params }) => params.sessionId === session.id)) &&
      (named === null || named === (isInGlobal ? paramOf(session.id, tab.id) : tab.id))
    let left = false
    let shown: Screen | undefined
    const show = async () => {
      const load = async () => (await import("./screen")).screenOf(terminal)
      const one = screens.get(terminal) ?? (await load())
      if (left) return
      screens.set(terminal, one)
      shown = one
      const opened = one.attach(place.current!, setControl, setSelected)
      setScreen(one)
      await opened
      if (!left && asked && wantsKeys()) one.focus()
    }
    show().catch((reason: Error) => left || setError(reason.message))
    return () => {
      left = true
      if (shown) shown.detach()
      // Left before it was there: it counts among the few that are kept, too.
      else terminal.leave()
    }
  }, [navigator, session.id, tab.id, terminal, main, isInGlobal])

  useEffect(() => {
    if (!screen || !isCovered) return
    const timer = setTimeout(() => screen.pause(), COVERED_MS)
    return () => {
      clearTimeout(timer)
      screen.resume()
    }
  }, [screen, isCovered])

  const restart = () =>
    void terminal.restart().then(
      () => screen?.focus(),
      // Without a connection the button is there again with the next one.
      (reason: Error) => reason instanceof Disconnected || setError(reason.message),
    )

  const add = (from: Screen) => {
    unsent.addSelection(session.id, { title: tab.title ?? "Terminal", text: from.selectedText })
    from.deselect()
    talk.show()
  }

  if (error !== undefined) return <Empty title={error} />
  return (
    <div
      data-slot="shell"
      {...terminalLook(config)}
      // A tap in it is for the terminal, which has the keyboard.
      data-stack-keep-keyboard=""
      className="[container-type:size] flex min-h-0 flex-1 flex-col pb-[var(--stack-inset-bottom,0px)]"
    >
      <div ref={place} data-takes-keys="" className="relative min-h-0 flex-1 overflow-clip">
        {!screen && <Spinner className="absolute inset-0 m-auto" />}
        {screen && selected && (
          <SelectionBar
            at={selected}
            onCopy={() => {
              if (!screen.copy()) toast.error("Could not copy")
              else if (wantsKeys()) screen.focus()
            }}
            // A session that is a terminal has nobody to tell.
            onAdd={session.agent === undefined ? undefined : () => add(screen)}
          />
        )}
      </div>
      {talk.mark}
      {tab.ended ? (
        <Notice className="mx-3 mb-2">
          <span className="min-w-0 flex-1">The shell ended right after it started</span>
          <Button size="sm" disabled={!online} onClick={restart}>
            Start again
          </Button>
        </Notice>
      ) : (
        newsOf(at) !== undefined && (
          <Notice className="mx-3 mb-2">
            <ConnectionLine place={at} />
            <span className="min-w-0 truncate text-muted-foreground">What you type now is lost</span>
          </Notice>
        )
      )}
      {screen && !tab.ended && <Keys screen={screen} control={control} />}
    </div>
  )
}

/**
 * Typing is the one thing to do here. But on a phone it would bring up the keyboard, and whoever goes through the tabs
 * with the arrow keys wants to go on.
 */
const wantsKeys = () =>
  matchMedia("(pointer: fine)").matches && !document.activeElement?.matches('[role="tab"]:focus-visible')

type Key = {
  key: string
  name: string
  label: ReactNode
  held?: { ctrlKey?: boolean; shiftKey?: boolean }
}

/** The ones used most come first: a phone shows eight, and the others as the row is scrolled. */
const KEYS: Key[] = [
  { key: "Escape", name: "Escape", label: "Esc" },
  { key: "Tab", name: "Tab", label: "Tab" },
  { key: "Control", name: "Control", label: "Ctrl" },
  { key: "c", name: "Control C", label: "^C", held: { ctrlKey: true } },
  { key: "ArrowLeft", name: "Left", label: <ArrowLeft /> },
  { key: "ArrowUp", name: "Up", label: <ArrowUp /> },
  { key: "ArrowDown", name: "Down", label: <ArrowDown /> },
  { key: "ArrowRight", name: "Right", label: <ArrowRight /> },
  // Agents change their mode with it.
  { key: "Tab", name: "Shift Tab", label: "⇧Tab", held: { shiftKey: true } },
  { key: "Paste", name: "Paste", label: "Paste" },
  { key: "/", name: "Slash", label: "/" },
  { key: "-", name: "Dash", label: "-" },
  { key: "|", name: "Pipe", label: "|" },
  { key: "~", name: "Tilde", label: "~" },
]

/** The keys a phone's keyboard does not have, or has a few taps away. */
function Keys({ screen, control }: { screen: Screen; control: boolean }) {
  const press = ({ key, held }: Key) => {
    if (key === "Control") screen.holdControl(!control)
    // Refused: the person did not tap the "Paste" that iOS asks with.
    else if (key === "Paste") screen.paste().catch(() => {})
    else screen.press(key, key.length > 1 ? key : "", held)
  }
  return (
    <div
      role="group"
      aria-label="Keys"
      // With the keyboard up Safari takes the taps on the lowest 18px of the page as well, for its address, and puts the
      // keyboard away. So it moves by less than the lines above it, which must not show through it: the keyboard's
      // controller would not leave the move to the browser then. Where that leaves a line or two, they are the terminal's.
      className="no-scrollbar [@container(max-height:6rem)]:hidden! hidden bg-(--term-bg) flex-none gap-1.5 overflow-x-auto overscroll-x-contain px-3 pt-1 pb-2 in-data-stack-keyboard:pb-5 pointer-coarse:flex"
    >
      {/* A page that did not come over HTTPS has no clipboard. */}
      {KEYS.filter(({ key }) => key !== "Paste" || isSecureContext).map((one) => {
        const held = one.key === "Control" ? control : undefined
        return (
          <Button
            key={one.name}
            variant={held ? "default" : "secondary"}
            className="min-w-10 grow px-2 [--control:40px]"
            aria-label={one.name}
            aria-pressed={held}
            // The terminal keeps the keyboard. Not on pointerdown: then WebKit has no click after a touch.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => press(one)}
          >
            {one.label}
          </Button>
        )
      })}
    </div>
  )
}

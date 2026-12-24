import type { DesktopSystem } from "@veynode/protocol"
import { Keycap } from "@veynode/ui"
import { useAtomValue } from "jotai"
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, CornerDownLeft, Delete, KeyboardIcon } from "lucide-react"
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react"

import { pressKeys, recentShortcutsAtom } from "./shortcuts"

type Key = { code: string; name: string; label: ReactNode; holds?: true }

/** The keys a phone's keyboard does not have, written as on Apple's. Those that `holds` are for the next key or click. */
const keysOf = (system: DesktopSystem): Key[] => [
  { code: "Escape", name: "Escape", label: "esc" },
  { code: "Tab", name: "Tab", label: "tab" },
  ...(system === "mac"
    ? [
        { code: "MetaLeft", name: "Command", label: "⌘", holds: true as const },
        { code: "ShiftLeft", name: "Shift", label: "⇧", holds: true as const },
        { code: "ControlLeft", name: "Control", label: "⌃", holds: true as const },
        { code: "AltLeft", name: "Option", label: "⌥", holds: true as const },
      ]
    : [
        { code: "ControlLeft", name: "Control", label: "ctrl", holds: true as const },
        { code: "ShiftLeft", name: "Shift", label: "shift", holds: true as const },
        { code: "AltLeft", name: "Alt", label: "alt", holds: true as const },
        system === "windows"
          ? { code: "MetaLeft", name: "Windows", label: "win", holds: true as const }
          : { code: "MetaLeft", name: "Super", label: "super", holds: true as const },
      ]),
  { code: "ArrowLeft", name: "Left", label: <ArrowLeft /> },
  { code: "ArrowUp", name: "Up", label: <ArrowUp /> },
  { code: "ArrowDown", name: "Down", label: <ArrowDown /> },
  { code: "ArrowRight", name: "Right", label: <ArrowRight /> },
  { code: "Enter", name: "Return", label: <CornerDownLeft /> },
  { code: "Backspace", name: "Backspace", label: <Delete /> },
]

type TouchKeysProps = {
  system: DesktopSystem
  held: readonly string[]
  onHold: (code: string) => void
  onPress: (codes: readonly string[]) => void
  onKeyboard: () => void
}

/** A row under the picture, or a column beside it on a phone on its side. After the keys come the last shortcuts. */
export function TouchKeys({ system, held, onHold, onPress, onKeyboard }: TouchKeysProps) {
  const recent = useAtomValue(recentShortcutsAtom)
  const strip = useRef<HTMLDivElement>(null)
  /** Whether there are more keys on each side: there the row fades. */
  const [more, setMore] = useState({ before: false, after: true })
  const look = () => {
    const el = strip.current
    if (!el) return
    const gone = el.scrollLeft + el.scrollTop
    const before = gone > 1
    const after = gone < el.scrollWidth - el.clientWidth + el.scrollHeight - el.clientHeight - 1
    setMore((was) => (was.before === before && was.after === after ? was : { before, after }))
  }
  useEffect(() => {
    const el = strip.current
    if (!el) return
    const observer = new ResizeObserver(look)
    observer.observe(el)
    return () => observer.disconnect()
  }, [recent])
  return (
    <div
      role="group"
      aria-label="Keys"
      // With the keyboard up, Safari takes the taps on the lowest 18px of the page as well.
      className="hidden flex-none gap-2 px-3 pt-3 pb-2 in-data-stack-keyboard:pb-5 pointer-coarse:flex sideways:absolute sideways:top-3 sideways:right-[calc(var(--stack-inset-right,0px)+12px)] sideways:bottom-3 sideways:flex-col sideways:items-end sideways:justify-end sideways:p-0"
    >
      <div
        ref={strip}
        onScroll={look}
        className="no-scrollbar flex min-h-0 min-w-0 flex-1 gap-2 overflow-x-auto overscroll-contain [mask-image:linear-gradient(to_right,var(--before),black_24px,black_calc(100%-24px),var(--after))] p-px pb-[3px] sideways:flex-none sideways:shrink sideways:flex-col sideways:overflow-x-hidden sideways:overflow-y-auto sideways:[mask-image:linear-gradient(to_bottom,var(--before),black_24px,black_calc(100%-24px),var(--after))]"
        style={
          {
            "--before": more.before ? "transparent" : "black",
            "--after": more.after ? "transparent" : "black",
          } as CSSProperties
        }
      >
        {keysOf(system).map(({ code, name, label, holds }) => (
          <Keycap
            key={code}
            held={held.includes(code)}
            className="sideways:w-12"
            aria-label={name}
            aria-pressed={holds && held.includes(code)}
            // The field keeps the keyboard. Not on pointerdown: then WebKit has no click after a touch.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => (holds ? onHold(code) : onPress([code]))}
          >
            {label}
          </Keycap>
        ))}
        {recent.map(({ name, [system]: keys }) =>
          keys === undefined ? undefined : (
            <Keycap
              key={name}
              className="px-3 sideways:hidden"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pressKeys(keys, onPress)}
            >
              {name}
            </Keycap>
          ),
        )}
      </div>
      <Keycap
        className="mt-px mr-px px-0 sideways:w-12"
        aria-label="Keyboard"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onKeyboard}
      >
        <KeyboardIcon />
      </Keycap>
    </div>
  )
}

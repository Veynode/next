import { atom, useAtomValue, useSetAtom } from "jotai"
import { useEffect, useEffectEvent } from "react"

import { windowBridge } from "../data/web"
import { useAppNavigator } from "../navigation"
import { stayThere } from "./keys-free"
import { type Deed, deedOf, isMac } from "./shortcuts"

type StepTabs = (by: 1 | -1) => void

/** Of the page that shows tabs now. */
const stepTabsAtom = atom<{ step: StepTabs } | undefined>(undefined)

/** The keys for the next and the previous tab are for these, while they are shown. */
export function useTabSteps(ids: string[], front: string | undefined, isShown: boolean, select: (id: string) => void) {
  const set = useSetAtom(stepTabsAtom)
  const step = useEffectEvent((by: 1 | -1) => {
    const next = ids[(ids.indexOf(front ?? "") + by + ids.length) % ids.length]
    if (next === undefined || next === front) return
    // As with the arrow keys, the focus is on the tab, but whoever writes in the chat goes on with that.
    const at = document.activeElement
    if (!at || at === document.body || at.closest("[data-pane]"))
      document.querySelector<HTMLElement>(`[role="tab"][data-tab="${CSS.escape(next)}"]`)?.focus({ focusVisible: true })
    // A terminal would take it, and the next press with it.
    stayThere()
    select(next)
  })
  useEffect(() => {
    if (!isShown) return
    const own = { step: (by: 1 | -1) => step(by) }
    set(own)
    return () => set((now) => (now === own ? undefined : now))
  }, [isShown, set])
}

/** A terminal, a remote screen or a web page has all keys while it has the focus. */
const isTheirs = (at: EventTarget | null) =>
  at instanceof Element && at.closest("[data-takes-keys], iframe, webview") !== null

const isField = (at: EventTarget | null) =>
  at instanceof Element && at.closest("input, textarea, select, [contenteditable]") !== null

/** Hears the shortcuts, from the keyboard and from the menu of the window. In one place of the app. */
export function useShortcuts(
  deeds: Record<Exclude<Deed, "next-tab" | "previous-tab" | "search" | "shortcuts">, () => void>,
) {
  const navigator = useAppNavigator()
  const tabs = useAtomValue(stepTabsAtom)
  const act = useEffectEvent((deed: Deed) => {
    const isCovered = navigator.getState().overlays.length > 0
    // What leads to another page closes what lies over this one.
    if (deed === "new-chat" || deed === "next-waiting") deeds[deed]()
    else if (isCovered) return
    else if (deed === "shortcuts" || deed === "search") navigator.openOverlay(deed)
    else if (deed === "sidebar") deeds.sidebar()
    else tabs?.step(deed === "next-tab" ? 1 : -1)
  })
  useEffect(() => {
    const bridge = windowBridge()
    const key = (e: KeyboardEvent) => {
      // 229: a key for the input method, which Safari reports when it has ended.
      if (e.defaultPrevented || e.repeat || e.isComposing || e.keyCode === 229 || isTheirs(e.target)) return
      const deed = deedOf(e, isMac(), bridge !== undefined)
      if (deed === undefined || (e.key === "?" && isField(e.target))) return
      e.preventDefault()
      act(deed)
    }
    window.addEventListener("keydown", key)
    const unlisten = bridge?.listen((said) => {
      if ("command" in said && said.command !== "reload" && said.command !== "address") act(said.command)
    })
    return () => {
      window.removeEventListener("keydown", key)
      unlisten?.()
    }
  }, [])
}

import { ACCENTS, type Appearance, THEMES } from "@veynode/protocol"
import { useMediaQuery } from "@veynode/ui"
import { getDefaultStore, useAtomValue } from "jotai"

import { windowBridge } from "../data/web"
import { oneOf, savedAtom, savedKey } from "./use-saved"

export type Theme = (typeof THEMES)[number]
export const themeAtom = savedAtom<Theme>("theme", oneOf(THEMES), true)

/** Their colours are in theme.css of @veynode/ui. */
export const accents = ACCENTS
export type Accent = (typeof accents)[number]
export const accentAtom = savedAtom<Accent>("accent", oneOf(accents), true)

/** `--paper-color` in paper.css of @veynode/ui, for what the system draws around the page of an installed app. */
export const PAPER = { light: "#f2f2f3", dark: "#0c0c0e" }

/** What an agent chose for the person. Its computer may know others than this page. */
export function setAppearance({ theme, color }: Appearance): void {
  const store = getDefaultStore()
  if (theme && THEMES.includes(theme)) store.set(themeAtom, theme)
  if (color && accents.includes(color)) store.set(accentAtom, color)
}

const SYSTEM_DARK = "(prefers-color-scheme: dark)"

/** Whether the page is dark now. */
export function useIsDark(): boolean {
  const chosen = useAtomValue(themeAtom)
  const system = useMediaQuery(SYSTEM_DARK)
  return chosen === "dark" || (chosen === "system" && system)
}

/** Runs in the head, before anything is drawn: the page as it was chosen, which `followTheme` keeps from then on. */
export const readTheme = `{const root=document.documentElement
const saved=(key)=>{try{return JSON.parse(localStorage.getItem(key))}catch{}}
const theme=saved("${savedKey("theme")}"),accent=saved("${savedKey("accent")}")
const dark=theme==="dark"||theme!=="light"&&matchMedia("${SYSTEM_DARK}").matches
root.classList.toggle("dark",dark)
if(accent)root.dataset.accent=accent
if(window.veynode?.isGlass)root.dataset.glass=""
const bar=document.createElement("meta")
bar.name="theme-color"
bar.content=dark?"${PAPER.dark}":"${PAPER.light}"
document.head.append(bar)}`

/** Keeps the page in what is chosen: when that changes, here or in another tab, and when the system does. */
export function followTheme(onChange: () => void): () => void {
  const system = matchMedia(SYSTEM_DARK)
  const { classList, dataset } = document.documentElement
  const store = getDefaultStore()
  const apply = () => {
    const chosen = store.get(themeAtom)
    const accent = store.get(accentAtom)
    windowBridge()?.setTheme(chosen)
    const dark = chosen === "dark" || (chosen === "system" && system.matches)
    if (dark === classList.contains("dark") && accent === dataset.accent) return
    classList.toggle("dark", dark)
    dataset.accent = accent
    document.querySelector("meta[name=theme-color]")?.setAttribute("content", dark ? PAPER.dark : PAPER.light)
    onChange()
  }
  apply()
  const unsubscribe = [store.sub(themeAtom, apply), store.sub(accentAtom, apply)]
  system.addEventListener("change", apply)
  return () => {
    for (const stop of unsubscribe) stop()
    system.removeEventListener("change", apply)
  }
}

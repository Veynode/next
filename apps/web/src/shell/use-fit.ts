import { useMode, useStackState } from "@veynode/navigation/react"
import { useLayoutEffect } from "react"

import { HOME, isSettingsPart, settingsPages, useAppNavigator } from "../navigation"

/**
 * Three things are elsewhere on a wide screen than on a phone: beside the list there is always a page, Overview is a
 * page and not part of the list, and Settings is a dialog over the page, not pages of its own. An address made for the other one, by a link or by a window that
 * was made wider or narrower, is changed for its own here.
 */
export function useFit() {
  const navigator = useAppNavigator()
  const wide = useMode() === "split"
  const { stack, overlays, notFound } = useStackState()
  const page = notFound ? undefined : stack.at(-1)
  const nothingOpen = wide && page?.route.slot === "list"
  // What is under one of its parts, such as another computer's screen, is a page there too.
  const settings = page?.name === "/settings" || Object.values<string | undefined>(settingsPages).includes(page?.name)
  // Neither this nor `overview` under another dialog: what is typed in that would be lost.
  const asDialog = wide && settings && overlays.length === 0
  const asPage = !wide && overlays.length === 1 && overlays[0]?.id === "settings"
  const overview = !wide && overlays.length === 0 && stack.some(({ name }) => name === "/overview") ? page : undefined
  const part = asDialog
    ? Object.keys(settingsPages).find((name) => isSettingsPart(name) && settingsPages[name] === page?.name)
    : overlays[0]?.param
  useLayoutEffect(() => {
    if (nothingOpen || asDialog) navigator.to(HOME, {}, { replace: true })
    if (asDialog) navigator.openOverlay("settings", { param: part, replace: true })
    if (asPage) navigator.to(isSettingsPart(part) ? settingsPages[part] : "/settings", {}, { replace: true })
    // The other page there is a computer's screen, which has an address under the list too.
    const computerId = overview?.params.computerId
    if (computerId !== undefined) navigator.to("/computers/$computerId", { computerId }, { replace: true })
    else if (overview) navigator.to("/", {}, { replace: true })
  }, [navigator, nothingOpen, asDialog, asPage, part, overview])
}

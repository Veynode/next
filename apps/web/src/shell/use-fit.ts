import { useMode, useStackState } from "@veynode/navigation/react"
import { useLayoutEffect } from "react"

import {
  COMPUTER_SETTINGS,
  computerOfParam,
  computerParam,
  HOME,
  isSettingsPart,
  pagesInSettings,
  settingsPages,
  useAppNavigator,
} from "../navigation"

type Movable = keyof typeof pagesInSettings
const movable = Object.keys(pagesInSettings) as Movable[]

/** The name that a page of `pagesInSettings` has on this screen. */
export function usePageHere() {
  const phone = useMode() === "stack"
  return <P extends Movable>(page: P): P | (typeof pagesInSettings)[P] => (phone ? pagesInSettings[page] : page)
}

/**
 * Four things are elsewhere on a wide screen than on a phone: beside the list there is always a page, Overview is a
 * page and not part of the list, Settings is a dialog over the page, not pages of its own, and the pages of
 * `pagesInSettings` are not in it. An address made for the other one, by a link or by a window that was made wider or
 * narrower, is changed for its own here.
 */
export function useFit() {
  const navigator = useAppNavigator()
  const wide = useMode() === "split"
  const { stack, overlays, notFound } = useStackState()
  const page = notFound ? undefined : stack.at(-1)
  const nothingOpen = wide && page?.route.slot === "list"
  const computer = page?.name === COMPUTER_SETTINGS ? page.params.computerId : undefined
  const settings =
    page?.name === "/settings" ||
    computer !== undefined ||
    Object.values<string | undefined>(settingsPages).includes(page?.name)
  // Neither this nor `overview` under another dialog: what is typed in that would be lost.
  const asDialog = wide && settings && overlays.length === 0
  const asPage = !wide && overlays.length === 1 && overlays[0]?.id === "settings"
  const overview = !wide && overlays.length === 0 && stack.some(({ name }) => name === "/overview") ? page : undefined
  const part = asDialog
    ? computer !== undefined
      ? computerParam(computer)
      : Object.keys(settingsPages).find((name) => isSettingsPart(name) && settingsPages[name] === page?.name)
    : overlays[0]?.param
  const pageHere = usePageHere()
  const own = movable.find((name) => name === page?.name || pagesInSettings[name] === page?.name)
  const movedTo =
    page && own && overlays.length === 0 && pageHere(own) !== page.name
      ? navigator.href(pageHere(own), page.params as { taskId: string })
      : undefined
  useLayoutEffect(() => {
    if (nothingOpen || asDialog) navigator.to(HOME, {}, { replace: true })
    if (asDialog) navigator.openOverlay("settings", { param: part, replace: true })
    if (asPage) {
      const computerId = computerOfParam(part)
      if (computerId !== undefined) navigator.to(COMPUTER_SETTINGS, { computerId }, { replace: true })
      else navigator.to(isSettingsPart(part) ? settingsPages[part] : "/settings", {}, { replace: true })
    }
    if (movedTo) navigator.navigate(movedTo, { replace: true, animate: false })
    if (overview) navigator.to("/", {}, { replace: true })
  }, [navigator, nothingOpen, asDialog, asPage, part, movedTo, overview])
}

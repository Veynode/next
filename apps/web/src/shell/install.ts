import { atom, getDefaultStore } from "jotai"

import { HOSTED, MOVED_TO } from "../data/hosted"
import { windowBridge } from "../data/web"
import { orElse, savedAtom } from "./use-saved"

/** What Chromium has for a page that can be installed, and no other browser. */
type InstallOffer = Event & { prompt: () => Promise<{ outcome: "accepted" | "dismissed" }> }

/** The browser's own question, as long as it can be asked: once. */
export const installOffer = atom<InstallOffer | undefined>(undefined)

/** The person has seen how it goes, or has put the card away. */
export const installOffered = savedAtom("install-offered", orElse<boolean>(false))

/** To be called with the first script: the browser says it only once, and does not wait for whoever hears it. */
export function hearInstallOffer(): void {
  const store = getDefaultStore()
  addEventListener("beforeinstallprompt", (event) => {
    // Else Chrome on Android lays a bar of its own over the foot of the page.
    event.preventDefault()
    store.set(installOffer, event as InstallOffer)
  })
  addEventListener("appinstalled", () => store.set(installOffer, undefined))
}

export type InstallWay = "ios" | "android" | "mac-safari" | "desktop"

type Browser = Pick<Navigator, "userAgent" | "maxTouchPoints">

/** An iPad says that it is a Mac, and no Mac has a touch screen. */
export const isIos = ({ userAgent, maxTouchPoints }: Browser): boolean =>
  /iPhone|iPad/.test(userAgent) || (/Mac/.test(userAgent) && maxTouchPoints > 1)

/** How this browser makes an app of a page, if it does and that app would work. */
export function wayOf(browser: Browser, isHosted: boolean): InstallWay | undefined {
  const { userAgent } = browser
  // Apple gives the app a storage of its own. On a gateway's page the person signs in there again, but a computer's own
  // page has a key from its address, which the app would not get.
  if (isIos(browser)) return isHosted ? "ios" : undefined
  if (/\bChrome\//.test(userAgent)) return /\bAndroid\b/.test(userAgent) ? "android" : "desktop"
  return isHosted && /\bMacintosh;.*\bSafari\//.test(userAgent) ? "mac-safari" : undefined
}

/** The same for the browser this is. Nothing where the page is an app already, or where Veynode is not any more. */
export function installWay(): InstallWay | undefined {
  const isApp =
    windowBridge() !== undefined ||
    (navigator as { standalone?: boolean }).standalone === true ||
    matchMedia("(display-mode: standalone)").matches
  return isApp || MOVED_TO || !isSecureContext ? undefined : wayOf(navigator, HOSTED)
}

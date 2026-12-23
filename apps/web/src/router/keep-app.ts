import { getDefaultStore } from "jotai"

import { BASE } from "../data/hosted"
import { nodes } from "../data/node"
import { unsent } from "../data/unsent"
import { uploadsAtom } from "../features/desktop/uploads"

/** An app on a phone is not loaded for days, only looked at again: so often it asks then whether there is a new build. */
const LOOK_MS = 60_000

/** What a page has that would not be there after it is loaded again. */
const wouldLose = () =>
  unsent.isAny() ||
  Object.values(getDefaultStore().get(uploadsAtom)).some((upload) => upload?.state === "sends") ||
  // An MCP App that was used, also one out of sight, a dialog, which may have words in it, and who is about to sign in.
  document.querySelector("iframe:not([data-unused]), [role=dialog], [role=alertdialog], [data-unfinished]") !== null

/** Keeps the app on this device (service-worker.ts), and the page at the newest build. */
export function keepApp(): void {
  // In development the files are other ones after every change. Without https a browser has no service worker.
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return
  const { serviceWorker } = navigator
  let isOld = false
  let lookedAt = Date.now()

  const renew = () => {
    if (isOld && !wouldLose()) location.reload()
  }

  // The first worker of all takes over a page of its own build.
  let hadWorker = serviceWorker.controller !== null
  serviceWorker.addEventListener("controllerchange", () => {
    isOld = hadWorker
    hadWorker = true
    // Else not under the person's eyes, but when they come back.
    if (document.hidden || nodes.view().places.some(({ view }) => view.status === "outdated")) renew()
  })
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return
    renew()
    if (Date.now() - lookedAt < LOOK_MS) return
    lookedAt = Date.now()
    // Without a network it stays as it is.
    void serviceWorker
      .getRegistration()
      .then((registration) => registration?.update())
      .catch(() => {})
  })

  // Only then: the page itself comes first.
  const register = () => void serviceWorker.register(`${BASE}sw.js`, { updateViaCache: "none" }).catch(() => {})
  if (document.readyState === "complete") register()
  else window.addEventListener("load", register, { once: true })
}

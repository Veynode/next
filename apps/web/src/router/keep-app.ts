import { BASE } from "../data/hosted"
import { wouldLoseDrafts } from "../data/file-drafts"
import { wouldLoseUnsent } from "../data/kept-unsent"
import { pageIsOld, setPageOld } from "../data/new-page"
import { node, nodes } from "../data/node"
import { tooOld } from "../data/nodes"
import { theRest } from "../shell/later"

/** An app on a phone is not loaded for days, only looked at again: so often it asks then whether there is a new build. */
const LOOK_MS = 60_000

/** What a page has that would not be there after it is loaded again. */
const wouldLose = () =>
  wouldLoseUnsent() ||
  wouldLoseDrafts() ||
  // An MCP App that was used, also one out of sight, a dialog, which may have words in it, and who is about to sign in.
  document.querySelector("iframe:not([data-unused]), webview, [role=dialog], [role=alertdialog], [data-unfinished]") !==
    null

/** Keeps the app on this device (service-worker.ts), and the page at the newest build. */
export function keepApp(): void {
  // In development the files are other ones after every change. Without https a browser has no service worker.
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return
  const { serviceWorker } = navigator
  let lookedAt = Date.now()

  const renew = () => {
    if (pageIsOld() && !wouldLose()) location.reload()
  }

  // The first worker of all takes over a page of its own build.
  let hadWorker = serviceWorker.controller !== null
  serviceWorker.addEventListener("controllerchange", () => {
    if (hadWorker) setPageOld()
    hadWorker = true
    // Else not under the person's eyes, but when they come back.
    if (document.hidden || nodes.view().places.some(({ view }) => view.status === "outdated")) renew()
  })
  const look = () => {
    lookedAt = Date.now()
    // Without a network it stays as it is.
    void serviceWorker
      .getRegistration()
      .then((registration) => registration?.update())
      .catch(() => {})
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return
    renew()
    if (Date.now() - lookedAt >= LOOK_MS) look()
  })
  // The page is of the computer's own version, where it comes from one.
  let version: string | undefined
  node.subscribe(() => {
    const now = node.view().update?.version
    if (now === undefined || now === version) return
    if (version !== undefined) look()
    version = now
  })
  // A gateway's page comes from none, and each of the others may be updated before it.
  let wasTooOld = false
  nodes.subscribe(() => {
    const isTooOld = nodes.view().places.some(({ view }) => tooOld(view) === "page")
    if (isTooOld && !wasTooOld) {
      // The newer build may be here already.
      renew()
      look()
    }
    wasTooOld = isTooOld
  })

  // Only then: the page itself comes first, and the worker finds the files, which it keeps too, in the browser.
  void theRest.then(() => serviceWorker.register(`${BASE}sw.js`, { updateViaCache: "none" })).catch(() => {})
}

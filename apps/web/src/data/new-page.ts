import { useSyncExternalStore } from "react"

/**
 * Loads the page anew after a script did not come. A browser does not ask for it again: Chromium not on this page, and
 * Safari not on the next one either, until something else has fetched it. Without a network the page stays as it is.
 */
export async function newPage(): Promise<never> {
  const scripts = document.querySelectorAll<HTMLLinkElement>("link[rel=modulepreload]")
  await Promise.all(Array.from(scripts, ({ href }) => fetch(href)))
  location.reload()
  return new Promise(() => {})
}

let isOld = false
const listeners = new Set<() => void>()

/** A newer build of the page is on this device: loading it anew brings that. */
export const pageIsOld = (): boolean => isOld
export function setPageOld(): void {
  isOld = true
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export const usePageIsOld = (): boolean => useSyncExternalStore(subscribe, pageIsOld, () => false)

/** What was typed is kept, and there again. */
export const loadAnew = (): void => location.reload()

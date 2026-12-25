import { usePage } from "@veynode/navigation/react"
import { Spinner } from "@veynode/ui"
import { type ComponentType, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react"

import { newPage } from "../data/new-page"
import { loadFace } from "./Lost"
import { TitleBar } from "./Page"

const loads: (() => Promise<unknown>)[] = [loadFace]

/** Only bars in the place of what is to come, or the page's own script is still on its way. */
export const isWaiting = () => document.querySelector('[data-slot="skeleton"], [data-slot="waiting-page"]') !== null

/** So long the rest waits for the first page, which may itself wait for a computer that does not answer. */
const REST_MS = 10_000

let restIsHere: () => void
/** The rest has been loaded, as far as it could be. */
export const theRest = new Promise<void>((resolve) => (restIsHere = resolve))

/**
 * Once the first page has what it shows: gets the code of all the others, so that it is there when they are opened.
 * They are a hundred files, and on a slow line what the page waits for would come after them.
 */
export async function loadTheRest(): Promise<void> {
  const latest = performance.now() + REST_MS
  do await new Promise((done) => setTimeout(done, 100))
  while (isWaiting() && performance.now() < latest)
  await Promise.allSettled(loads.map((load) => load()))
  restIsHere()
}

/**
 * A part of the app whose code is not in the first script. `waiting`: what is in its place until that is there.
 * Not `lazy` and `Suspense`: React keeps what waits for 300ms, also when the code comes sooner.
 */
export function later<P extends object>(load: () => Promise<ComponentType<P>>, waiting: ReactNode) {
  let Part: ComponentType<P> | undefined
  let loading: Promise<unknown> | undefined
  /** The person has been told, and what asks now is their "Try again". */
  let failed = false
  const start = () =>
    (loading ??= load().then(
      (loaded) => (Part = loaded),
      (error: unknown) => {
        // The next one that asks tries again.
        loading = undefined
        throw error
      },
    ))
  loads.push(start)
  return function Later(props: P) {
    const [, set] = useState(0)
    const isThere = Part !== undefined
    useEffect(() => {
      // As it was drawn: the code may have come since, for another one that waits.
      if (isThere) return
      let current = true
      const get = failed ? newPage() : start()
      get.then(
        () => current && set(1),
        (error: unknown) => {
          if (!current) return
          failed = true
          // For the boundary around the page, which has a button to try again.
          set(() => {
            throw error
          })
        },
      )
      return () => {
        current = false
      }
    }, [isThere])
    return Part ? <Part {...props} /> : waiting
  }
}

/** As a chat's page before its node is heard: see SessionPage. */
export function WaitingPage() {
  const { entry, backTo, goBack } = usePage()
  return (
    <div data-slot="waiting-page" className="flex h-full min-w-0 flex-1 flex-col bg-background">
      <TitleBar title={entry.title} onBack={backTo && goBack} />
      <div className="grid flex-1 place-items-center">
        <Spinner />
      </div>
    </div>
  )
}

/** Where the Tab key stops in it. */
const stopsIn = (dialog: Element) =>
  [...dialog.querySelectorAll<HTMLElement>("a[href], button, input, textarea, [tabindex]")].filter(
    (one) => one.tabIndex >= 0 && !one.matches(":disabled"),
  )

/**
 * In a dialog. `pages`: in one with pages of its own, which is as large as it will be. A dialog that opens with only this
 * gives the focus to its close button, so what comes gets it from there, as if it had been there at once.
 */
export function WaitingDialog({ pages = false }: { pages?: boolean }) {
  const place = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const dialog = place.current?.closest('[role="dialog"]')
    return () => {
      if (!dialog) return
      const before = stopsIn(dialog)
      // A dialog that has just opened gives the focus in the next frame, and this comes after that.
      requestAnimationFrame(() => {
        if (before.some((one) => one === document.activeElement)) stopsIn(dialog)[0]?.focus()
      })
    }
  }, [])
  return (
    <div
      ref={place}
      data-slot={pages ? "dialog-pages" : undefined}
      className={pages ? "grid place-items-center" : "mx-auto my-6"}
    >
      <Spinner />
    </div>
  )
}

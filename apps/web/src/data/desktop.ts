import type { DesktopShown, Method, Params, Results } from "@veynode/protocol"

import { Disconnected } from "./link"

type Request = <M extends Method>(method: M, params: Params<M>) => Promise<Results[M]>
type Send = (channel: number, payload: Uint8Array) => void

/** `taken`: another page has the control now. */
export type DesktopEnd = { taken: true } | { error: string }

/** What shows the desktop. */
export type DesktopViewer = {
  /** A stream begins: the first one, or the next one after a pause. */
  opened: (there: DesktopShown) => void
  hear: (message: Uint8Array) => void
  /** The stream has ended by itself, and the next one comes. */
  paused: () => void
  /** It is over. */
  closed: (end: DesktopEnd) => void
}

/** The terminals count from 1, on the same connection. */
const FIRST_CHANNEL = 0x80000000
/**
 * Before each stream that follows one that has ended by itself. By the first the computer knows if its engine is gone.
 * After the last it is over: one that cannot show its screen would be asked for ever.
 */
const WAITS_MS = [250, 1000, 2000, 4000]
/**
 * A stream that has shown the screen for so long was a good one, and the count begins anew: on a slow line each ends when
 * its pictures come 3 s late, and that may go on for as long as the person looks.
 */
const GOOD_MS = 3000

/** The screen of the node's computer, for whoever shows it. What it says is screen-relay's own. */
export class DesktopStore {
  readonly #open = new Map<number, Pick<DesktopViewer, "hear"> & { ended: (taken: boolean) => void }>()
  #lastChannel = FIRST_CHANNEL

  constructor(
    private readonly request: Request,
    private readonly sendTo: Send,
  ) {}

  /** `sound`: how this page can play it. `display`: the one the person chose. */
  open(how: Omit<Params<"desktop/open">, "channel">, viewer: DesktopViewer) {
    const channel = ++this.#lastChannel
    let next: ReturnType<typeof setTimeout> | undefined
    /** How many have ended since the last good one. */
    let ends = 0
    /** Since when this one shows something. */
    let since: number | undefined
    /** What is shown: the next stream has the same. */
    let { display } = how

    const close = () => {
      clearTimeout(next)
      this.#open.delete(channel)
      this.request("channel/close", { channel }).catch(() => {})
    }
    const end = (how: DesktopEnd) => {
      close()
      viewer.closed(how)
    }
    const goOn = (error: string) => {
      if (since !== undefined && performance.now() - since >= GOOD_MS) ends = 0
      since = undefined
      const wait = WAITS_MS[ends++]
      if (wait === undefined) return end({ error })
      viewer.paused()
      next = setTimeout(begin, wait)
    }
    const begin = () =>
      void this.request("desktop/open", { channel, ...how, display }).then(
        (there) => {
          if (!this.#open.has(channel)) return
          display = there.display ?? display
          viewer.opened(there)
        },
        (error: Error) => {
          // With the next connection the page opens it anew.
          if (!this.#open.has(channel) || error instanceof Disconnected) return
          if (ends === 0) end({ error: error.message })
          else goOn(error.message)
        },
      )
    this.#open.set(channel, {
      hear: viewer.hear,
      ended: (taken) => {
        // One that only watches has nothing to lose: the computer shows another display now.
        if (taken && how.control) return end({ taken })
        // That is no failure, however often the agent goes from one display to another.
        if (taken) ends = 0
        goOn("The screen is not shared any more")
      },
    })
    begin()
    return {
      send: (message: Uint8Array) => this.sendTo(channel, message),
      /** The first picture of a stream is there. */
      shown: () => void (since = performance.now()),
      /** Puts this into its clipboard, or gives the text that is there. */
      clipboard: (text?: string) => this.request("desktop/clipboard", { channel, text }),
      windows: () => this.request("desktop/windows", {}),
      /** A picture of one of its windows. */
      capture: (window: string) => this.request("desktop/capture", { window }),
      close,
    }
  }

  hear(channel: number, message: Uint8Array): void {
    this.#open.get(channel)?.hear(message)
  }

  ended(channel: number, taken: boolean): void {
    this.#open.get(channel)?.ended(taken)
  }
}

import type { Method, Params, Results, ScreenWindow } from "@veynode/protocol"

type Request = <M extends Method>(method: M, params: Params<M>) => Promise<Results[M]>
type Send = (channel: number, payload: Uint8Array) => void

/** What shows the desktop. */
export type DesktopViewer = {
  hear: (message: Uint8Array) => void
  /** It has ended. `taken`: another page has the control now. */
  closed: (taken: boolean) => void
  /** Where the window is that has the shape of this page. */
  window: (window: ScreenWindow | null) => void
}

/** The terminals count from 1, on the same connection. */
const FIRST_CHANNEL = 0x80000000

/** The screen of the node's computer, for whoever shows it. What it says is screen-relay's own. */
export class DesktopStore {
  readonly #viewers = new Map<number, DesktopViewer>()
  #lastChannel = FIRST_CHANNEL

  constructor(
    private readonly request: Request,
    private readonly sendTo: Send,
  ) {}

  /** `sound`: how this page can play it. `display`: the one the person chose. */
  open(how: Omit<Params<"desktop/open">, "channel">, viewer: DesktopViewer) {
    const channel = ++this.#lastChannel
    this.#viewers.set(channel, viewer)
    return {
      opened: this.request("desktop/open", { channel, ...how }),
      send: (message: Uint8Array) => this.sendTo(channel, message),
      /** Gives the window in front this shape, in px. Null: all windows as they were. */
      fit: (size: { width: number; height: number } | null) => this.request("desktop/fit", { channel, size }),
      /** Puts this into its clipboard, or gives the text that is there. */
      clipboard: (text?: string) => this.request("desktop/clipboard", { channel, text }),
      windows: () => this.request("desktop/windows", { channel }),
      /** A picture of one of its windows. */
      capture: (window: string) => this.request("desktop/capture", { channel, window }),
      close: () => {
        this.#viewers.delete(channel)
        this.request("channel/close", { channel }).catch(() => {})
      },
    }
  }

  hear(channel: number, message: Uint8Array): void {
    this.#viewers.get(channel)?.hear(message)
  }

  window(channel: number, window: ScreenWindow | null): void {
    this.#viewers.get(channel)?.window(window)
  }

  ended(channel: number, taken: boolean): void {
    this.#viewers.get(channel)?.closed(taken)
  }
}

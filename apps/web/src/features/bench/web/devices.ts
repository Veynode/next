import { isLocalAddress, type WebDevice, type WebWants } from "@veynode/protocol"
import { toast } from "@veynode/ui"

import { openCamera } from "./camera"
import { type Lent, LENT, type Wanted } from "./lend"

/** A site wants them of the person. */
export type Wants = Pick<WebWants, "site" | "devices">
type Waiting = Wants & {
  /** The document that asks. Of a page in this window that is not known. */
  from?: number
  answer: (allowed: boolean, lasts: boolean) => Promise<void>
}
/** One that is open here, or will be again once the page is watched. */
type Use = {
  /** The documents that have it, each with the site it is of: see `allowed`. */
  by: Map<number, string>
  camera: MediaTrackConstraints
  onWay: number
  stop?: (() => void) | undefined
}

/** What is on its way to the page and has not arrived. What would come later than that is not sent at all. */
const MOST_ON_WAY = { microphone: 50, camera: 10 }
/** What the person has allowed a site, for as long as the app is open. */
const allowed = new Map<string, Set<WebDevice>>()

type Page = {
  ask: <T = object>(method: string, params?: object) => Promise<T>
  /** An address on that computer is another one for each session. */
  scope: () => string
  changed: () => void
}

/**
 * The microphone and the camera of this device, for the page of a tab. A page that runs elsewhere gets here what they
 * hear and see (lend.ts), while it is watched. One in this window has them itself, once the window hears that it may.
 */
export class Devices {
  readonly #page: Page
  #waiting: Waiting[] = []
  readonly #uses = new Map<WebDevice, Use>()
  #isWatched = false

  constructor(page: Page) {
    this.#page = page
  }

  /** What the person is to say something to now. */
  get wants(): Wants | undefined {
    return this.#waiting[0]
  }
  get used(): readonly WebDevice[] {
    return [...this.#uses.keys()]
  }

  /** What a page says for itself: see lend.ts. */
  async asked(from: number, payload: string): Promise<void> {
    const wanted = JSON.parse(payload) as Wanted
    if ("over" in wanted) return this.#leave(wanted.over, from)
    if ("has" in wanted) {
      this.#useOf(wanted.has).by.set(from, this.#keyOf(await this.#siteOf(from)))
      return this.#page.changed()
    }
    const { want, camera } = wanted
    const devices = (["microphone", "camera"] as const).filter((device) => wanted.devices.includes(device))
    const site = await this.#siteOf(from)
    const answer = async (isAllowed: boolean, lasts: boolean) => {
      if (isAllowed) await this.#open(devices, from, this.#keyOf(site), camera)
      await this.#call(from, "answer", [want, isAllowed, lasts]).catch(() => this.left(from))
    }
    if (!site.startsWith("https://") && !isLocalAddress(site)) return answer(false, true)
    this.#ask({ site, devices, from, answer })
  }

  /** The same of a page in this window. */
  askedHere({ id, site, devices }: WebWants): void {
    const answer = async (isAllowed: boolean, lasts: boolean) => {
      const { refused } = await this.#page.ask<{ refused?: WebDevice }>("Veynode.allow", {
        id,
        allowed: isAllowed,
        lasts,
      })
      if (refused)
        throw new Error(`macOS does not let Veynode use the ${refused}: see Privacy & Security in its settings`)
    }
    this.#ask({ site, devices, answer })
  }

  /** The page may say anything of itself, but of `location` it can change nothing. */
  async #siteOf(from: number): Promise<string> {
    const { result } = await this.#page.ask<{ result: { value?: string } }>("Runtime.evaluate", {
      ...{ expression: "location.origin", contextId: from, returnByValue: true },
    })
    return result.value ?? ""
  }
  #useOf(device: WebDevice, camera = {}): Use {
    const use = this.#uses.get(device) ?? { by: new Map(), camera, onWay: 0 }
    this.#uses.set(device, use)
    return use
  }
  #keyOf(site: string): string {
    return isLocalAddress(site) ? `${this.#page.scope()} ${site}` : site
  }
  #ask(waiting: Waiting): void {
    const known = allowed.get(this.#keyOf(waiting.site))
    if (waiting.devices.every((device) => known?.has(device))) return void this.#answer(waiting, true)
    this.#waiting.push(waiting)
    this.#page.changed()
  }

  /** Undefined: the person says neither, and is asked again when the page wants it again. */
  decide(isAllowed: boolean | undefined): void {
    const waiting = this.#waiting.shift()
    if (!waiting) return
    if (isAllowed) {
      const key = this.#keyOf(waiting.site)
      allowed.set(key, new Set([...(allowed.get(key) ?? []), ...waiting.devices]))
    }
    void this.#answer(waiting, isAllowed)
    this.#page.changed()
  }
  async #answer({ devices, answer }: Waiting, isAllowed: boolean | undefined): Promise<void> {
    try {
      await answer(isAllowed === true, isAllowed !== undefined)
    } catch (error) {
      // The page can be another one by then.
      if (!isAllowed) return
      const { name, message } = error as Error
      const which = devices.join(" and the ")
      if (name === "NotAllowedError") toast.error(`This browser does not let Veynode use the ${which}`)
      else toast.error(`The ${which} could not be used`, { detail: message })
      await answer(false, false).catch(() => {})
    }
    this.#page.changed()
  }

  async #open(devices: WebDevice[], from: number, key: string, camera: MediaTrackConstraints): Promise<void> {
    if (!("mediaDevices" in navigator)) throw new Error("Veynode itself has to be open with https for that")
    // One question of the browser's for both, and not one after the other.
    const isFirst = this.#isWatched && devices.length > 1 && !devices.some((device) => this.#uses.has(device))
    const first = isFirst ? await navigator.mediaDevices.getUserMedia({ audio: true, video: true }) : undefined
    try {
      for (const device of devices) {
        const use = this.#useOf(device, camera)
        use.by.set(from, key)
        if (device === "camera" && JSON.stringify(use.camera) !== JSON.stringify(camera)) {
          // It may be the other side of the phone that it wants now.
          use.camera = camera
          use.stop?.()
          use.stop = undefined
        }
        await this.#start(device, use)
      }
    } catch (error) {
      for (const device of devices) this.#leave(device, from)
      throw error
    } finally {
      for (const track of first?.getTracks() ?? []) track.stop()
    }
  }

  async #start(device: WebDevice, use: Use): Promise<void> {
    if (use.stop || !this.#isWatched) return
    const ended = () => this.#end(device)
    const isOn = () => this.#uses.get(device) === use && this.#isWatched
    const opened =
      device === "microphone"
        ? // Not with the first script of the app: few pages want one.
          import("../../../shell/sound/player").then(({ openMicrophone }) =>
            openMicrophone("", (pcm) => this.#send(use, device, [pcm.toBase64()]), ended),
          )
        : openCamera(use.camera, {
            hasRoom: () => use.onWay < MOST_ON_WAY.camera,
            see: ({ bytes, isKey }) => this.#send(use, device, [bytes.toBase64(), isKey]),
            ended,
          })
    // Whoever comes meanwhile does not open it twice, and it can be over before it is open.
    let isOver = false
    let close: (() => void) | undefined
    use.stop = () => {
      isOver = true
      close?.()
    }
    try {
      close = await opened
    } catch (error) {
      if (isOver) return
      use.stop = undefined
      throw error
    }
    if (isOver || !isOn()) close()
  }

  #send(use: Use, device: WebDevice, given: unknown[]): void {
    if (use.onWay >= MOST_ON_WAY[device]) return
    for (const from of use.by.keys()) {
      use.onWay++
      this.#call(from, device === "microphone" ? "hear" : "see", given)
        .catch(() => this.#leave(device, from))
        .finally(() => use.onWay--)
    }
  }
  #call(from: number, what: keyof Lent, given: unknown[]): Promise<object> {
    return this.#page.ask("Runtime.callFunctionOn", {
      functionDeclaration: "function (lent, what, ...given) { globalThis[lent]?.[what](...given) }",
      executionContextId: from,
      arguments: [LENT, what, ...given].map((value) => ({ value })),
      silent: true,
    })
  }

  /** That document has no use for it any more. */
  #leave(device: WebDevice, from: number): void {
    const use = this.#uses.get(device)
    if (!use?.by.delete(from) || use.by.size > 0) return
    this.#uses.delete(device)
    use.stop?.()
    this.#page.changed()
  }
  /** A document is gone, and with it what it wanted. */
  left(from: number): void {
    for (const device of [...this.#uses.keys()]) this.#leave(device, from)
    this.#drop((one) => one.from === from)
  }
  #drop(isOver: (one: Waiting) => boolean): void {
    this.#waiting = this.#waiting.filter((one) => !isOver(one))
    this.#page.changed()
  }
  /** The page is another one now. */
  leftAll(): void {
    for (const use of this.#uses.values()) use.stop?.()
    this.#uses.clear()
    this.#drop(() => true)
  }

  /** It was unplugged, or something else on this device has taken it: for the page it is the same. */
  #end(device: WebDevice, isTakenBack = false): void {
    const use = this.#uses.get(device)
    this.#uses.delete(device)
    use?.stop?.()
    for (const from of use?.by.keys() ?? []) this.#call(from, "end", [device, isTakenBack]).catch(() => {})
    this.#page.changed()
  }
  /** The person takes back what they have allowed. */
  stop(): void {
    for (const { by } of this.#uses.values()) for (const key of by.values()) allowed.delete(key)
    for (const device of [...this.#uses.keys()]) this.#end(device, true)
  }

  /** Nothing is heard or seen here for a page that nobody looks at. It goes on, silent, until somebody does again. */
  watch(isWatched: boolean): void {
    if (this.#isWatched === isWatched) return
    this.#isWatched = isWatched
    for (const [device, use] of this.#uses) {
      if (isWatched) void this.#start(device, use).catch(() => this.#end(device))
      else {
        use.stop?.()
        use.stop = undefined
      }
    }
  }
}

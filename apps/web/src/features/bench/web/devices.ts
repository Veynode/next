import { isLocalAddress, LENT, type WebDevice, type WebWants } from "@veynode/protocol"
import { toast } from "@veynode/ui"

import { openCamera, wish } from "./camera"
import type { Lendable, Lent, Place, Wanted } from "./lend"

/** A site wants them of the person. `id`: each question has another one. */
export type Wants = Pick<WebWants, "id" | "site"> & { devices: Lendable[] }
type Waiting = Wants & {
  /** The document that asks. Of a page in this window that is not known. */
  from?: number
  answer: (allowed: boolean, lasts: Lendable[]) => Promise<void>
}
/** One that is open here, or will be again once the page is watched. */
type Use = {
  /** The documents that have it, each with the site it is of: see `allowed`. */
  by: Map<number, string>
  camera: MediaTrackConstraints
  onWay: number
  /** Both from when it begins to open: whoever comes meanwhile waits for the same. */
  opened?: Promise<void> | undefined
  stop?: (() => void) | undefined
}

const DEVICES = ["microphone", "camera"] as const
/** What is on its way to the page and has not arrived. What would come later than that is not sent at all. */
const MOST_ON_WAY = { microphone: 50, camera: 10 }
/** What the person has allowed a site, for as long as the app is open. */
const allowed = new Map<string, Set<Lendable>>()
let count = 0

type Page = {
  ask: <T = object>(method: string, params?: object) => Promise<T>
  /** It is in this window. */
  isHere: () => boolean
  /** An address on that computer is another one for each session. */
  scope: () => string
  changed: () => void
}

/** How they are opened on this device. */
type Opens = {
  /** One question of the browser's for both, and not one after the other. */
  askForBoth: (camera: MediaTrackConstraints) => Promise<void>
  /** Resolves to what closes it. `hear` gets what `hear` or `see` of the page is called with. */
  open: (
    device: WebDevice,
    camera: MediaTrackConstraints,
    on: { hasRoom: () => boolean; hear: (given: unknown[]) => void; ended: () => void },
  ) => Promise<() => void>
  /** Where this device is, or the code of why that is not known. */
  locate: (options: PositionOptions) => Promise<Place | number>
}
/** Not with the first script of the app: few pages want a microphone. */
const player = () => import("../../../shell/sound/player")
const OPENS: Opens = {
  askForBoth: async (camera) => (await player()).askForAudioDevices(wish(camera)),
  open: async (device, camera, { hasRoom, hear, ended }) =>
    device === "microphone"
      ? (await player()).openMicrophone("", (pcm) => hear([pcm.toBase64()]), ended)
      : openCamera(camera, { hasRoom, see: ({ bytes, isKey }) => hear([bytes.toBase64(), isKey]), ended }),
  locate: (options) =>
    new Promise((resolve) =>
      navigator.geolocation.getCurrentPosition(
        ({ coords, timestamp }) => {
          const { latitude, longitude, accuracy, altitude, altitudeAccuracy, heading, speed } = coords
          resolve({ coords: { latitude, longitude, accuracy, altitude, altitudeAccuracy, heading, speed }, timestamp })
        },
        ({ code }) => resolve(code),
        options,
      ),
    ),
}

/**
 * The microphone and the camera of this device, and where it is, for the page of a tab. A page that runs elsewhere gets here what they
 * hear and see (lend.ts), while it is watched. One in this window has them itself, once the window hears that it may.
 */
export class Devices {
  readonly #page: Page
  readonly #opens: Opens
  #waiting: Waiting[] = []
  readonly #uses = new Map<WebDevice, Use>()
  /** The documents that want to hear again and again where the person is, each with its site. */
  readonly #follows = new Map<number, string>()
  #isWatched = false
  /** Another number with each page: the browser may call a document of the next one as it did one of the last. */
  #era = 0
  /** Another number each time the person takes back what they have allowed. */
  #stops = 0

  constructor(page: Page, opens = OPENS) {
    this.#page = page
    this.#opens = opens
  }

  /** What the person is to say something to now. */
  get wants(): Wants | undefined {
    return this.#waiting[0]
  }
  get used(): readonly Lendable[] {
    return [...this.#uses.keys(), ...(this.#follows.size > 0 ? (["location"] as const) : [])]
  }

  /** What a page says for itself: see lend.ts. It may also be made up. */
  async asked(from: number, payload: string): Promise<void> {
    const wanted = JSON.parse(payload) as Wanted
    if ("over" in wanted) return this.#leave(wanted.over, from)
    if ("where" in wanted) return this.#isAskedWhere(from, wanted)
    // Only a page in this window gets them without this, and only from there it is told.
    if ("has" in wanted !== this.#page.isHere()) return
    if ("has" in wanted) return this.#has(from, wanted.has)
    const { want, camera } = wanted
    const era = this.#era
    const devices = DEVICES.filter((device) => wanted.devices.includes(device))
    const site = await this.#siteOf(from)
    if (era !== this.#era) return
    const answer = async (isAllowed: boolean, lasts: Lendable[]) => {
      const has = isAllowed && (await this.#open(devices, from, this.#keyOf(site), camera))
      const given = [want, has, has === isAllowed ? lasts : []]
      if (era === this.#era) await this.#call(from, "answer", given).catch(() => this.left(from))
    }
    if (!site.startsWith("https://") && !isLocalAddress(site)) return answer(false, devices)
    this.#ask({ id: ++count, site, devices, from, answer })
  }
  async #isAskedWhere(from: number, { where, follows, options }: Extract<Wanted, { where: number }>): Promise<void> {
    const [era, stops] = [this.#era, this.#stops]
    const site = await this.#siteOf(from)
    if (era !== this.#era) return
    const answer = async (isAllowed: boolean, lasts: Lendable[]) => {
      const given = isAllowed ? await this.#opens.locate(options) : 1
      if (era !== this.#era || (isAllowed && stops !== this.#stops)) return
      // This browser says no, and not the person.
      const isBarred = isAllowed && given === 1
      if (follows && given !== 1) {
        this.#follows.set(from, this.#keyOf(site))
        this.#page.changed()
      }
      await this.#call(from, "place", [where, given, lasts.length > 0 && !isBarred]).catch(() => this.left(from))
      if (isBarred) toast.error("This browser does not let Veynode use the location")
    }
    if (!site.startsWith("https://") && !isLocalAddress(site)) return answer(false, ["location"])
    this.#ask({ id: ++count, site, devices: ["location"], from, answer })
  }
  async #has(from: number, device: WebDevice): Promise<void> {
    if (!DEVICES.includes(device)) return
    const { by } = this.#useOf(device)
    // At once: it can have no use for it any more before its site is known.
    by.set(from, "")
    this.#page.changed()
    const key = this.#keyOf(await this.#siteOf(from))
    if (by.has(from)) by.set(from, key)
  }

  /** A page in this window wants them. */
  askedHere({ id, site, devices }: WebWants): void {
    const answer = async (isAllowed: boolean, lasts: Lendable[]) => {
      const { refused } = await this.#page.ask<{ refused?: WebDevice }>("Veynode.allow", {
        id,
        allowed: isAllowed,
        lasts,
      })
      if (refused)
        throw new Error(`macOS does not let Veynode use the ${refused}: see Privacy & Security in its settings`)
    }
    this.#ask({ id: ++count, site, devices, answer })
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

  /**
   * What the person says to `wants`, unless that is not the question any more. Undefined: neither, and they are asked
   * again when the page wants it again.
   */
  decide(wants: Wants, isAllowed: boolean | undefined): void {
    if (this.#waiting[0] !== wants) return
    const key = this.#keyOf(wants.site)
    if (isAllowed) allowed.set(key, new Set([...(allowed.get(key) ?? []), ...wants.devices]))
    const about = isAllowed ? allowed.get(key) : new Set(wants.devices)
    // A page may ask the same more than once before it has its answer.
    const isAnswered = ({ site, devices }: Waiting) =>
      this.#keyOf(site) === key && devices.every((device) => about?.has(device))
    const answered = this.#waiting.filter(isAnswered)
    this.#drop(isAnswered)
    for (const one of answered) void this.#answer(one, isAllowed)
  }
  async #answer({ site, devices, answer }: Waiting, isAllowed: boolean | undefined): Promise<void> {
    const known = allowed.get(this.#keyOf(site))
    // Who wants no camera in a call that hears them already goes on being heard.
    const others = devices.filter((device) => !known?.has(device))
    const blocked = others.length > 0 ? others : devices
    try {
      await answer(isAllowed === true, isAllowed === undefined ? [] : isAllowed ? devices : blocked)
    } catch (error) {
      // The page can be another one by then.
      if (!isAllowed) return
      const { name, message } = error as Error
      const which = devices.join(" and the ")
      if (name === "NotAllowedError") toast.error(`This browser does not let Veynode use the ${which}`)
      else toast.error(`The ${which} could not be used`, { detail: message })
      await answer(false, []).catch(() => {})
    }
    this.#page.changed()
  }

  /** Whether the page has them then: the person can have taken them back meanwhile. */
  async #open(devices: WebDevice[], from: number, key: string, camera: MediaTrackConstraints): Promise<boolean> {
    if (!("mediaDevices" in navigator)) throw new Error("Veynode itself has to be open with https for that")
    const [era, stops] = [this.#era, this.#stops]
    const isOver = () => era !== this.#era || stops !== this.#stops
    const added: WebDevice[] = []
    try {
      if (this.#isWatched && devices.length > 1 && !devices.some((device) => this.#uses.has(device)))
        await this.#opens.askForBoth(camera)
      for (const device of devices) {
        if (isOver()) return false
        const use = this.#useOf(device, camera)
        if (!use.by.has(from)) added.push(device)
        use.by.set(from, key)
        if (device === "camera" && JSON.stringify(use.camera) !== JSON.stringify(camera)) {
          // It may be the other side of the phone that it wants now.
          use.camera = camera
          close(use)
        }
        await this.#start(device, use)
      }
    } catch (error) {
      if (isOver()) return false
      for (const device of added) this.#leave(device, from)
      // It was closed to be opened anew for this one.
      for (const device of devices) if (this.#isWatched && !this.#uses.get(device)?.stop) this.#end(device)
      throw error
    }
    const has = (device: WebDevice) => {
      const use = this.#uses.get(device)
      return use?.by.has(from) && (!this.#isWatched || use.opened)
    }
    return !isOver() && devices.every(has)
  }

  async #start(device: WebDevice, use: Use): Promise<void> {
    if (this.#isWatched) await (use.opened ??= this.#begin(device, use))
  }
  async #begin(device: WebDevice, use: Use): Promise<void> {
    // It can be over before it is open.
    let isOver = false
    let end: (() => void) | undefined
    use.stop = () => {
      isOver = true
      end?.()
    }
    try {
      end = await this.#opens.open(device, use.camera, {
        hasRoom: () => use.onWay < MOST_ON_WAY[device],
        hear: (given) => this.#send(use, device, given),
        ended: () => isOver || this.#end(device),
      })
    } catch (error) {
      if (isOver) return use.opened
      use.opened = use.stop = undefined
      throw error
    }
    if (!isOver) return
    end()
    // Who has waited for this one waits for the one that is opened in its place.
    return use.opened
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
  #leave(device: Lendable, from: number): void {
    if (device === "location") {
      if (this.#follows.delete(from)) this.#page.changed()
      return
    }
    const use = this.#uses.get(device)
    if (!use?.by.delete(from) || use.by.size > 0) return
    this.#uses.delete(device)
    close(use)
    this.#page.changed()
  }
  /** A document is gone, and with it what it wanted. */
  left(from: number): void {
    for (const device of this.used) this.#leave(device, from)
    this.#drop((one) => one.from === from)
  }
  #drop(isOver: (one: Waiting) => boolean): void {
    this.#waiting = this.#waiting.filter((one) => !isOver(one))
    this.#page.changed()
  }
  /** The page is another one now. */
  leftAll(): void {
    this.#era++
    for (const use of this.#uses.values()) close(use)
    this.#uses.clear()
    this.#follows.clear()
    this.#drop(() => true)
  }

  /** It was unplugged, or something else on this device has taken it: for the page it is the same. */
  #end(device: WebDevice, isTakenBack = false): void {
    const use = this.#uses.get(device)
    if (!use) return
    this.#uses.delete(device)
    close(use)
    for (const from of use.by.keys()) this.#call(from, "end", [device, isTakenBack]).catch(() => {})
    this.#page.changed()
  }
  /** The person takes back what they have allowed. */
  stop(): void {
    this.#stops++
    for (const { by } of this.#uses.values()) for (const key of by.values()) allowed.delete(key)
    for (const key of this.#follows.values()) allowed.delete(key)
    for (const device of this.#uses.keys()) this.#end(device, true)
    for (const from of this.#follows.keys()) this.#call(from, "end", ["location", true]).catch(() => {})
    this.#follows.clear()
    this.#page.changed()
  }

  /** Nothing is heard or seen here for a page that nobody looks at. It goes on, silent, until somebody does again. */
  watch(isWatched: boolean): void {
    if (this.#isWatched === isWatched) return
    this.#isWatched = isWatched
    for (const [device, use] of this.#uses)
      if (isWatched) void this.#start(device, use).catch(() => this.#end(device))
      else close(use)
  }
}

function close(use: Use): void {
  use.stop?.()
  use.opened = use.stop = undefined
}

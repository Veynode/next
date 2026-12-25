import {
  addressOf,
  HAS_WORK,
  isLocalAddress,
  isSmallWindow,
  LENT,
  MOST_ADDRESS,
  MOST_PAGE_FILE,
  PAGE_FILES,
  PAGE_RESTS_MS,
  phoneAgent,
  tabOf,
  WEB,
  type WebListen,
  type WebLogin,
  type WebPointer,
  type WebPopup,
  type WebDownload,
  type WebShow,
  type WebWants,
  type WindowBridge,
} from "@veynode/protocol"
import {
  type ConsoleLine,
  cut,
  lineOf,
  MOST_TEXT,
  print,
  type ReadEvent,
  type RemoteValue,
} from "@veynode/protocol/printed"
import { keepFile, toast } from "@veynode/ui"

import type { NodeStore } from "../../../data/node"
import type { Sound } from "../../../shell/sound/player"
import { Devices, type Wants } from "./devices"
import { typeOfFile } from "./file-type"
import { findIn, type Found } from "./find"
import { followIcon } from "./icon"
import {
  type Field,
  type Foot,
  footOf,
  goTo,
  isField,
  type Keys,
  renewal,
  selected,
  selectTo,
  settle,
  type PageMenu,
  type SignIn,
  TELL,
  type Told,
  watch,
} from "./in-page"
import { pressOf, softPressOf } from "./keys"
import { follow, type Lendable, lend, WANT } from "./lend"
import { sightOf } from "./pick"
import { openHere, openThere, type Opened, type Wire } from "./wire"

/** Something in the console. `asked` is what the person wrote there, and `answer` what came of it. */
export type Line = Omit<ConsoleLine, "level"> & {
  id: number
  level: ConsoleLine["level"] | "asked" | "answer"
  times: number
}
export type Load = {
  id: string
  method: string
  url: string
  type: string
  status?: number | undefined
  /** Why nothing came. */
  problem?: string | undefined
  bytes?: number | undefined
  /** In ms, `at` since the page began. */
  at: number
  took?: number | undefined
  sent: Record<string, string>
  body?: string | undefined
  came?: Record<string, string> | undefined
}
export type Ask =
  | { kind: "dialog"; type: Dialog["type"]; message: string; value: string }
  | { kind: "select"; options: { name: string; disabled: boolean }[]; chosen: number }
  | { kind: "picks"; type: string; value: string }
  | ({ kind: "login" } & WebLogin)
type Chooser = { node: number; many: boolean; accept: string }
/** `taken`: so much of it is on this device. */
export type PageDownload = WebDownload & { taken?: number | undefined }
/** What the person has written for a sign-in. */
export type Given = { name?: string; password?: string; code?: string }

type Dialog = { type: "alert" | "confirm" | "prompt" | "beforeunload"; message: string; defaultPrompt?: string }

export type PageView = {
  /** `ended`: see `why`. */
  status: "opening" | "open" | "taken" | "ended"
  why?: string | undefined
  url: string
  title: string
  isLoading: boolean
  canGoBack: boolean
  canGoForward: boolean
  /** Why there is no page at the address, as Chromium calls it. */
  problem?: string | undefined
  /** It is on its way to another address than that of `problem`, which says nothing of this one. */
  isLeaving: boolean
  lines: readonly Line[]
  loads: readonly Load[]
  /** What the page asks, where a browser would open a window of its own for it. */
  asks?: Ask | undefined
  /** The person has pressed a field of a sign-in with a finger: they are to have real ones, which their phone can fill. */
  signIn?: SignIn | undefined
  /** A site wants to hear or to see the person, who has not said yet whether it may. */
  wants?: Wants | undefined
  /** What it hears and sees the person with. */
  uses: readonly Lendable[]
  /** The small windows it has opened, the last one on top. */
  popups: readonly WebPopup[]
  /** The color that the page would go on with below its foot, as soon as that is known. */
  ground?: string | undefined
  /** It plays something, whether that is heard or not. */
  isAudible: boolean
  /** The person can write where the focus is, or maybe: then it is in a frame of another site. */
  inField: boolean | "maybe"
  /** What keyboard that field wants. */
  keys: Keys
  cursor: string
  /** What a right click or a long press was on. */
  menu?: PageMenu | undefined
  /** A finger is still down that has selected a word: the menu waits until it has all it wants. */
  isSelecting: boolean
  /** The page wants files, for the field that is this node of it. */
  chooser?: Chooser | undefined
  /** How much of what the person has chosen is there, from 0 to 1. */
  giving?: number | undefined
  /** What it has the person keep. */
  downloads: readonly PageDownload[]
  /** It stood here as on a computer when this device came to it, and the person has not said how they want it. */
  stood?: { width: number; height: number } | undefined
}

/** How the page is to be: its size in px of its own, and what it is to take this device for. */
export type Shape = {
  width: number
  height: number
  /** So much more of the screen is under it, where the phone has something of its own. */
  foot: number
  /** Px of the picture for each. */
  scale: number
  mobile: boolean
  /** As large as there is room, and not as another device has it. */
  fits: boolean
  /** Nobody has chosen that: a page that stands as on a computer stays so until the person has said. */
  isOpen?: boolean
  dark: boolean
}

const EMPTY = "about:blank"
const USUAL_KEYS: Keys = { mode: "", enter: "" }
/** So much of a file goes to a page at once. */
const FILE_PART = 384 * 1024
const MOST_LINES = 500
const MOST_LOADS = 500
const OWN_WORLD = "Veynode"
const RATE = 120
/** The page's part of the app is drawn anew so often at most. */
const DRAW_MS = 16
const PRESS_MS = 1_000
/** How the page ends is read once its picture is at rest, and so often where it never is. */
const REST_MS = 150
const MOVES_MS = 1_000
/** Something came to stand at its foot so often: from then on the page ends above it. */
const MOST_ENDS = 3
/** A video that breaks off again so soon is one that this browser cannot show. */
const MISHAP_MS = 10_000
const CLOCK_TIMES = 3
/** So many parts of the sound are told of at once. */
const HEARD = 10
/** A page that has been silent for so long plays nothing any more. */
const SILENT_MS = 2_000

type Frame = { id: string; parentId?: string; url: string; loaderId: string; unreachableUrl?: string }

/**
 * The page of a tab, live: in this window as a webview, or in a browser on the session's computer. What it draws goes
 * to `onPicture`; all else that it tells is in its view.
 */
export class LivePage {
  /** A page that wants another one: in a tab of its own. */
  onWindow: ((url: string) => void) | undefined
  onPicture: ((kind: number, bytes: Uint8Array) => void) | undefined
  /** What it plays, once somebody listens. Not of one that is in this window, which is heard as it is. */
  onSound: ((sound: Sound) => void) | undefined
  /** An agent's hand is on it. Here, and not in the view: nothing else of the tab has to be drawn anew for that. */
  onPointer: ((pointer: WebPointer) => void) | undefined
  /** Another device has it, it broke, or its tab is closed: there is nothing to show any more, and it would go on. */
  onGone: (() => void) | undefined
  readonly #node: NodeStore
  #sessionId: string
  readonly #tabId: string
  #view: PageView
  readonly #listeners = new Set<() => void>()
  #opened: Opened | undefined
  /** It is prepared, and does what it is told. */
  #isReady = false
  #over = false
  #isHere = false
  #here: { bridge: WindowBridge; page: number } | undefined
  #shape: Shape | undefined
  #mainFrame = ""
  #documentId = ""
  #lastLine = 0
  /** The last line of the page that is being left. */
  #lastOfOld = 0
  #began = 0
  #looking: ReturnType<typeof setTimeout> | undefined
  #told = ""
  #version = "0"
  /** Where the field is that the person gives a value: the page, or a frame in it. */
  #askedIn: number | undefined
  /** The same of a sign-in. */
  #signsIn: number | undefined
  readonly #devices = new Devices({
    ask: (method, params) => this.ask(method, params),
    isHere: () => this.#isHere,
    scope: () => this.#sessionId,
    changed: () => this.#show({ wants: this.#devices.wants, uses: this.#devices.used }),
  })

  constructor(node: NodeStore, sessionId: string, tab: { id: string; url: string; title?: string | undefined }) {
    this.#node = node
    this.#sessionId = sessionId
    this.#tabId = tab.id
    this.#view = {
      ...{ status: "opening", url: tab.url, title: tab.title ?? "", isLoading: tab.url !== "" },
      ...{ canGoBack: false, canGoForward: false, lines: [], loads: [], uses: [], popups: [] },
      ...{ isAudible: false, inField: false, isLeaving: false, cursor: "default", downloads: [] },
      ...{ keys: USUAL_KEYS, isSelecting: false },
    }
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }
  view = (): PageView => this.#view

  /** The browser that shows it. */
  get engine(): string | undefined {
    return this.#opened?.engine
  }

  /** `here`: the webview it is in. Without it, it runs on the session's computer. */
  async open(here?: { bridge: WindowBridge; page: number }): Promise<void> {
    const on = {
      event: (method: string, params: object) => this.#hear(method, params as never),
      picture: (kind: number, bytes: Uint8Array) => {
        if (kind === WEB.sound) return this.#play(bytes)
        this.onPicture?.(kind, bytes)
        this.#changed()
      },
      closed: (taken: boolean, why?: string) => this.#end(taken ? "taken" : "ended", why),
      gone: () => {
        this.close()
        this.onGone?.()
      },
      moved: (sessionId: string) => {
        this.#sessionId = sessionId
      },
    }
    this.#isHere = here !== undefined
    this.#here = here
    const { web } = this.#node
    try {
      const opened = here
        ? await openHere(here.bridge, here.page, web, this.#sessionId, this.#tabId, on)
        : await openThere(web, this.#sessionId, this.#tabId, on)
      if (this.#over) return opened.wire.close()
      this.#opened = opened
      await this.#prepare(opened)
    } catch (error) {
      this.#end("ended", error instanceof Error ? error.message : undefined)
    }
  }

  async #prepare({ wire }: Opened): Promise<void> {
    const { send } = wire
    const { frameTree } = await send<{ frameTree: { frame: Frame } }>("Page.getFrameTree")
    this.#mainFrame = frameTree.frame.id
    this.#document = frameTree.frame.loaderId
    const prepared: Promise<unknown>[] = [
      send("Page.enable"),
      send("Runtime.enable"),
      send("Network.enable", { maxPostDataSize: 20_000 }),
      send("Log.enable"),
      send<{ result: RemoteValue }>("Runtime.evaluate", { expression: "navigator.userAgent" }).then(({ result }) => {
        this.#version = /Chrome\/(\d+)/.exec(String(result.value))?.[1] ?? "140"
        this.isMac = /Mac/.test(String(result.value))
      }),
    ]
    if (!this.#isHere) {
      prepared.push(this.#readClock(send))
      const source = `(${watch.toString()})(${JSON.stringify(TELL)})`
      prepared.push(
        send("Runtime.addBinding", { name: TELL, executionContextName: OWN_WORLD }),
        send("Page.addScriptToEvaluateOnNewDocument", { source, worldName: OWN_WORLD, runImmediately: true }),
        send("Page.setInterceptFileChooserDialog", { enabled: true }),
        this.#readFoot(),
      )
    }
    await Promise.all(prepared)
    this.#isReady = true
    // Only now: what it wants from before it says at once, and that is to be answered.
    const devices = this.#isHere ? follow : lend
    const source = `(${devices.toString()})(${JSON.stringify(WANT)}, ${JSON.stringify(LENT)})`
    this.tell("Runtime.addBinding", { name: WANT })
    this.tell("Page.addScriptToEvaluateOnNewDocument", { source, runImmediately: true })
    if (this.#hears) this.listen(this.#hears)
    if (this.#isMuted) this.mute(true)
    // A new one is empty, and whoever shows it leads it to its address. So they do where it only says why there is none.
    const isNone = frameTree.frame.url === EMPTY || frameTree.frame.unreachableUrl !== undefined
    if (!isNone && this.#shape?.isOpen) await this.#readStood()
    if (this.#shape && !this.#isLeft(this.#shape)) await this.#apply()
    if (this.#over) return
    this.#show({ status: "open", why: undefined })
    if (isNone && this.#view.url) await this.#navigate(this.#view.url)
    else {
      this.#look()
      // One that goes on from before has told already that it was there.
      const { result } = await send<{ result: RemoteValue }>("Runtime.evaluate", { expression: "document.readyState" })
      if (result.value === "complete") this.#show({ isLoading: false })
    }
  }

  /** Before this device gives it another size: what is on it would be laid out anew under the hands of who works there. */
  async #readStood(): Promise<void> {
    const { result } = await this.ask<{ result: { value?: { width: number; height: number; isPhone: boolean } } }>(
      "Runtime.evaluate",
      {
        expression: "({ width: innerWidth, height: innerHeight, isPhone: /Android/.test(navigator.userAgent) })",
        returnByValue: true,
      },
    )
    const { width = 0, height = 0, isPhone } = result.value ?? {}
    if (isPhone === false && width > 0 && height > 0) this.#show({ stood: { width, height } })
  }
  #isLeft = (shape: Shape) => shape.isOpen === true && this.#view.stood !== undefined

  /** Of one that is in this window and that nobody looks at: whether it may not end, as something goes on in it. */
  async isInUse(): Promise<boolean> {
    const { asks, wants, uses, isAudible } = this.#view
    if (asks || wants || uses.length > 0 || isAudible) return true
    try {
      const [{ is }, { result }] = await Promise.all([
        this.ask<{ is: boolean }>("Veynode.inUse", { ms: PAGE_RESTS_MS }),
        this.ask<{ result: RemoteValue }>("Runtime.evaluate", { expression: HAS_WORK }),
      ])
      return is || result.value === true
    } catch {
      return true
    }
  }

  close(): void {
    this.#devices.leftAll()
    this.#over = true
    this.#opened?.wire.close()
    this.#opened = undefined
    this.#isReady = false
    clearTimeout(this.#looking)
    clearTimeout(this.#reading)
    clearTimeout(this.#silent)
  }

  #end(status: "taken" | "ended", why?: string): void {
    if (this.#over) return
    this.close()
    this.#show({
      status,
      why,
      isLoading: false,
      asks: undefined,
      wants: undefined,
      uses: [],
      chooser: undefined,
      downloads: [],
    })
    this.onGone?.()
  }

  /** The person has pressed something in it: that can open one tab. */
  #pressedAt = 0
  #pressed(): void {
    this.#pressedAt = Date.now()
  }

  /** Asks the page for something. Rejects when it is not open. */
  ask<T = object>(method: string, params?: object): Promise<T> {
    const { type } = (params ?? {}) as { type?: string }
    if (method.startsWith("Input.dispatch") && /^(mouseReleased|touchEnd|(rawK|k)eyDown)$/.test(type ?? ""))
      this.#pressed()
    const wire: Wire | undefined = this.#isReady ? this.#opened?.wire : undefined
    return wire ? wire.send<T>(method, params) : Promise.reject(new Error("The page is not open yet"))
  }
  /** Tells it something, which may come to nothing: the page can be another one by then. */
  tell(method: string, params?: object): void {
    this.ask(method, params).catch(() => {})
  }

  go(written: string): void {
    const url = addressOf(written)
    const { url: before, problem, isLeaving } = this.#view
    this.#show({ url, isLeaving: problem !== undefined && (isLeaving || url !== before) })
    void this.#navigate(url).catch((error: Error) => this.#fail(error.message))
  }
  async #navigate(url: string): Promise<void> {
    this.#show({ isLoading: true })
    const { errorText } = await this.ask<{ errorText?: string }>("Page.navigate", { url })
    // Another one has taken its place, or it is a file to keep.
    if (errorText && errorText !== "net::ERR_ABORTED") this.#fail(errorText)
  }
  #fail(problem: string): void {
    this.#show({ problem, isLeaving: false, isLoading: false })
  }
  reload(afresh = false): void {
    if (this.#view.problem !== undefined) return this.go(this.#view.url)
    this.tell("Page.reload", { ignoreCache: afresh })
  }
  /**
   * An agent has changed what the page is made of. `kept`: it is not from here, or brings that in by itself. `asks`:
   * something the person wrote or sent in it would be lost, unless they want it (`isWanted`).
   */
  async renew(isWanted = false): Promise<"kept" | "asks" | "renewed"> {
    const { url, problem } = this.#view
    if (!isLocalAddress(url)) return "kept"
    if (problem !== undefined) {
      this.go(url)
      return "renewed"
    }
    const [{ isLive, isWritten }, isFromForm] = await this.#standing()
    if (isLive) return "kept"
    if (!isWanted && (isFromForm || isWritten)) return "asks"
    // A reload would send the form again, such as an order.
    if (isFromForm) this.go(url.split("#")[0]!)
    else this.reload()
    return "renewed"
  }
  /** What a reload would meet, and whether it would send a form again. */
  async #standing(): Promise<[ReturnType<typeof renewal>, boolean]> {
    const [{ result }, { currentIndex, entries }] = await Promise.all([
      this.ask<{ result: { value: ReturnType<typeof renewal> } }>("Runtime.evaluate", {
        ...{ expression: `(${renewal.toString()})()`, returnByValue: true },
      }),
      this.#history(),
    ])
    return [result.value, entries[currentIndex]?.transitionType === "form_submit"]
  }
  stop(): void {
    this.tell("Page.stopLoading")
  }
  /** -1: back. 1: forward. */
  async step(by: 1 | -1): Promise<void> {
    const { currentIndex, entries } = await this.#history()
    const entryId = entries[currentIndex + by]?.id
    if (entryId !== undefined) this.tell("Page.navigateToHistoryEntry", { entryId })
  }
  #history() {
    return this.ask<{
      currentIndex: number
      entries: { id: number; url: string; title: string; transitionType?: string }[]
    }>("Page.getNavigationHistory")
  }

  /** Forgets what the site of the page has kept, and gets it anew. */
  async clearSite(): Promise<void> {
    const { origin } = new URL(this.#view.url)
    await this.ask("Storage.clearDataForOrigin", { origin, storageTypes: "all" })
    this.reload(true)
  }

  /** Runs what the person wrote in the console. */
  async run(expression: string): Promise<void> {
    this.#write("asked", expression)
    const { result, exceptionDetails } = await this.ask<{ result: RemoteValue; exceptionDetails?: object }>(
      "Runtime.evaluate",
      {
        ...{ expression, replMode: true, awaitPromise: true, includeCommandLineAPI: true },
        ...{ generatePreview: true, userGesture: true, objectGroup: "console" },
      },
    )
    this.#write(exceptionDetails ? "error" : "answer", print(result))
  }
  forgetLines(): void {
    this.#show({ lines: [] })
  }

  /** Gives a site the name and the password it asks for. Undefined: the person wants none of it. */
  logIn(given: Given | undefined): void {
    const { asks } = this.#view
    if (asks?.kind !== "login") return
    this.#show({ asks: undefined })
    // At once: one that is opened again meanwhile is ready only when the site has its answer.
    void this.#opened?.wire.send("Veynode.login", { id: asks.id, ...(given && { name: "", ...given }) }).catch(() => {})
  }

  /** What was pressed last, until the finger is lifted there: see `tapped`. */
  #pressedIn: SignIn | undefined
  #isTapped = false
  /** The person wants to write in this page itself. */
  #isLeftAlone = false
  /** A finger is on the page. */
  touched(): void {
    this.#pressedIn = undefined
    this.#isTapped = false
  }
  /** That was no scrolling. From far away the page may say only later what it was on. */
  tapped(): void {
    this.#isTapped = true
    this.#offer()
  }
  #offer(): void {
    if (this.#isTapped && this.#pressedIn && !this.#isLeftAlone) this.#show({ signIn: this.#pressedIn })
  }
  /** The person wants no other fields for it now, or none in this page. */
  dropSignIn(inPage = false): void {
    this.#isLeftAlone ||= inPage
    this.#show({ signIn: undefined })
  }
  /** Writes it in the fields of the page, and sends that as Return does. */
  async signIn(given: Given): Promise<void> {
    this.#show({ signIn: undefined })
    for (const which of ["name", "password", "code"] as const) {
      const text = given[which]
      if (!text) continue
      const { result } = await this.ask<{ result: RemoteValue }>("Runtime.evaluate", {
        expression: `(${goTo.toString()})(${JSON.stringify(which)})`,
        ...(this.#signsIn !== undefined && { contextId: this.#signsIn }),
        returnByValue: true,
      })
      if (result.value !== true) throw new Error("The page has changed meanwhile. Press its field once more")
      await this.ask("Input.insertText", { text })
    }
    const enter = softPressOf("insertLineBreak")!
    for (const down of [true, false]) await this.ask("Input.dispatchKeyEvent", pressOf(down, enter, 0, this.isMac))
  }

  /** Where the person clicked last, on this screen. Undefined: that was a finger. */
  clickedAt: { x: number; y: number } | undefined
  /** The person wants to look for something in it. Of a page that is not in this window. */
  onFind: (() => void) | undefined
  /** They want it larger, smaller, or (0) as it is. */
  onZoom: ((step: -1 | 0 | 1) => void) | undefined
  dropMenu(): void {
    this.#show({ menu: undefined })
  }
  /** Where the focus is. */
  write(text: string): void {
    if (text) this.tell("Input.insertText", { text })
  }
  async find(text: string, step: number): Promise<Found> {
    const { result } = await this.ask<{ result: { value?: Found } }>("Runtime.evaluate", {
      expression: `(${findIn.toString()})(${JSON.stringify(text)}, ${step})`,
      returnByValue: true,
    })
    return result.value ?? { count: 0, at: 0 }
  }
  /** It can be had as a PDF, which then comes as a download does. */
  get prints(): boolean {
    return this.#takesFiles
  }
  async print(): Promise<void> {
    await this.ask("Veynode.print", {
      // A title is no path.
      name: `${this.#view.title.replaceAll(/[/\\]/g, "-") || "page"}.pdf`,
    })
  }

  /** Its computer brings files to the page, and has those that the page gives. */
  get #takesFiles(): boolean {
    return !this.#isHere && this.#node.view().protocol >= PAGE_FILES
  }
  async #choose(node: number, mode: string): Promise<void> {
    const { node: field } = await this.ask<{ node: { attributes?: string[] } }>("DOM.describeNode", {
      backendNodeId: node,
    }).catch(() => ({ node: { attributes: [] } }))
    const { attributes = [] } = field
    const at = attributes.findIndex((name, i) => i % 2 === 0 && name === "accept")
    const accept = at < 0 ? "" : (attributes[at + 1] ?? "")
    this.#show({ chooser: { node, many: mode === "selectMultiple", accept }, giving: undefined })
  }
  dropChooser(): void {
    this.#show({ chooser: undefined, giving: undefined })
  }
  /** Brings files to the field that asked for them. */
  async give(files: File[]): Promise<void> {
    const { chooser } = this.#view
    if (!chooser) return
    const isOver = () => this.#view.chooser !== chooser
    const all = files.reduce((sum, { size }) => sum + size, 0) || 1
    if (files.some(({ size }) => size > MOST_PAGE_FILE)) throw new Error("A file may have up to 200 MB")
    let done = 0
    this.#show({ giving: 0 })
    try {
      const ids: string[] = []
      for (const file of files) {
        const id = crypto.randomUUID()
        ids.push(id)
        // Also of one that is empty.
        for (let from = 0; from === 0 || from < file.size; from += FILE_PART) {
          const part = new Uint8Array(await file.slice(from, from + FILE_PART).arrayBuffer())
          if (isOver()) return
          // One after another, so that what the person does in the page goes in between.
          await this.ask("Veynode.file", { id, name: file.name, data: part.toBase64() })
          if (isOver()) return
          done += part.length
          this.#show({ giving: done / all })
        }
      }
      await this.ask("Veynode.choose", { node: chooser.node, ids })
    } finally {
      if (!isOver()) this.dropChooser()
    }
  }

  /** Has the person keep a file that the page gave. */
  async keep(id: string): Promise<void> {
    const change = (taken: number | undefined) =>
      this.#show({ downloads: this.#view.downloads.map((one) => (one.id === id ? { ...one, taken } : one)) })
    const { name = "" } = this.#view.downloads.find((one) => one.id === id) ?? {}
    const parts: Uint8Array<ArrayBuffer>[] = []
    let taken = 0
    change(0)
    try {
      for (;;) {
        const { data, bytes } = await this.ask<{ data: string; bytes: number }>("Veynode.part", { id, from: taken })
        const part = Uint8Array.fromBase64(data)
        parts.push(part)
        taken += part.length
        if (!this.#view.downloads.some((one) => one.id === id)) return
        change(taken)
        if (taken >= bytes || part.length === 0) break
      }
    } finally {
      change(undefined)
    }
    void keepFile(new File(parts, name, { type: typeOfFile(name) }))
  }
  dropFile(id: string): void {
    this.tell("Veynode.drop", { id })
    this.#show({ downloads: this.#view.downloads.filter((one) => one.id !== id) })
  }

  /** Whether the site that wants to hear or to see the person may. Undefined: they say neither. */
  allow(wants: Wants, isAllowed: boolean | undefined): void {
    this.#devices.decide(wants, isAllowed)
  }
  /** The person is not to be heard and seen any more. */
  stopDevices(): void {
    this.#devices.stop()
  }

  /** It has closed, or the person closes it. */
  dropPopup(id: string): void {
    this.#show({ popups: this.#view.popups.filter((one) => one.id !== id) })
  }

  /** Answers a dialog, or gives a field its value. Undefined: the person wants none of it. */
  answer(given: string | number | undefined): void {
    const { asks } = this.#view
    this.#show({ asks: undefined })
    if (asks?.kind === "dialog")
      return this.tell("Page.handleJavaScriptDialog", {
        accept: given !== undefined,
        ...(asks.type === "prompt" && { promptText: String(given ?? "") }),
      })
    if (given !== undefined && this.#askedIn !== undefined)
      this.tell("Runtime.evaluate", {
        expression: `(${settle.toString()})(${JSON.stringify(given)})`,
        contextId: this.#askedIn,
      })
  }
  async selected(): Promise<string> {
    const { result } = await this.ask<{ result: { value?: string } }>("Runtime.evaluate", {
      expression: `(${selected.toString()})()`,
      returnByValue: true,
    })
    return result.value ?? ""
  }

  /** Whether its computer is a Mac, where other keys do things. */
  isMac = false
  /** The person's mouse is a finger to it. */
  get isTouched(): boolean {
    return this.#shape?.mobile === true
  }
  /** How large it is shown, of one that comes from elsewhere: what is told of a place in it counts in its own px. */
  zoom = 1
  #fields: readonly Field[] = []
  /** The field at this place of what is seen, as far as the page has told: at once, however far away it is. */
  fieldIn({ x, y }: { x: number; y: number }): Field | undefined {
    return this.#fields.find(({ left, top, right, bottom }) => x >= left && x < right && y >= top && y < bottom)
  }
  /** Something to write in is at this place of what is seen. */
  async isFieldAt({ x, y }: { x: number; y: number }): Promise<boolean> {
    const { result } = await this.ask<{ result: RemoteValue }>("Runtime.evaluate", {
      expression: `(${isField.toString()})(document.elementFromPoint(${x} + visualViewport.offsetLeft, ${y} + visualViewport.offsetTop))`,
      returnByValue: true,
    })
    return result.value === true
  }
  /** By how much the clock there is ahead when something from here arrives, in ms. */
  #ahead: number | undefined
  async #readClock(send: Wire["send"]): Promise<void> {
    for (let times = 0; times < CLOCK_TIMES; times++) {
      const from = performance.timeOrigin + performance.now()
      const { result } = await send<{ result: RemoteValue }>("Runtime.evaluate", { expression: "Date.now()" })
      if (typeof result.value !== "number") return
      // One that had to wait there says too much.
      this.#ahead = Math.min(this.#ahead ?? Infinity, result.value - from)
    }
  }
  /**
   * When something was done here (`timeStamp`), in the time of its computer. How fast a finger was is read from that: by
   * when each step arrives, the same swipe would stop at once or fly far away.
   */
  timeOf(timeStamp: number): { timestamp?: number } {
    return this.#ahead === undefined ? {} : { timestamp: (performance.timeOrigin + timeStamp + this.#ahead) / 1000 }
  }
  /** The finger that has selected a word goes on, to this place of what is seen. */
  selectTo({ x, y }: { x: number; y: number }): void {
    const isFirst = !this.#view.isSelecting
    if (isFirst) this.#show({ isSelecting: true })
    this.tell("Runtime.evaluate", { expression: `(${selectTo.toString()})(${x}, ${y}, ${isFirst})` })
  }
  /** It is lifted. */
  async selectedAll(): Promise<void> {
    const text = await this.selected().catch(() => "")
    const { menu } = this.#view
    this.#show({ isSelecting: false, menu: menu && text ? { ...menu, text } : undefined })
  }
  /** Brings what the person writes in to where it is seen. */
  showField(): void {
    this.tell("Runtime.evaluate", { expression: "document.activeElement?.scrollIntoViewIfNeeded?.()" })
  }
  /** How far down that is where the page is seen. */
  async fieldAt(): Promise<number | undefined> {
    const { result } = await this.ask<{ result: RemoteValue }>("Runtime.evaluate", {
      expression:
        "(document.activeElement?.getBoundingClientRect().bottom - visualViewport.offsetTop) * visualViewport.scale",
    })
    return typeof result.value === "number" ? result.value : undefined
  }
  /** Chromium's own, in a window of theirs. Only of a page that is in this window. */
  openTools(): void {
    this.#here?.bridge.openDevTools(this.#here.page)
  }
  /** Its picture cannot be shown here. */
  fail(why: string): void {
    this.#end("ended", why)
  }

  /** `watched`: its picture is to come here, in this form. Resolves when the page has this shape. */
  async shape(shape: Shape, watched?: WebShow["form"]): Promise<void> {
    this.#shape = shape
    this.#form = watched
    this.#isWatched = watched !== undefined
    this.#devices.watch(this.#isWatched)
    if (this.#isReady && !this.#isLeft(shape)) await this.#apply().catch(() => {})
    if (!this.#refits || !shape.mobile || shape !== this.#shape) return
    this.#refits = false
    if (!(await this.#isAtRisk().catch(() => true))) this.reload()
  }
  #refits = false
  /**
   * With its next shape it is to be one for this phone. Many sites send a phone another page, so it is loaded anew,
   * unless something of the person's would be lost.
   */
  refit(): void {
    this.#refits = true
  }
  async #isAtRisk(): Promise<boolean> {
    const [{ isWritten }, isFromForm] = await this.#standing()
    return isWritten || isFromForm
  }
  #form: WebShow["form"] | undefined
  #isWatched = false
  #canPlay = true
  #failedAt = -Infinity
  /** Its video broke off here. The next one may go well, and if not, its pictures come one by one. */
  showAgain(): void {
    // Until the next one comes this is said of each frame. And a phone may end it while nobody sees the page.
    if (this.#applying || !this.#isWatched) return
    this.#canPlay &&= performance.now() - this.#failedAt > MISHAP_MS
    this.#failedAt = performance.now()
    this.#shown = undefined
    void this.#apply().catch(() => {})
  }

  #hears: WebListen["form"]
  #silent: ReturnType<typeof setTimeout> | undefined
  /** How `onSound` is to have what it plays, or that nobody listens. */
  listen(form: WebListen["form"]): void {
    this.#hears = form
    this.tell("Veynode.listen", { form })
  }
  #isMuted = false
  /** Of one that is in this window. */
  mute(muted: boolean): void {
    this.#isMuted = muted
    this.tell("Veynode.mute", { muted })
  }
  #heard = 0
  #play(bytes: Uint8Array): void {
    if (++this.#heard % HEARD === 0) this.tell("Veynode.heard", { count: HEARD })
    clearTimeout(this.#silent)
    this.#silent = setTimeout(() => this.#show({ isAudible: false }), SILENT_MS)
    if (!this.#view.isAudible) this.#show({ isAudible: true })
    this.onSound?.({ pcm: bytes[0] === 1, data: bytes.subarray(1) })
  }

  /** The page is drawn to the foot of the screen, and told what is there. If not, it ends above that. */
  #isWhole = true
  /** How often this one had to end above it. */
  #ended = { page: "", times: 0 }
  #reading: ReturnType<typeof setTimeout> | undefined
  /** Since when the picture is another one than the one that was read. */
  #changedAt: number | undefined
  /** Not at once: while the page scrolls, all kinds of colors go by at its foot. */
  #changed(): void {
    const now = performance.now()
    this.#changedAt ??= now
    clearTimeout(this.#reading)
    const wait = Math.min(REST_MS, this.#changedAt + MOVES_MS - now)
    this.#reading = setTimeout(() => void this.#readFoot(), wait)
  }
  async #readFoot(): Promise<void> {
    clearTimeout(this.#reading)
    this.#changedAt = undefined
    const read = await this.#opened?.wire
      .send<{ result: { value?: Foot } }>("Runtime.evaluate", {
        expression: `(${footOf.toString()})(${this.#isWhole ? 0 : (this.#shape?.foot ?? 0)})`,
        returnByValue: true,
      })
      // The page can be another one by then.
      .catch(() => undefined)
    if (!read?.result.value || this.#over) return
    const { stands, ground, page } = read.result.value
    if (ground !== this.#view.ground) this.#show({ ground })
    if (page !== this.#ended.page) this.#ended = { page, times: 0 }
    // What comes and goes, such as a bar while the page is scrolled, does not move the page each time.
    const isWhole = !stands && this.#ended.times < MOST_ENDS
    if (isWhole === this.#isWhole) return
    this.#isWhole = isWhole
    if (!isWhole) this.#ended.times++
    if (this.#isReady && this.#shape?.foot) await this.#apply().catch(() => {})
  }

  #applying: Promise<void> | undefined
  #isShapeNew = false
  /** One shape after another. What it is to be meanwhile comes next, without those in between. */
  #apply(): Promise<void> {
    this.#isShapeNew = true
    this.#applying ??= (async () => {
      try {
        while (this.#isShapeNew && this.#shape && this.#opened) {
          this.#isShapeNew = false
          await this.#give(this.#shape, this.#opened.wire)
        }
      } finally {
        this.#applying = undefined
      }
    })()
    return this.#applying
  }
  /** The last `Veynode.show`, as JSON. Each one starts the video anew. */
  #shown: string | undefined
  async #give({ width, height: clear, foot, scale, mobile, fits, dark }: Shape, { send }: Wire): Promise<void> {
    const bottom = this.#isWhole ? foot : 0
    const height = clear + bottom
    const form = this.#form && (this.#canPlay ? this.#form : "pictures")
    // One that is here has the size of its webview.
    const size = form ? { width, height, deviceScaleFactor: scale } : { width: 0, height: 0, deviceScaleFactor: 0 }
    const show = form && this.#isWatched && ({ width, height, scale, mobile, form, rate: RATE } satisfies WebShow)
    const isNew = show && JSON.stringify(show) !== this.#shown
    if (isNew) this.#shown = JSON.stringify(show)
    await Promise.all([
      form || mobile || !fits
        ? send("Emulation.setDeviceMetricsOverride", { ...size, mobile })
        : send("Emulation.clearDeviceMetricsOverride"),
      send("Emulation.setTouchEmulationEnabled", { enabled: mobile, ...(mobile && { maxTouchPoints: 5 }) }),
      // A browser that is too old for it has nothing to tell the page.
      form && send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom, bottomMax: bottom } }).catch(() => {}),
      // Empty: its own.
      send("Emulation.setUserAgentOverride", mobile ? phoneAgent(this.#version, width) : { userAgent: "" }),
      send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }],
      }),
      // At once, and not after the answers: from far away these alone take as long as the picture itself.
      ...(isNew
        ? [
            send("Veynode.show", show).catch((error) => {
              this.#shown = undefined
              throw error
            }),
          ]
        : []),
    ])
  }

  /** The pictures are not to come any more. */
  hide(): void {
    this.#isWatched = false
    this.#devices.watch(false)
    this.#shown = undefined
    this.tell("Veynode.hide")
  }
  /** This picture is dealt with. */
  drawn(number: number): void {
    this.tell("Veynode.drawn", { number })
  }

  #write(level: Line["level"], said: string, from?: string): void {
    const { lines } = this.#view
    const text = cut(said, MOST_TEXT)
    const last = lines.at(-1)
    if (last && last.level === level && last.text === text && last.from === from && level !== "asked")
      return this.#show({ lines: [...lines.slice(0, -1), { ...last, times: last.times + 1 }] })
    const line = { id: ++this.#lastLine, level, text, from, times: 1 }
    this.#show({ lines: [...lines.slice(1 - MOST_LINES), line] })
  }

  #load(id: string, change: Partial<Load>): void {
    const { loads } = this.#view
    if (loads.some((load) => load.id === id))
      this.#show({ loads: loads.map((load) => (load.id === id ? { ...load, ...change } : load)) })
  }

  /** Reads where the page is now, soon: more than one thing tells of the same change. */
  #look(ms = 50): void {
    clearTimeout(this.#looking)
    this.#looking = setTimeout(() => {
      this.#history().then(
        ({ currentIndex, entries }) => {
          const now = entries[currentIndex]
          if (!now) return
          const url = now.url === EMPTY ? this.#view.url : now.url
          this.#show({
            ...{ url, title: now.url === EMPTY ? "" : now.title },
            canGoBack: entries.slice(0, currentIndex).some((one) => one.url !== EMPTY),
            canGoForward: currentIndex < entries.length - 1,
          })
          const told = `${url}\n${now.title}`
          // A small window is no tab, which would have an address and an icon.
          if (now.url === EMPTY || tabOf(this.#tabId) !== this.#tabId) return
          const kept = keptOf(url)
          if (kept === undefined) return
          if (told === this.#told) return this.#followIcon()
          this.#told = told
          const params = {
            sessionId: this.#sessionId,
            tabId: this.#tabId,
            url: kept,
            title: now.title.slice(0, 500),
          }
          this.#node.request("web/moved", params).catch(() => {})
          this.#followIcon()
        },
        () => {},
      )
    }, ms)
  }

  /** Which page it is, as the browser calls it. Undefined: its own, which says why there is none. */
  #document: string | undefined
  /** The one whose icon is followed. */
  #followed: string | undefined
  /** Tells the node of the icon too, and only once that knows which page it is of. */
  #followIcon(): void {
    const document = this.#document
    if (document === undefined || document === this.#followed) return
    this.#followed = document
    const isIt = () => !this.#over && document === this.#document
    followIcon(
      (method, params) => (isIt() ? this.ask(method, params) : Promise.reject(new Error("It is another page now"))),
      this.#mainFrame,
      (icon) => {
        if (!isIt()) return
        const params = { sessionId: this.#sessionId, tabId: this.#tabId, icon }
        this.#node.request("web/icon", params).catch(() => {})
      },
    ).catch(() => {})
  }

  #hear(method: string, params: never): void {
    if (this.#over) return
    this.#events[method as ReadEvent]?.(params)
    const line = lineOf(method, params)
    if (line) this.#write(line.level, line.text, line.from)
  }

  readonly #events: Partial<Record<ReadEvent, (params: never) => void>> = {
    "Page.frameNavigated": ({ frame }: { frame: Frame }) => {
      if (frame.parentId !== undefined) return
      this.#mainFrame = frame.id
      this.#document = frame.unreachableUrl === undefined ? frame.loaderId : undefined
      this.#isLeftAlone = false
      this.#fields = []
      const { lines, loads } = this.#view
      this.#show({
        lines: lines.filter(({ id }) => id > this.#lastOfOld),
        loads: loads.filter(({ id }) => id === frame.loaderId),
        ...(frame.unreachableUrl === undefined && { problem: undefined, isLeaving: false }),
        ...{ inField: false, cursor: "default", asks: undefined, signIn: undefined, menu: undefined },
        ...{ keys: USUAL_KEYS, isSelecting: false },
      })
      this.#look()
    },
    "Page.navigatedWithinDocument": ({ frameId }: { frameId: string }) => {
      if (frameId === this.#mainFrame) this.#look(300)
    },
    "Page.frameStartedLoading": ({ frameId }: { frameId: string }) => {
      if (frameId === this.#mainFrame) this.#show({ isLoading: true })
    },
    "Page.frameStoppedLoading": ({ frameId }: { frameId: string }) => {
      if (frameId !== this.#mainFrame) return
      this.#show({ isLoading: false, isLeaving: false })
      this.#look()
    },
    "Page.domContentEventFired": () => {
      this.#look()
      // Soon, so that one that is to be higher is so from its first picture.
      if (!this.#isHere) void this.#readFoot()
    },
    "Page.windowOpen": ({
      url,
      windowFeatures,
      userGesture,
    }: {
      url: string
      windowFeatures: string[]
      userGesture: boolean
    }) => {
      // It has opened by itself: in the app's own window as another one there, and elsewhere as `Veynode.popup` tells.
      if (isSmallWindow(windowFeatures)) return
      if (userGesture) this.onWindow?.(url)
    },
    // A link that was pressed with the middle button, or with the key for that. A script can do as if, without end.
    "Page.frameRequestedNavigation": ({ url, disposition }: { url: string; disposition: string }) => {
      if (disposition !== "newTab" || Date.now() - this.#pressedAt > PRESS_MS) return
      this.#pressedAt = 0
      this.onWindow?.(url)
    },
    // The window says so of a page that it has itself.
    "Veynode.pressed": () => this.#pressed(),
    "Veynode.audible": ({ audible }: { audible: boolean }) => this.#show({ isAudible: audible }),
    "Veynode.pointer": (pointer: WebPointer) => void this.#point(pointer),
    "Veynode.popup": (popup: WebPopup) => {
      const others = this.#view.popups.filter(({ id }) => id !== popup.id)
      this.#show({ popups: [...others, popup] })
    },
    "Veynode.login": (login: WebLogin) => this.#show({ asks: { kind: "login", ...login } }),
    "Veynode.wants": (wants: WebWants) => this.#devices.askedHere(wants),
    "Runtime.executionContextDestroyed": ({ executionContextId }: { executionContextId: number }) =>
      this.#devices.left(executionContextId),
    // With another document in it. What that one asks comes after this, and maybe before `Page.frameNavigated`.
    "Runtime.executionContextsCleared": () => this.#devices.leftAll(),
    "Page.javascriptDialogOpening": ({ type, message, defaultPrompt: value = "" }: Dialog) => {
      // Before it leaves a page, a window asks by itself.
      if (!this.#isHere || type !== "beforeunload") this.#show({ asks: { kind: "dialog", type, message, value } })
    },
    "Page.javascriptDialogClosed": () => this.#show({ asks: undefined }),
    "Page.fileChooserOpened": ({ backendNodeId, mode }: { backendNodeId?: number; mode: string }) => {
      const { isYours, engine } = this.#opened ?? {}
      if (this.#takesFiles && backendNodeId !== undefined) return void this.#choose(backendNodeId, mode)
      toast.error(`Files can be chosen only in ${isYours ? engine : "Veynode's own window"} on that computer`)
    },
    "Veynode.download": (now: WebDownload) => {
      const { downloads } = this.#view
      const before = downloads.find(({ id }) => id === now.id)
      if (now.state === "failed" || now.state === "large") {
        const why = now.state === "large" ? "This file is too large to bring here" : "The download did not finish"
        if (before) toast.error(why, { sticker: "doc", detail: now.name })
        return this.#show({ downloads: downloads.filter((one) => one !== before) })
      }
      const next = { ...before, ...now }
      this.#show({ downloads: before ? downloads.map((one) => (one === before ? next : one)) : [...downloads, next] })
    },
    "Page.downloadWillBegin": () => {
      if (this.#opened?.isYours) toast.done("The file is in the downloads of that computer")
      else if (!this.#isHere && !this.#takesFiles)
        toast.error("Downloads work only in Veynode's own window on that computer")
    },
    "Runtime.bindingCalled": (called: { name: string; payload: string; executionContextId: number }) => {
      if (called.name === WANT)
        return void this.#devices.asked(called.executionContextId, called.payload).catch(() => {})
      if (called.name !== TELL) return
      const told = JSON.parse(called.payload) as Told
      if ("cursor" in told) return this.#show({ cursor: told.cursor })
      if ("field" in told)
        return this.#show({ inField: told.isApart ? "maybe" : told.field, keys: told.keys ?? USUAL_KEYS })
      if ("fields" in told) return void (this.#fields = told.fields)
      if ("zoom" in told) return void (this.zoom = told.zoom || 1)
      if ("signIn" in told) {
        this.#pressedIn = told.signIn
        this.#signsIn = called.executionContextId
        return this.#offer()
      }
      if ("menu" in told) return this.#show({ menu: told.menu })
      this.#askedIn = called.executionContextId
      if ("select" in told) this.#show({ asks: { kind: "select", ...told.select } })
      else this.#show({ asks: { kind: "picks", ...told.picks } })
    },
    "Runtime.consoleAPICalled": ({ type }: { type: string }) => {
      if (type === "clear") this.forgetLines()
    },
    "Network.requestWillBeSent": (sent: {
      requestId: string
      loaderId: string
      frameId?: string
      type: string
      timestamp: number
      request: { method: string; url: string; headers: Record<string, string>; postData?: string }
      redirectResponse?: { status: number }
    }) => {
      const { requestId, request, timestamp } = sent
      if (request.url.startsWith("data:")) return
      if (sent.type === "Document" && sent.frameId === this.#mainFrame && requestId === sent.loaderId) {
        this.#documentId = requestId
        this.#lastOfOld = this.#lastLine
        this.#began = timestamp
      }
      const { loads } = this.#view
      const load: Load = {
        ...{ id: requestId, method: request.method, url: request.url, type: sent.type, sent: request.headers },
        ...{ at: Math.round((timestamp - this.#began) * 1000), body: request.postData },
      }
      // Where it was sent on, only the last one counts.
      this.#show({ loads: [...loads.filter(({ id }) => id !== requestId).slice(1 - MOST_LOADS), load] })
    },
    "Network.responseReceived": ({
      requestId,
      response,
    }: {
      requestId: string
      response: { status: number; headers: Record<string, string> }
    }) => this.#load(requestId, { status: response.status, came: response.headers }),
    "Network.loadingFinished": (ended: { requestId: string; timestamp: number; encodedDataLength: number }) =>
      this.#load(ended.requestId, { took: this.#tookOf(ended), bytes: ended.encodedDataLength }),
    "Network.loadingFailed": (ended: {
      requestId: string
      timestamp: number
      errorText: string
      canceled?: boolean
    }) => {
      // The page asked, had its answer and wanted no more of it: that was none.
      const isAnswered = this.#view.loads.some(({ id, status }) => id === ended.requestId && status !== undefined)
      this.#load(ended.requestId, {
        took: this.#tookOf(ended),
        ...((!ended.canceled || !isAnswered) && { problem: ended.canceled ? "Cancelled" : ended.errorText }),
      })
      if (ended.requestId === this.#documentId && !ended.canceled) this.#fail(ended.errorText)
    },
  }

  #tookOf({ requestId, timestamp }: { requestId: string; timestamp: number }): number {
    const at = this.#view.loads.find(({ id }) => id === requestId)?.at ?? 0
    return Math.max(0, Math.round((timestamp - this.#began) * 1000) - at)
  }

  #pointedAt = 0
  /** Who last did something there is an agent: what the page asks then takes the keyboard from nobody. */
  get isAgents(): boolean {
    return this.#pointedAt > this.#pressedAt
  }

  async #point(pointer: WebPointer): Promise<void> {
    this.#pointedAt = Date.now()
    // One that is here does not tell by itself how large it is shown.
    const zoom =
      this.#isHere && this.isTouched
        ? await sightOf(this).then(
            ({ scale }) => scale,
            () => 1,
          )
        : this.zoom
    this.onPointer?.({ ...pointer, x: pointer.x * zoom, y: pointer.y * zoom })
  }

  #drawing = false
  #show(change: Partial<PageView>): void {
    this.#view = { ...this.#view, ...change }
    // A page that loads, or that logs in a loop, tells of hundreds of things in a moment, one by one.
    if (this.#drawing) return
    this.#drawing = true
    setTimeout(() => {
      this.#drawing = false
      for (const listener of this.#listeners) listener()
    }, DRAW_MS)
  }
}

/** What a tab keeps of an address. One that is too long is the same page as it begins, without what it was told to show. */
export function keptOf(url: string): string | undefined {
  const [address] = url.split("#", 1)
  return [url, address!, address!.split("?", 1)[0]!].find(({ length }) => length <= MOST_ADDRESS)
}

export const hostOf = (url: string): string => (URL.canParse(url) ? new URL(url).host : url)

/** In words, where there are some that help. `computer`: where the address was looked for. */
export function problemOf(problem: string, url: string, computer: string): string {
  const host = hostOf(url)
  if (/CONNECTION_(REFUSED|RESET|CLOSED)|EMPTY_RESPONSE|ADDRESS_UNREACHABLE/.test(problem))
    return isLocalAddress(url) ? `Nothing answers at ${host} on ${computer}` : `${host} does not answer`
  if (/BLOCKED_BY_CLIENT/.test(problem) && url.startsWith("file:")) return "Veynode's browser opens no files"
  if (/NAME_NOT_RESOLVED/.test(problem)) return `There is no ${host}`
  if (/INTERNET_DISCONNECTED/.test(problem)) return `${computer} is not connected to the internet`
  if (/TIMED_OUT/.test(problem)) return `${host} took too long to answer`
  if (/CERT_/.test(problem)) return `${host} cannot show that it is who it says`
  if (/INVALID_AUTH_CREDENTIALS/.test(problem)) return `${host} wants a name and a password`
  return problem.replace(/^net::/, "")
}

/** A picture where there is no video, or none yet: its number, and a JPEG. */
export async function pictureOf(bytes: Uint8Array): Promise<{ number: number; picture: ImageBitmap }> {
  const number = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0)
  const picture = await createImageBitmap(new Blob([bytes.slice(4)], { type: "image/jpeg" }))
  return { number, picture }
}
export const isVideo = (kind: number) => kind === WEB.frame

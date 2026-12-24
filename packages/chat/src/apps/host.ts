import { fieldMiddle, subscribeKeyboard, typingInFrame } from "@veynode/keyboard"
import { type AppPage, sandboxDocument } from "@veynode/protocol"

import { AppBridge, type AppHandlers, type ChatApp, type ChatEdit, textOf } from "./bridge"
import { firstHeight, heightInTalk, MOST } from "./inline"

/** The spec's CSS variables, filled from our tokens, so an app that uses them looks at home. */
const variables: Record<string, string> = {
  "--color-background-primary": "--background",
  "--color-background-secondary": "--muted",
  "--color-background-tertiary": "--secondary",
  "--color-background-inverse": "--primary",
  "--color-text-primary": "--foreground",
  "--color-text-secondary": "--muted-foreground",
  "--color-text-inverse": "--primary-foreground",
  "--color-text-info": "--primary",
  "--color-text-danger": "--destructive",
  "--color-border-primary": "--border",
  "--color-ring-primary": "--ring",
}
const fixed: Record<string, string> = {
  "--font-sans": '-apple-system, "PingFang SC", system-ui, sans-serif',
  "--border-radius-sm": "8px",
  "--border-radius-md": "10px",
  "--border-radius-lg": "16px",
}

/** What an App draws as it starts is on the screen this long after it says that it has. */
const DRAWN_MS = 100
/** A page that never says it is there, though the spec has it say so, is shown this long after it has loaded. */
const SILENT_MS = 2000
/** The sandbox's own small page is there long before. A browser does not say that a frame's address leads nowhere. */
const LATE_MS = 10_000
/** It has said how high it is when it has said nothing else for so long: as it starts it is often still empty. */
const SETTLED_MS = 300
/** It is looked at this often while it has not said it. */
const MUTE_MS = 2000

const NO_ORIGIN = "null"

type Slot = {
  box: HTMLElement
  /** As tall as what lies over the foot of the box: the home indicator, a browser's bar. */
  foot: HTMLElement
  /** The App put something into the composer. */
  onMessage: () => void
  /** It is in the conversation, and not in a place of its own. */
  inline?: Inline | undefined
}

type Inline = {
  /** On the screen. Elsewhere a browser does not draw it, and it cannot say how high it is. */
  isSeen: () => boolean
  /** The App wants to be seen beside the chat. */
  onExpand: () => void
}

/** `ready`: the App has started. Until then its frame is not seen: it is blank, and white for a moment in the dark. */
export type AppHostView = { status: "off" | "loading" | "ready" | "failed"; error?: string | undefined }

export type AppSource = Omit<
  AppHandlers,
  "onReady" | "onCall" | "onNote" | "onEdits" | "onTyping" | "onSize" | "onExpand" | "given"
> & {
  /** What the agent is to know. `pressed`: the person has pressed something in the App since its page loaded. */
  onNote: (text: string | null, pressed: boolean) => void
  /**
   * `pressed`: the person has just pressed something in the App, so it does not act by itself. `unasked`: it runs in
   * the conversation, and nobody has touched it yet. `starting`: since its page loaded the tool has not answered it.
   */
  onCall: (
    tool: string,
    args: Record<string, unknown>,
    how: { pressed: boolean; unasked: boolean; starting: boolean },
  ) => ReturnType<AppHandlers["onCall"]>
  /** The App's page, and the address of the sandbox it runs in. */
  onOpen: () => Promise<AppPage>
  /** What was kept for it (`onStored`), once it is open. Undefined: nothing is. */
  stored?: (() => Record<string, string>) | undefined
  /** Where the sandbox with that address is for this page. Undefined: nowhere, so the frame has it in itself. */
  sandbox: (url: string) => string | undefined
  /**
   * The px it is told to keep clear at each side. Many Apps take that for their own margin, and 0 leaves them none. One
   * that fills its place, like a map, still does.
   */
  margin: number
  /** How high it is in the conversation. Null: it is not to be shown there. */
  onHeight?: ((height: number | null) => void) | undefined
  /** Whether the person lets it use the microphone. Undefined: they were not asked. */
  mayListen: () => boolean | undefined
  /** It wants to use the microphone, and is in front of the person, who was not asked. */
  onAskToListen: () => void
  /** What the person pressed did not work, and the App cannot show it: it is out of sight, or has loaded again since. */
  onFail?: ((message: string) => void) | undefined
}

/**
 * One running App: its iframe, which is in the slot that shows it, or out of sight while none does, so that what the
 * person did in the App is still there when they come back. A browser without moveBefore() can only load it again: there
 * it goes, and its memory with it, until it is shown.
 *
 * The iframe is the sandbox's page (`sandboxResponse` of the protocol), on an origin of its own. Its messages count
 * only while it is on that origin: a page the App has led it to is not listened to. Where the sandbox is in the frame
 * itself, it has no origin, and it is the page around it that must not let an App lead its frame elsewhere (`frame-src`).
 */
export class AppHost {
  private frame: HTMLIFrameElement | undefined
  private page: AppPage | undefined
  /** Loaded with the first App that needs it. */
  private withStorage: typeof import("./storage").withStorage | undefined
  /** What the frame may do, by the spec's names. */
  private given: Record<string, object> = {}
  /** As messages from the frame name it. */
  private origin: string | undefined
  private slot: Slot | undefined
  private stopped = false
  /** We have the frame load, and it has not asked for the App's page yet. */
  private awaited = false
  private revealing: ReturnType<typeof setTimeout> | undefined
  private late: ReturnType<typeof setTimeout> | undefined
  private measuring: ReturnType<typeof setTimeout> | undefined
  /** It has its height in the conversation. */
  private measured = false
  /** So many of its calls have no answer yet. */
  private calls = 0
  /** The tools that have answered it since its page loaded. */
  private readonly answered = new Set<string>()
  /** Since then it has all it needs to draw what it is: see `firstHeight`. */
  private drawsFrom = 0
  /** The person has pressed something in it since its page loaded, wherever it was shown. */
  private pressed = false
  /** What it wants the agent to know since it started, though nobody has touched it. */
  private untold: { text: string | null } | undefined
  /** So high it was the last time it said it, wherever it was shown. */
  private said: number | undefined
  private view: AppHostView = { status: "off" }
  private readonly listeners = new Set<() => void>()
  private readonly bridge: AppBridge
  /** What this App is told besides what the spec has. */
  private more: Record<string, unknown> = {}
  private onEdits: ((path: string) => Promise<ChatEdit[]>) | undefined

  constructor(
    private app: ChatApp,
    private readonly source: AppSource,
  ) {
    this.bridge = new AppBridge(
      app,
      {
        ...source,
        onReady: () => {
          this.drawsFrom = Date.now()
          this.revealIn(DRAWN_MS)
          this.measureIn(MUTE_MS)
        },
        onSize: (height) => {
          this.said = height
          if (!this.slot?.inline) return
          if (this.measured) source.onHeight?.(heightInTalk(height) ?? MOST)
          else this.measureIn(SETTLED_MS)
        },
        onExpand: () => {
          const inline = this.slot?.inline
          if (!inline || !this.isPressed()) return false
          inline.onExpand()
          return true
        },
        onCall: async (tool, args) => {
          const pressed = this.isPressed()
          const { load } = this.bridge
          this.calls++
          const result = await source
            .onCall(tool, args, {
              pressed,
              unasked: !pressed && this.isUntouched(),
              starting: !this.answered.has(tool),
            })
            .finally(() => this.calls--)
          if (load === this.bridge.load) this.answered.add(tool)
          if (pressed && result.isError && (this.parked || load !== this.bridge.load))
            source.onFail?.(textOf(result.content))
          return result
        },
        onNote: (text) => {
          if (this.isUntouched()) this.untold = { text }
          else source.onNote(text, (this.pressed ||= this.isPressed()))
        },
        onLink: (url) => {
          this.mustBeTouched()
          source.onLink(url)
        },
        onMessage: (text) => {
          this.mustBeTouched()
          source.onMessage(text)
          this.slot?.onMessage()
        },
        onFiles:
          source.onFiles &&
          ((files) => {
            source.onFiles?.(files)
            this.slot?.onMessage()
          }),
        onEdits: (path) => this.onEdits?.(path),
        onTyping: (typing) => this.frame && typingInFrame(this.frame, typing),
        given: () => this.given,
      },
      (message) => this.post(message),
      () => ({
        theme: themeOf(),
        locale: navigator.language,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        platform: "web",
        styles: { variables: readVariables() },
        ...this.room(),
        ...this.edges(),
        ...this.more,
      }),
    )
  }

  /**
   * Tells one of Veynode's own Apps something of the conversation, now and whenever it starts. `onEdits` reads the texts
   * of the changes it is told of.
   */
  tell(more: Record<string, unknown>, onEdits = this.onEdits) {
    this.more = { ...this.more, ...more }
    this.onEdits = onEdits
    this.bridge.contextChanged(more)
  }

  /** The page has gone from light to dark, or back, or has another accent. */
  themeChanged() {
    this.bridge.contextChanged({ theme: themeOf(), styles: { variables: readVariables() } })
  }

  /** The person has said whether it may use the microphone. A frame is given it only as it loads. */
  microphoneChanged() {
    if (!this.frame || this.listens === "microphone" in this.given) return
    this.unload()
    this.place()
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  read = (): AppHostView => this.view

  /** The tool has gone on since. */
  update(app: ChatApp) {
    if (app === this.app) return
    this.app = app
    this.bridge.update(app)
  }

  /** Nobody shows it now. */
  get parked(): boolean {
    return this.slot === undefined
  }

  /** It has a place of its own on the page, and not one in the conversation. */
  get inFront(): boolean {
    return this.slot !== undefined && !this.slot.inline
  }

  attach(slot: Slot): () => void {
    this.slot = slot
    if (!slot.inline) this.used()
    // It comes from beside the chat, and says it again only if it is another height here.
    else if (this.bridge.ready) this.measureIn(MUTE_MS)
    if (this.view.status === "off" || this.view.status === "failed") this.start()
    this.place()
    // The foot goes as the keyboard comes, and changes as the phone is turned. After a keyboard its height is known.
    const tell = () => this.bridge.contextChanged(this.edges())
    const foot = new ResizeObserver(tell)
    foot.observe(slot.foot)
    const unsubscribe = subscribeKeyboard(tell)
    return () => {
      foot.disconnect()
      unsubscribe()
      if (this.slot !== slot) return
      this.slot = undefined
      // Runs while the leaving box is still in the document, so the frame can move, not load again.
      this.place()
    }
  }

  start = () => {
    this.show({ status: "loading" })
    window.addEventListener("message", this.listen)
    window.addEventListener("blur", this.left)
    const open = async () => {
      const page = await this.source.onOpen()
      if (this.source.stored && this.source.sandbox(page.url) !== page.url)
        // Without it the App runs all the same, and keeps nothing.
        this.withStorage = await import("./storage").then(
          (storage) => storage.withStorage,
          () => undefined,
        )
      return page
    }
    open().then(
      (page) => {
        if (this.stopped) return
        this.page = page
        this.place()
      },
      (error: Error) => this.show({ status: "failed", error: error.message }),
    )
  }

  /** Ends the App for good. */
  async stop() {
    this.stopped = true
    clearTimeout(this.revealing)
    clearTimeout(this.late)
    clearTimeout(this.measuring)
    window.removeEventListener("blur", this.left)
    await this.bridge.teardown()
    window.removeEventListener("message", this.listen)
    this.frame?.remove()
  }

  private post(message: unknown) {
    if (this.origin) this.frame?.contentWindow?.postMessage(message, this.origin === NO_ORIGIN ? "*" : this.origin)
  }

  private listen = (e: MessageEvent) => {
    if (!this.frame || e.source !== this.frame.contentWindow || e.origin !== this.origin) return
    const { method } = (e.data ?? {}) as { method?: unknown }
    if (method === "ui/notifications/sandbox-proxy-ready") {
      // Once for each time: an App could lead its frame to the sandbox's address with a policy of its own making.
      if (!this.awaited) return
      this.awaited = false
      clearTimeout(this.late)
      this.post({
        jsonrpc: "2.0",
        method: "ui/notifications/sandbox-resource-ready",
        params: { html: this.html() },
      })
    } else void this.bridge.receive(e.data)
  }

  /** With an origin of its own it has the browser's storage. */
  private html(): string {
    const { html = "" } = this.page ?? {}
    const stored = this.isItsOwn ? undefined : this.source.stored?.()
    return stored && this.withStorage ? this.withStorage(html, stored) : html
  }

  private place() {
    if (!this.page || this.stopped) return
    if (!this.slot && !("moveBefore" in Element.prototype)) {
      this.unload()
      return this.show({ status: "loading" })
    }
    const { frame } = this
    const box = (this.slot?.box ?? parking()) as HTMLElement & {
      moveBefore?: (node: Node, child: Node | null) => void
    }
    if (!frame || frame.parentElement !== box) {
      if (box.moveBefore && frame?.isConnected && box.isConnected) box.moveBefore(frame, null)
      else this.load(box, this.page)
    }
    if (this.slot) this.bridge.contextChanged(this.room())
    if (this.inFront && this.canListen && this.source.mayListen() === undefined) this.source.onAskToListen()
  }

  /** Only the node's address is an origin of this App alone. Elsewhere it would be ours, so there it has none. */
  private get isItsOwn(): boolean {
    return this.page !== undefined && this.source.sandbox(this.page.url) === this.page.url
  }
  /** It wants to use the microphone, which browsers give to no page without an origin. */
  private get canListen(): boolean {
    return this.page?.wantsMicrophone === true && this.isItsOwn
  }
  private get listens(): boolean {
    return this.canListen && this.source.mayListen() === true
  }

  private load(box: HTMLElement, page: AppPage) {
    this.unload()
    this.awaited = true
    this.show({ status: "loading" })
    this.frame = this.create(page)
    this.frame.style.opacity = "0"
    box.append(this.frame)
    this.late = setTimeout(() => {
      this.unload()
      // Its computer may have another address for it the next time.
      this.page = undefined
      this.show({ status: "failed", error: "The App does not answer" })
    }, LATE_MS)
  }

  private unload() {
    this.bridge.restart()
    this.said = undefined
    this.answered.clear()
    this.untold = undefined
    this.pressed = false
    clearTimeout(this.revealing)
    clearTimeout(this.late)
    clearTimeout(this.measuring)
    this.frame?.remove()
    this.frame = undefined
  }

  /** How it is shown, and the room it has: beside the chat all of that, in the conversation as much as it needs. */
  private room() {
    const { box, inline } = this.slot ?? {}
    const width = box?.clientWidth ?? 0
    return inline
      ? {
          displayMode: "inline",
          availableDisplayModes: ["inline", "fullscreen"],
          containerDimensions: { width, maxHeight: MOST },
        }
      : {
          displayMode: "fullscreen",
          availableDisplayModes: ["fullscreen"],
          containerDimensions: { width, height: box?.clientHeight ?? 0 },
        }
  }

  /** What it said last counts. */
  private measureIn(ms: number) {
    clearTimeout(this.measuring)
    if (!this.slot?.inline || this.measured) return
    this.measuring = setTimeout(() => {
      const { inline } = this.slot ?? {}
      if (!inline) return
      const seen = !document.hidden && inline.isSeen()
      const hasResult = this.app.result !== undefined
      if (!seen || !hasResult) this.drawsFrom = Date.now()
      const height = firstHeight({
        said: this.said,
        seen,
        hasResult,
        calls: this.calls > 0,
        ms: Date.now() - this.drawsFrom,
      })
      if (height === "wait") return this.measureIn(ms)
      this.measured = true
      this.source.onHeight?.(height)
    }, ms)
  }

  /** The person has just pressed something in it. What is pressed of ours counts too, but then it has no focus. */
  private isPressed = () => navigator.userActivation?.isActive !== false && document.activeElement === this.frame

  /** The focus went somewhere else: into the App, if somebody pressed it there. */
  private left = () => {
    if (!this.isPressed()) return
    this.pressed = true
    this.used()
  }
  /** From now on there is something in it to lose, and what it says is the person's doing. */
  private used() {
    this.frame?.removeAttribute("data-unused")
    const { untold } = this
    this.untold = undefined
    if (untold) this.source.onNote(untold.text, this.pressed)
  }
  /** It started by itself in the conversation, and nobody has done anything in it: it is only to be looked at. */
  private isUntouched = () => this.frame?.dataset.unused !== undefined
  private mustBeTouched() {
    if (this.isUntouched()) throw new Error("The person has not used the App yet")
  }

  /**
   * What the App has to keep clear of: its margin, and what lies over its foot. And, not of the spec, where in its page
   * iOS wants a field that takes focus (`fieldMiddle`): only the App itself can hold one there.
   */
  private edges() {
    const { margin } = this.source
    const middle = fieldMiddle()
    return {
      safeAreaInsets: {
        top: margin,
        right: margin,
        bottom: Math.max(margin, this.slot?.foot.offsetHeight ?? 0),
        left: margin,
      },
      ...(this.slot && middle !== undefined
        ? { "veynode/field-middle": Math.round(middle - this.slot.box.getBoundingClientRect().top) }
        : {}),
    }
  }

  private create({ url, mayCopy }: AppPage) {
    const frame = document.createElement("iframe")
    frame.title = this.app.title
    if (this.slot?.inline) frame.dataset.unused = ""
    const at = this.source.sandbox(url)
    const { isItsOwn, listens } = this
    this.origin = isItsOwn ? new URL(url).origin : NO_ORIGIN
    frame.setAttribute("sandbox", `allow-scripts allow-forms${isItsOwn ? " allow-same-origin" : ""}`)
    if (at === undefined) frame.srcdoc = sandboxDocument(url)
    else frame.src = at
    frame.referrerPolicy = "no-referrer"
    this.given = { ...(mayCopy && { clipboardWrite: {} }), ...(listens && { microphone: {} }) }
    frame.allow = [mayCopy ? "clipboard-write" : "", listens ? "microphone" : ""].filter(Boolean).join("; ")
    frame.style.cssText = "display:block;width:100%;height:100%;border:0"
    // First the sandbox has loaded, then the App in it. Or the browser's word that there is no sandbox.
    frame.addEventListener("load", () => {
      if (this.awaited || this.stopped || this.bridge.ready || this.view.status !== "loading") return
      this.revealIn(SILENT_MS)
    })
    return frame
  }

  private revealIn(ms: number) {
    clearTimeout(this.revealing)
    this.revealing = setTimeout(() => {
      if (this.frame) this.frame.style.opacity = ""
      this.show({ status: "ready" })
    }, ms)
  }

  private show(view: AppHostView) {
    this.view = view
    for (const listener of this.listeners) listener()
  }
}

/** Where the frames are that no place on the screen holds: they run on, out of sight. */
function parking() {
  const id = "parked-apps"
  const known = document.getElementById(id)
  if (known) return known
  const box = document.createElement("div")
  box.id = id
  box.inert = true
  box.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;visibility:hidden"
  document.body.append(box)
  return box
}

/** As @veynode/ui has it. */
const themeOf = () => (document.documentElement.classList.contains("dark") ? "dark" : "light")

function readVariables() {
  const root = getComputedStyle(document.documentElement)
  return {
    ...fixed,
    ...Object.fromEntries(
      Object.entries(variables).map(([name, token]) => [name, root.getPropertyValue(token).trim()]),
    ),
  }
}

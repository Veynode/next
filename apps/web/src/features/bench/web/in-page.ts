import type { PageElement, PageIcon } from "@veynode/protocol"

/**
 * What runs in the web page itself. Each function goes there as its own text, so it uses only what it is given and what
 * a page has: nothing of this module, and nothing that is imported.
 */
type SourceMap = {
  mappings?: string
  sources?: (string | null)[]
  sourceRoot?: string
  sections?: { offset: { line: number; column: number }; map: SourceMap }[]
}

/** The file and the line that this place in a script was made of, by its source map. All count from 0. */
export function originalOf(map: SourceMap, line: number, column: number): { source: string; line: number } | undefined {
  const section = map.sections?.findLast(
    ({ offset }) => offset.line < line || (offset.line === line && offset.column <= column),
  )
  if (map.sections) {
    if (!section) return undefined
    const { offset } = section
    return originalOf(section.map, line - offset.line, offset.line === line ? column - offset.column : column)
  }
  const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
  let [source, from] = [0, 0]
  let found: { source: string; line: number } | undefined
  const lines = (map.mappings ?? "").split(";")
  for (let at = 0; at <= line && at < lines.length; at++) {
    let place = 0
    for (const part of lines[at]!.split(",")) {
      const values: number[] = []
      let [value, shift] = [0, 0]
      for (const letter of part) {
        const digit = DIGITS.indexOf(letter)
        value += (digit & 31) * 2 ** shift
        shift += 5
        if (digit & 32) continue
        values.push(value % 2 ? -(value - 1) / 2 : value / 2)
        ;[value, shift] = [0, 0]
      }
      if (values.length === 0) continue
      place += values[0]!
      // What begins after the place we look for says nothing about it.
      if (at === line && place > column) return found
      if (values.length < 4) continue
      source += values[1]!
      from += values[2]!
      const name = map.sources?.[source]
      if (at === line && name) found = { source: `${map.sourceRoot ?? ""}${name}`, line: from }
    }
  }
  return found
}

/**
 * Says what an element is, for an agent that is to find it in the code. Its component and file are known where a page
 * runs in development.
 */
export async function describe(element: Element, original: typeof originalOf): Promise<PageElement> {
  const cut = (text: string, most: number) => (text.length > most ? `${text.slice(0, most)}…` : text)
  const found: { component?: string | undefined; source?: string | undefined } = {}

  const isOwn = (url: string) => !/node_modules|react-dom|react_jsx|jsx-(dev-)?runtime|react-stack|\/deps\//.test(url)
  /** Without what a dev server puts around the path of a file. */
  const plain = (url: string) =>
    decodeURIComponent(url)
      .replace(/^(webpack-internal|webpack|turbopack|rsc|file):\/{2,3}/, "")
      .replace(/^https?:\/\/[^/]+\//, "")
      .replace(/^(\([^)]*\)|_N_E|\[project\])\//, "")
      .replace(/^(\.|@fs)\//, "")
      .replace(/[?#].*$/, "")

  /** The place a line of a stack names, in the file it was written in. */
  const written = async (url: string, line: number, column: number) => {
    const last = `${plain(url)}:${line}`
    if (!/^https?:/.test(url)) return last
    try {
      // oxlint-disable-next-line no-restricted-globals -- The page's own files, asked for in that page.
      const get = fetch
      const code = await (await get(url)).text()
      const link = /\/\/[#@] sourceMappingURL=(\S+)\s*$/.exec(code.slice(-5_000_000))?.[1]
      if (!link) return last
      const map = (await (await get(new URL(link, url))).json()) as SourceMap
      const place = original(map, line - 1, column - 1)
      if (!place) return last
      // Some say only the name, as it is beside the script.
      const source = /[/:]/.test(place.source) ? plain(place.source) : plain(new URL(place.source, url).href)
      return `${source}:${place.line + 1}`
    } catch {
      return last
    }
  }

  type Fiber = {
    type: unknown
    return: Fiber | null
    _debugOwner?: Fiber & { name?: string }
    _debugStack?: { stack?: string }
    _debugSource?: { fileName: string; lineNumber: number }
  }
  const nameOf = (type: unknown): string | undefined => {
    if (typeof type === "function") return (type as { displayName?: string }).displayName ?? (type.name || undefined)
    const inner = type as { displayName?: string; render?: unknown; type?: unknown } | null
    if (typeof type !== "object" || !inner) return undefined
    return inner.displayName ?? nameOf(inner.render ?? inner.type)
  }
  const inReact = async (first: Fiber) => {
    let fiber: Fiber | null = first
    for (let steps = 0; fiber && steps < 40; steps++, fiber = fiber.return) {
      const { _debugSource: source, _debugStack: stack } = fiber
      found.component ??= nameOf(fiber._debugOwner?.type) ?? fiber._debugOwner?.name
      if (source) return void (found.source ??= `${source.fileName}:${source.lineNumber}`)
      for (const row of stack?.stack?.split("\n").slice(1) ?? []) {
        const [, url, line, column] =
          /\(?((?:https?|webpack-internal|file|rsc|about):.+?):(\d+):(\d+)\)?$/.exec(row.trim()) ?? []
        if (!url || !isOwn(url)) continue
        found.source = await written(url, Number(line), Number(column))
        return
      }
    }
    for (fiber = first; fiber && !found.component; fiber = fiber.return) found.component = nameOf(fiber.type)
  }

  try {
    for (let at: Element | null = element; at && !found.source; at = at.parentElement) {
      const own = at as unknown as Record<string, unknown>
      const key = Object.keys(at).find((name) => /^__react(Fiber|InternalInstance)\$/.test(name))
      const { loc } = (own.__svelte_meta ?? {}) as { loc?: { file: string; line: number } }
      const vue = (own.__vueParentComponent ?? {}) as { type?: { __file?: string; __name?: string; name?: string } }
      const said = at.getAttribute("data-astro-source-file")
      if (key) await inReact(own[key] as Fiber)
      else if (loc) found.source = `${loc.file}:${loc.line}`
      else if (vue.type?.__file)
        Object.assign(found, { source: vue.type.__file, component: vue.type.__name ?? vue.type.name })
      else if (said) found.source = `${said}:${at.getAttribute("data-astro-source-loc") ?? ""}`.replace(/:$/, "")
      if (key) break
    }
  } catch {
    // Nobody promises that these are there, or stay as they are.
  }

  const names = (one: Element) =>
    [...one.classList].filter((name) => /^[a-z][\w-]{1,40}$/i.test(name)).map((name) => `.${CSS.escape(name)}`)
  const isOnly = (selector: string) => document.querySelectorAll(selector).length === 1
  /** What finds it, as short as it can be. */
  const selectorOf = () => {
    let rest = ""
    for (let at: Element | null = element; at; at = at.parentElement) {
      const tag = at.localName
      const test = at.getAttribute("data-testid")
      const own = [
        ...(at.id ? [`#${CSS.escape(at.id)}`] : []),
        ...(test ? [`[data-testid="${CSS.escape(test)}"]`] : []),
        ...names(at).map((name) => `${tag}${name}`),
        tag,
      ]
      const short = own.find((one) => isOnly(one + rest))
      if (short) return short + rest
      const same = [...(at.parentElement?.children ?? [])].filter(({ localName }) => localName === tag)
      rest = ` > ${tag}${same.length > 1 ? `:nth-of-type(${same.indexOf(at) + 1})` : ""}${rest}`
    }
    return rest.replace(/^ > /, "")
  }

  const text = (element instanceof HTMLElement ? element.innerText : element.textContent)?.trim().replace(/\s+/g, " ")
  const shell = element.cloneNode(false) as Element
  const { width, height } = element.getBoundingClientRect()
  const style = getComputedStyle(element)
  const looks = [
    "color",
    "background-color",
    "font-size",
    "font-weight",
    "padding",
    "margin",
    "border-radius",
    "display",
    "gap",
  ]
  const usual = /^(0px|none|normal|auto|rgba\(0, 0, 0, 0\)|0)$/
  return {
    tag: element.localName,
    selector: selectorOf(),
    ...(text ? { text: cut(text, 200) } : {}),
    html: cut(shell.outerHTML.replace(/<\/[^>]*>$/, ""), 400),
    ...found,
    size: [Math.round(width), Math.round(height)],
    window: [innerWidth, innerHeight],
    styles: Object.fromEntries(
      looks.map((name) => [name, style.getPropertyValue(name)]).filter(([, value]) => value && !usual.test(value)),
    ),
  }
}

/** What a page that is watched from elsewhere tells, as its own window would show it: see `Told`. */
export type Told =
  /** Of the pointer, and whether the person can write where the focus is. */
  | { cursor: string }
  /** `isApart`: it is a frame of another site, which may have a field there or none. */
  | { field: boolean; isApart: boolean; keys: Keys }
  /** Where the person can write, before they press there: a phone shows its keyboard only in the press itself. */
  | { fields: Field[] }
  /** What a browser opens a window of its own for, which nobody would see there. */
  | { select: { options: { name: string; disabled: boolean }[]; chosen: number } }
  | { picks: { type: string; value: string } }
  /** What was pressed belongs to a sign-in. */
  | { signIn: SignIn }
  | { menu: PageMenu }
  /** One that knows no phones is shown smaller than it is, and the person can make a part of it larger. */
  | { zoom: number }

/**
 * What a sign-in in a page asks for: a name, a password or both, or a code. `site`: where it goes, which can be another
 * one than the page's when it is in a frame. `name`: what is written there already.
 */
export type SignIn = { site: string; name?: string | undefined; password: boolean; code: boolean }

/** What keyboard a field wants, as `inputmode` and `enterkeyhint` say it. */
export type Keys = { mode: string; enter: string }
/** Something to write in, where it is seen, in px of the page. */
export type Field = { left: number; top: number; right: number; bottom: number; keys: Keys }

/** What a right click or a long press was on, and what is selected there. `field`: the person can write in it. */
export type PageMenu = { link?: string | undefined; image?: string | undefined; text: string; field: boolean }

/** The name of what `watch` tells with, and of the world it runs in, where the page does not see it. */
export const TELL = "veynodeTell"

/** Runs in every page that is watched from elsewhere, before anything of its own. */
export function watch(tellName: string): void {
  const say = (told: Told) =>
    (globalThis as unknown as Record<string, (text: string) => void>)[tellName]?.(JSON.stringify(told))
  let cursor = ""
  let [field, isApart, wanted] = [false, false, ""]
  const world = globalThis as unknown as {
    veynodeAsked?: Element | undefined
    veynodeSignIn?: SignInFields | undefined
  }
  const within = (e: Event) => e.composedPath()[0] as Element

  if (window === top) {
    const zoom = () => say({ zoom: visualViewport?.scale ?? 1 })
    visualViewport?.addEventListener("resize", zoom)
    addEventListener("load", zoom)
    zoom()
  }
  addEventListener(
    "mousemove",
    (e) => {
      const at = within(e)
      if (!(at instanceof Element)) return
      const said = getComputedStyle(at).cursor
      const isText = said === "auto" && at.matches("input:not([type]), input[type=text], textarea, [contenteditable]")
      const now = said === "auto" ? (isText ? "text" : "default") : said
      if (now !== cursor) say({ cursor: (cursor = now) })
    },
    { capture: true, passive: true },
  )
  const isWritable = (at: Element | null): at is HTMLElement =>
    at instanceof HTMLTextAreaElement ||
    (at instanceof HTMLInputElement &&
      !/^(button|checkbox|radio|submit|reset|file|range|color|image|hidden)$/.test(at.type)) ||
    (at instanceof HTMLElement && at.isContentEditable)
  const keysOf = (at: Element | null): Keys => {
    if (!(at instanceof HTMLElement)) return { mode: "", enter: "" }
    const { type = "", min = "", pattern = "" } = at instanceof HTMLInputElement ? at : {}
    const own = /^(email|url|tel|search)$/.test(type) ? type : ""
    const digits = /^(\[0-9\]|\\d)[*+]?$/.test(pattern) ? "numeric" : ""
    // The one with numbers has no minus.
    const number = type === "number" && min !== "" && Number(min) >= 0 ? "decimal" : ""
    return {
      mode: at.inputMode || own || digits || number,
      enter: at.enterKeyHint || (own === "search" ? "search" : ""),
    }
  }
  if (window === top) {
    const [EVERY_MS, MOST] = [150, 40]
    let known = "[]"
    let reading: ReturnType<typeof setTimeout> | undefined
    const read = () => {
      reading = undefined
      const { offsetLeft = 0, offsetTop = 0, width = innerWidth, height = innerHeight } = visualViewport ?? {}
      const fields: Field[] = []
      for (const one of document.querySelectorAll("input, textarea, [contenteditable]:not([contenteditable=false])")) {
        if (fields.length === MOST) break
        if (!isWritable(one) || one.matches(":disabled, :read-only")) continue
        const box = one.getBoundingClientRect()
        const [left, top] = [Math.round(box.left - offsetLeft), Math.round(box.top - offsetTop)]
        const [right, bottom] = [Math.round(box.right - offsetLeft), Math.round(box.bottom - offsetTop)]
        if (right - left < 2 || bottom - top < 2 || right <= 0 || bottom <= 0 || left >= width || top >= height)
          continue
        // Something may lie over it, such as a menu.
        const x = (Math.max(0, left) + Math.min(width, right)) / 2 + offsetLeft
        const y = (Math.max(0, top) + Math.min(height, bottom)) / 2 + offsetTop
        const over = document.elementFromPoint(x, y)
        if (!over || !(one.contains(over) || over.closest("label")?.control === one)) continue
        fields.push({ left, top, right, bottom, keys: keysOf(one) })
      }
      const now = JSON.stringify(fields)
      if (now !== known) say({ fields })
      known = now
    }
    const soon = () => void (reading ??= setTimeout(read, EVERY_MS))
    for (const what of ["scroll", "resize", "load", "transitionend", "animationend", "focusin"])
      addEventListener(what, soon, { capture: true, passive: true })
    for (const what of ["scroll", "resize"]) visualViewport?.addEventListener(what, soon)
    new MutationObserver(soon).observe(document, {
      ...{ childList: true, subtree: true, attributes: true },
      attributeFilter: ["class", "style", "hidden", "open", "disabled", "readonly", "contenteditable", "type"],
    })
    soon()
  }
  const look = () => {
    let at = document.activeElement
    while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement
    const isField = isWritable(at)
    const keys = keysOf(isField ? at : null)
    const own = JSON.stringify(keys)
    // Of another site: nothing here is told what is in it, and it may be a field.
    const isFrame = at instanceof HTMLIFrameElement && !at.contentDocument
    if ((isField || isFrame) === field && isFrame === isApart && own === wanted) return
    ;[field, isApart, wanted] = [isField || isFrame, isFrame, own]
    say({ field, isApart, keys })
  }
  const seen = (one: HTMLInputElement) =>
    !one.disabled &&
    !one.readOnly &&
    one.offsetWidth > 1 &&
    one.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
    one.closest("[aria-hidden=true]") === null
  const is = (one: HTMLInputElement, word: string) =>
    (one.getAttribute("autocomplete") ?? "").toLowerCase().split(/\s+/).includes(word)
  const signInWith = (at: Element): SignInFields | undefined => {
    const field = at.closest("label")?.control ?? at
    if (!(field instanceof HTMLInputElement) || !seen(field)) return undefined
    if (is(field, "one-time-code")) return { code: field }
    // Many have no form: then it is the least there is around it with a password in it.
    let around: Element | null = field.form ?? field.parentElement
    while (!field.form && around?.parentElement && !around.querySelector("input[type=password]"))
      around = around.parentElement
    const inputs = [...(around?.querySelectorAll("input") ?? [])].filter(seen)
    const passwords = inputs.filter(({ type }) => type === "password")
    // Two are for a new one, which no password manager knows yet.
    if (passwords.length > 1 || passwords.some((one) => is(one, "new-password"))) return undefined
    const [password] = passwords
    const texts = inputs.filter(({ type }) => /^(text|email|tel)$/.test(type))
    const name =
      texts.find((one) => is(one, "username")) ??
      (password && texts.findLast((one) => inputs.indexOf(one) < inputs.indexOf(password)))
    return field === name || field === password ? { name, password } : undefined
  }
  addEventListener(
    "pointerdown",
    (e) => {
      const at = within(e)
      const fields = at instanceof Element ? signInWith(at) : undefined
      world.veynodeSignIn = fields
      const { host } = document.location
      if (!fields || !host) return
      const { name, password, code } = fields
      say({
        signIn: { site: host, name: name?.value, password: password !== undefined, code: code !== undefined },
      })
    },
    { capture: true, passive: true },
  )
  /** A finger that asked for a menu is still down. */
  let isHeld = false
  addEventListener("pointerdown", () => (isHeld = false), { capture: true, passive: true })
  // On a phone what was held is not pressed as well when the finger is lifted.
  addEventListener(
    "click",
    (e) => {
      if (!isHeld || !e.isTrusted) return
      isHeld = false
      e.preventDefault()
      e.stopImmediatePropagation()
    },
    true,
  )
  addEventListener("contextmenu", (e) => {
    const at = within(e)
    isHeld = !e.defaultPrevented
    // The page may have a menu of its own, and says so only after this.
    setTimeout(() => {
      if (e.defaultPrevented || !(at instanceof Element)) return
      const web = (url: string | undefined) => (url && /^https?:/.test(url) && url.length < 4000 ? url : undefined)
      const link = web(at.closest<HTMLAnchorElement>("a[href]")?.href)
      const image = at instanceof HTMLImageElement ? web(at.currentSrc) : undefined
      const field =
        (at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement) && !at.readOnly && !at.disabled
      const isWritten = field && !(at instanceof HTMLInputElement && at.type === "password")
      const text = isWritten
        ? at.value.slice(at.selectionStart ?? 0, at.selectionEnd ?? 0)
        : (getSelection()?.toString() ?? "")
      const isField = field || (at instanceof HTMLElement && at.isContentEditable)
      if (link || image || text || isField) say({ menu: { link, image, text: text.slice(0, 100_000), field: isField } })
    })
  })
  addEventListener("focusin", look, true)
  addEventListener("focusout", () => setTimeout(look), true)
  // All that is heard when the focus goes to a frame, or comes back from there.
  addEventListener("blur", () => setTimeout(look))
  addEventListener("focus", () => setTimeout(look))

  const ask = (e: Event) => {
    const select = within(e).closest?.("select")
    if (!select || select.multiple || select.size > 1 || select.disabled) return
    if (e instanceof KeyboardEvent && !["Enter", " "].includes(e.key)) return
    e.preventDefault()
    select.focus()
    world.veynodeAsked = select
    const options = [...select.options].map(({ label, disabled }) => ({ name: label, disabled }))
    say({ select: { options, chosen: select.selectedIndex } })
  }
  addEventListener("mousedown", ask, true)
  addEventListener("keydown", ask, true)
  addEventListener(
    "click",
    (e) => {
      const input = within(e)
      if (!(input instanceof HTMLInputElement) || input.disabled || input.readOnly) return
      if (!/^(date|datetime-local|month|week|time|color)$/.test(input.type)) return
      e.preventDefault()
      world.veynodeAsked = input
      say({ picks: { type: input.type, value: input.value } })
    },
    true,
  )
}

/** Gives the field that was asked for what the person chose: the number of an option, or a value. */
export function settle(chosen: number | string): void {
  const { veynodeAsked: asked } = globalThis as unknown as { veynodeAsked?: Element }
  if (asked instanceof HTMLSelectElement) asked.selectedIndex = Number(chosen)
  else if (asked instanceof HTMLInputElement) asked.value = String(chosen)
  asked?.dispatchEvent(new Event("input", { bubbles: true, composed: true }))
  asked?.dispatchEvent(new Event("change", { bubbles: true }))
}

type SignInFields = {
  name?: HTMLInputElement | undefined
  password?: HTMLInputElement | undefined
  code?: HTMLInputElement | undefined
}

/** Goes to a field of the sign-in that was pressed last, for what the person has written for it. False: it is gone. */
export function goTo(which: keyof SignInFields): boolean {
  const field = (globalThis as unknown as { veynodeSignIn?: SignInFields }).veynodeSignIn?.[which]
  if (!field?.isConnected) return false
  field.focus()
  field.select()
  return (field.getRootNode() as Document | ShadowRoot).activeElement === field
}

/**
 * How a page ends where it is seen. `stands`: something to read or to press keeps standing at its foot, where the line
 * of a phone would lie on it; what only scrolls by there does not. `ground`: the color it would go on with below.
 * `page`: another one for each document and address.
 */
export type Foot = { stands: boolean; ground: string; page: string }

/** `below`: so much higher the page can be, in px of the screen. Undefined: there is no page yet. */
export function footOf(below: number): Foot | undefined {
  if (document.URL === "about:blank" || !visualViewport) return undefined
  const { offsetLeft, offsetTop, width, height, scale } = visualViewport
  const [middle, end] = [offsetLeft + width / 2, offsetTop + height]
  const root = document.documentElement
  const colorOf = (element: Element | null) => (element ? getComputedStyle(element).backgroundColor : "transparent")
  const outOf = (element: Element): Element | null =>
    element.parentElement ?? (element.getRootNode() as Partial<ShadowRoot>).host ?? null
  const isHeld = (element: Element) => {
    const { position, bottom } = getComputedStyle(element)
    // The body is held so while a dialog is open, and that says nothing of what is in it.
    return element !== document.body && (position === "fixed" || (position === "sticky" && bottom !== "auto"))
  }
  const scrolls = (element: Element) => {
    for (let at: Element | null = element; at && at !== root; at = outOf(at)) {
      if (at.scrollHeight > at.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(at).overflowY)) return true
      if (isHeld(at)) return false
    }
    const page = document.scrollingElement ?? root
    // Not one that would just fit if it were higher: it would go to and fro.
    return page.scrollHeight > page.clientHeight + below / scale + 1
  }
  /** The line, with some room around it. */
  const line = { left: middle - 75 / scale, right: middle + 75 / scale, top: end - 20 / scale }
  const isOnLine = ({ left, right, top, bottom }: DOMRect) =>
    left < line.right && right > line.left && bottom > line.top && top < end
  const isContent = (element: Element) => {
    const part = element.closest(
      "a, button, input, select, textarea, label, summary, svg, img, [role=button], [role=tab], [contenteditable]",
    )
    if (part) {
      const box = part.getBoundingClientRect()
      // Not a picture or a link that the whole page is made of.
      if (box.height < height / 4 && isOnLine(box)) return true
    }
    return [...element.childNodes].some((node) => {
      if (!(node instanceof Text) || !node.data.trim()) return false
      const range = document.createRange()
      range.selectNodeContents(node)
      return [...range.getClientRects()].some(isOnLine)
    })
  }
  const drawnAt = (x: number, y: number) => {
    let at = document.elementFromPoint(x, y)
    for (;;) {
      const inner = at?.shadowRoot?.elementFromPoint(x, y)
      if (!inner || inner === at) return at
      at = inner
    }
  }
  const under = new Set<Element>()
  for (let x = line.left; x <= line.right; x += 10 / scale)
    for (const y of [3, 10, 17]) {
      const at = drawnAt(x, end - y / scale)
      if (at) under.add(at)
    }
  const viewport = [...document.querySelectorAll<HTMLMetaElement>('meta[name="viewport" i]')].at(-1)
  // One that was made for it keeps clear by itself.
  const isMadeForIt = /viewport-fit\s*=\s*cover/i.test(viewport?.content ?? "")
  const stands = !isMadeForIt && [...under].some((element) => !scrolls(element) && isContent(element))

  /** Not a button or a row that only goes by there. */
  const isGround = (element: Element) => {
    const box = element.getBoundingClientRect()
    const isWide = box.left <= offsetLeft + 1 && box.right >= offsetLeft + width - 1
    return isWide && (box.height >= height / 2 || !scrolls(element))
  }
  const said = getComputedStyle(root).colorScheme
  const schemes =
    said === "normal" ? document.querySelector<HTMLMetaElement>('meta[name="color-scheme" i]')?.content : said
  const isDark =
    schemes?.includes("dark") === true &&
    (!schemes.includes("light") || matchMedia("(prefers-color-scheme: dark)").matches)
  const own = colorOf(root)
  // From the lowest one up: what a browser draws under every page, the page's own, and what stands on that.
  const colors = [
    isDark ? "#121212" : "#fff",
    own === "rgba(0, 0, 0, 0)" ? colorOf(document.body) : own,
    ...document
      .elementsFromPoint(middle, end - 1)
      .filter(isGround)
      .map(colorOf)
      .reverse(),
  ]
  const pen = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true })
  if (!pen) return undefined
  for (const color of colors) {
    pen.fillStyle = color
    pen.fillRect(0, 0, 1, 1)
  }
  const [red, green, blue] = pen.getImageData(0, 0, 1, 1).data
  const [address] = document.URL.split("#")
  return { stands, ground: `rgb(${red} ${green} ${blue})`, page: `${performance.timeOrigin} ${address}` }
}

/** Whether the person can write in it. */
export function isField(element: Element | null): boolean {
  const at = element?.closest("input, textarea, [contenteditable]")
  if (at instanceof HTMLInputElement)
    return !/^(button|checkbox|radio|submit|reset|file|range|color|image)$/.test(at.type)
  return at instanceof HTMLTextAreaElement || (at instanceof HTMLElement && at.isContentEditable)
}

/**
 * What is selected goes on to this place of what is seen. `isFirst`: there is a word of it, which stays in it whichever
 * way that is.
 */
export function selectTo(x: number, y: number, isFirst: boolean): void {
  const selection = getSelection()
  const { offsetLeft = 0, offsetTop = 0 } = visualViewport ?? {}
  const to = document.caretPositionFromPoint(x + offsetLeft, y + offsetTop)
  if (!selection || selection.rangeCount === 0 || !to) return
  const { startContainer, startOffset, endContainer, endOffset } = selection.getRangeAt(0)
  if (isFirst) {
    const isBefore = selection.getRangeAt(0).comparePoint(to.offsetNode, to.offset) < 0
    selection.collapse(isBefore ? endContainer : startContainer, isBefore ? endOffset : startOffset)
  }
  selection.extend(to.offsetNode, to.offset)
}

/** What is selected, also in a field. */
export function selected(): string {
  type Inner = { shadowRoot?: ShadowRoot | null; contentDocument?: Document | null }
  let at: Element | null = document.activeElement
  for (;;) {
    const { shadowRoot, contentDocument } = (at ?? {}) as Inner
    const inner = (shadowRoot ?? contentDocument)?.activeElement
    if (!inner) break
    at = inner
  }
  // In a frame it is another window's `HTMLInputElement`.
  const { value, selectionStart: from, selectionEnd: to } = (at ?? {}) as Partial<HTMLInputElement>
  if (typeof value === "string" && typeof from === "number") return value.slice(from, to ?? undefined)
  return (at?.ownerDocument ?? document).getSelection()?.toString() ?? ""
}

/** A `<link rel="icon">` as it stands there. */
export type Named = { href: string; type: string; sizes: string; media: string }

/** What a page names as its icons, as JSON, as soon as that is something else than `known`. */
export async function iconsOf(known: string | undefined): Promise<string> {
  if (document.readyState === "loading")
    await new Promise((done) => document.addEventListener("DOMContentLoaded", done, { once: true }))
  const read = () => {
    const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel~="icon" i][href]')]
    const icons = links.map(({ href, type, sizes, media }) => ({ href, type, sizes: String(sizes), media }))
    return JSON.stringify({ at: document.URL.replace(/[?#].*/s, ""), icons })
  }
  const now = read()
  if (now !== known) return now
  return await new Promise((done) => {
    const observer = new MutationObserver(() => {
      const now = read()
      if (now === known) return
      observer.disconnect()
      done(now)
    })
    observer.observe(document.head ?? document, {
      ...{ childList: true, subtree: true, attributes: true, attributeFilter: ["href", "rel", "media"] },
    })
  })
}

/** Draws an icon, given as a data URL, as a small PNG. Null: it is no picture, or there is nothing on it. */
export async function drawIcon(file: string): Promise<PageIcon | null> {
  const [LARGEST, MOST] = [64, 2048]
  const [, type = "", isBase64, data = ""] = /^data:([^;,]*)(?:;(?!base64)[^;,]*)*(;base64)?,(.*)$/s.exec(file) ?? []
  const bytes = isBase64 ? atob(data) : unescape(encodeURIComponent(decodeURIComponent(data)))
  /** What the page allows itself does not hold this one back, but it cannot read a drawing. */
  const bitmap = () => createImageBitmap(new Blob([Uint8Array.from(bytes, (one) => one.charCodeAt(0))], { type }))
  const drawing = () =>
    new Promise<HTMLImageElement>((done, fail) => {
      const image = new Image(LARGEST, LARGEST)
      image.onload = () => done(image)
      image.onerror = () => fail(new Error("This is no picture"))
      image.src = `data:${type};base64,${btoa(bytes)}`
    })
  try {
    const picture = type === "image/svg+xml" ? await drawing() : await bitmap()
    const isDrawing = picture instanceof HTMLImageElement
    const [width, height] = isDrawing ? [picture.naturalWidth, picture.naturalHeight] : [picture.width, picture.height]
    if (Math.max(width, height) > MOST) return null
    // A small one stays as it is: it would only be larger to send.
    const side = isDrawing ? LARGEST : Math.min(LARGEST, Math.max(width, height))
    const scale = side / Math.max(width, height, 1)
    const [w, h] = width && height ? [width * scale, height * scale] : [side, side]
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = side
    const pen = canvas.getContext("2d", { willReadFrequently: true })!
    pen.imageSmoothingQuality = "high"
    pen.drawImage(picture, (side - w) / 2, (side - h) / 2, w, h)
    const { data: px } = pen.getImageData(0, 0, side, side)
    let [all, dark, light] = [0, 0, 0]
    for (let at = 0; at < px.length; at += 4) {
      const [red, green, blue, solid] = [px[at]!, px[at + 1]!, px[at + 2]!, px[at + 3]!]
      const shine = 0.2126 * red + 0.7152 * green + 0.0722 * blue
      all += solid
      if (shine < 70) dark += solid
      if (shine > 210) light += solid
    }
    if (all === 0) return null
    const png = canvas.toDataURL("image/png")
    return dark > all * 0.97 ? { png, ink: "dark" } : light > all * 0.97 ? { png, ink: "light" } : { png }
  } catch {
    return null
  }
}

/**
 * Whether the page brings in by itself what changes in its files, and whether the person would lose something they wrote
 * in it. A text that a framework filled in counts as well: nothing tells the two apart until its field is left.
 */
export function renewal(): { isLive: boolean; isWritten: boolean } {
  const from = [
    ...performance.getEntriesByType("resource").map(({ name }) => name),
    ...[...document.scripts].map(({ src }) => src),
  ]
  const isLive =
    from.some((url) =>
      /\/@vite\/client|hmr-client|webpack-hmr|\/_bun\/client|\/browser-sync\/|livereload\.js/.test(url),
    ) || Object.keys(globalThis).some((name) => name.startsWith("webpackHotUpdate"))
  const isWritten = [
    ...document.querySelectorAll<HTMLElement>("input, textarea, [contenteditable]:not([contenteditable=false])"),
  ].some((field) => {
    if (!field.checkVisibility()) return false
    if (field instanceof HTMLTextAreaElement) return !field.readOnly && !field.disabled && field.value !== ""
    if (!(field instanceof HTMLInputElement)) return field.textContent?.trim() !== ""
    if (field.readOnly || field.disabled || /^(button|submit|reset|image|range|color|hidden)$/.test(field.type))
      return false
    if (!/^(checkbox|radio)$/.test(field.type)) return field.value !== ""
    // Many a page ticks its own by a script, and the browser knows those that a person did.
    return field.checked !== field.defaultChecked && field.matches(":user-valid, :user-invalid")
  })
  return { isLive, isWritten }
}

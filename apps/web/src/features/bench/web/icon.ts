import { isLocalAddress, MOST_ICON, type PageIcon } from "@veynode/protocol"

import { drawIcon, iconsOf, type Named } from "./in-page"

type Ask = <T>(method: string, params: object) => Promise<T>
type Evaluated<T> = { result: { value?: T } }

/** A page that counts something on its icon, or that has one that moves, is heard so often at most. */
const REST_MS = 5_000
/** One without an icon may be about to name one, once its scripts run. */
const SOON_MS = 300
/** So much of a file is read. Some have all sizes up to 256 px in one, and that is still less. */
const MOST_BYTES = 400_000
const MOST_TRIES = 3
/** In px, for the one in a tab of a phone, which has three for each. */
const WANTED = 60

/**
 * Tells what a page has as its icon, and each other one after that, for as long as it is this page. Null: it has none.
 * Its own browser gets the picture and draws it: `localhost` and a sign-in are those of that one, a site does not hear
 * who looks from where, and what it sends is only ever opened where the page itself is.
 */
export async function followIcon(ask: Ask, frameId: string, tell: (icon: PageIcon | null) => void): Promise<never> {
  let known: string | undefined
  let told: PageIcon | null | undefined
  // Apart from what the page runs, which could say that it is one of this computer.
  const contextId = await worldIn(ask, frameId)
  for (;;) {
    // The answer comes when there is something new to say. When the page becomes another one, this is what fails.
    const { result } = await ask<Evaluated<string>>("Runtime.evaluate", {
      ...{ expression: `(${iconsOf.toString()})(${JSON.stringify(known)})`, contextId },
      ...{ awaitPromise: true, returnByValue: true },
    })
    known = result.value ?? "{}"
    const icon = await iconOf(ask, frameId, JSON.parse(known) as { at?: string; icons?: Named[] })
    if (icon !== undefined && (told === undefined || icon?.png !== told?.png)) tell((told = icon))
    await new Promise((done) => setTimeout(done, icon ? REST_MS : SOON_MS))
  }
}

async function worldIn(ask: Ask, frameId: string): Promise<number> {
  const world = { frameId, worldName: "Veynode's icon" }
  return (await ask<{ executionContextId: number }>("Page.createIsolatedWorld", world)).executionContextId
}

/** Undefined: there is no page to speak of. */
async function iconOf(ask: Ask, frameId: string, { at, icons = [] }: { at?: string; icons?: Named[] }) {
  if (at === undefined || !/^https?:/.test(at)) return undefined
  for (const url of candidates(at, icons)) {
    const icon = await read(ask, frameId, url).catch(() => null)
    if (icon) return icon
  }
  return null
}

/** The addresses to try, the best first. */
export function candidates(at: string, icons: Named[]): string[] {
  const rank = ({ href, type, sizes }: Named) => {
    if (type === "image/svg+xml" || /\.svg($|[?#])/.test(href)) return 0
    const size = Math.max(0, ...sizes.split(/\s+/).map((one) => Number.parseInt(one, 10) || 0))
    // One that says nothing of its size is mostly a file with several.
    return size >= WANTED ? 1 + size / 10_000 : size === 0 ? 2 : 4 - size / 100
  }
  const isLight = icons.filter(({ media }) => !/scheme:\s*dark/.test(media))
  const named = (isLight.length > 0 ? isLight : icons).toSorted((a, b) => rank(a) - rank(b)).slice(0, MOST_TRIES)
  // An empty one is how a page says that it wants none.
  const wantsNone = named.some(({ href }) => /^data:,?$/.test(href))
  const usual = wantsNone ? [] : [new URL("/favicon.ico", at).href]
  return [...new Set([...named.map(({ href }) => href), ...usual])].filter((url) => mayAsk(at, url))
}

/**
 * What asks for it is not held back as the page itself is: one from the web would reach what runs on the computer it is
 * shown on, or beside that.
 */
function mayAsk(at: string, url: string): boolean {
  if (url.startsWith("data:image/")) return true
  if (!/^https?:/.test(url)) return false
  if (isLocalAddress(at) || new URL(url).host === new URL(at).host) return true
  return url.startsWith("https:") && !isLocalAddress(url)
}

type Loaded = { resource: { success: boolean; stream?: string; headers?: Record<string, string> } }
type Part = { data: string; base64Encoded?: boolean; eof: boolean }

async function read(ask: Ask, frameId: string, url: string): Promise<PageIcon | null> {
  const file = url.startsWith("data:") ? url : await load(ask, frameId, url)
  if (!file) return null
  const contextId = await worldIn(ask, frameId)
  const { result } = await ask<Evaluated<PageIcon | null>>("Runtime.evaluate", {
    ...{ expression: `(${drawIcon.toString()})(${JSON.stringify(file)})`, contextId },
    ...{ awaitPromise: true, returnByValue: true },
  })
  return result.value && result.value.png.length <= MOST_ICON ? result.value : null
}

/** As a data URL. Null: there is no picture there, or a very large one. */
async function load(ask: Ask, frameId: string, url: string): Promise<string | null> {
  const options = { disableCache: false, includeCredentials: true }
  const { resource } = await ask<Loaded>("Network.loadNetworkResource", { frameId, url, options })
  const { success, stream: handle, headers = {} } = resource
  if (handle === undefined) return null
  try {
    const said = (name: string) => Object.entries(headers).find(([one]) => one.toLowerCase() === name)?.[1] ?? ""
    const type = said("content-type").split(";")[0]!.trim()
    // Where one has to sign in first there is a page in its place.
    if (!success || type.startsWith("text/html") || Number(said("content-length")) > MOST_BYTES) return null
    let bytes = ""
    for (;;) {
      const { data, base64Encoded, eof } = await ask<Part>("IO.read", { handle, size: MOST_BYTES })
      bytes += base64Encoded ? atob(data) : String.fromCharCode(...new TextEncoder().encode(data))
      if (bytes.length > MOST_BYTES) return null
      if (eof) break
    }
    return bytes && `data:${/^image\/[\w.+-]+$/.test(type) ? type : "image/x-icon"};base64,${btoa(bytes)}`
  } finally {
    ask("IO.close", { handle }).catch(() => {})
  }
}

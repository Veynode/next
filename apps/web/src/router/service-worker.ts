/**
 * The service worker: keeps the app on the device, so that it opens at once and without a network. It answers only for
 * what the build made, and for `stream/`, where a player gets a video of a chat in parts: these it asks the page for,
 * which has the connection (data/streams.ts). What the node, the relay and the account service say goes past it.
 *
 * The build writes it as `sw.js` with these three in front (vite.config.ts), so with every build it is another worker
 * with files of its own. That one takes over at once: a page that is open goes on with its own files, which are kept
 * until the build after that, and keep-app.ts loads it anew when it is a good moment.
 */
declare const BUILD: string
/** What a page needs to start and to show a chat. The rest is kept once it was used. */
declare const FILES: readonly string[]
/** What a gateway's page needs besides, where the same build is a computer's page too. */
declare const GATEWAY_FILES: readonly string[]

interface WorkerEvent extends Event {
  waitUntil(work: Promise<unknown>): void
}
interface WorkerFetch extends WorkerEvent {
  readonly request: Request
  readonly clientId: string
  respondWith(response: Promise<Response>): void
}
interface WorkerPush extends WorkerEvent {
  readonly data: { json(): unknown } | null
}
interface WorkerClick extends WorkerEvent {
  readonly notification: Notification
}
/** `to`: the last byte that is wanted. The page answers with a `Part`, or null. */
type Ask = { stream: string; from: number; to: number | undefined }
type Part = { data: ArrayBuffer; bytes: number; mimeType: string } | null
interface WorkerPage {
  readonly url: string
  readonly visibilityState: DocumentVisibilityState
  focus(): Promise<unknown>
  postMessage(message: { open: string; take?: string | undefined; task?: string | undefined }): void
  postMessage(message: Ask, ports: MessagePort[]): void
}
interface WorkerScope {
  readonly location: Location
  readonly navigator: { setAppBadge?(count: number): Promise<void> }
  readonly registration: Pick<ServiceWorkerRegistration, "showNotification" | "getNotifications">
  readonly clients: {
    claim(): Promise<void>
    get(id: string): Promise<WorkerPage | undefined>
    matchAll(which: { type: "window"; includeUncontrolled: true }): Promise<WorkerPage[]>
    openWindow(url: string): Promise<unknown>
  }
  skipWaiting(): Promise<void>
  addEventListener(type: "install" | "activate", listener: (event: WorkerEvent) => void): void
  addEventListener(type: "fetch", listener: (event: WorkerFetch) => void): void
  addEventListener(type: "push", listener: (event: WorkerPush) => void): void
  addEventListener(type: "notificationclick", listener: (event: WorkerClick) => void): void
}
const worker = self as unknown as WorkerScope

/** The one that starts at every address. */
const DOCUMENT = "404.html"
/** Where the app is on its host. */
const BASE = new URL("./", worker.location.href).pathname
const STREAM = `${BASE}stream/`
const PREFIX = "veynode-app-"
const CACHE = PREFIX + BUILD
/** Those of this app, in the order they were made. What else is at veynode.com has caches of its own. */
const builds = async () => (await caches.keys()).filter((name) => name.startsWith(PREFIX))

/** Whether it is a gateway's: the gateway marks it (data/hosted.ts). */
async function keepDocument(cache: Cache): Promise<boolean> {
  const response = await fetch(DOCUMENT, { cache: "reload" })
  if (!response.ok) throw new Error(`${DOCUMENT}: ${response.status}`)
  // A host may send it from another address, and a browser takes no such answer for a page: a copy does not know that.
  const html = await response.text()
  await cache.put(DOCUMENT, new Response(html, { headers: response.headers }))
  return html.includes('<meta name="veynode-gateway"')
}

async function install() {
  const cache = await caches.open(CACHE)
  // The files' names are their content, so what the browser has of them already will do.
  await Promise.all([
    cache.addAll([...FILES]),
    keepDocument(cache).then((isGateway) => (isGateway ? cache.addAll([...GATEWAY_FILES]) : undefined)),
  ])
  await worker.skipWaiting()
}

/** The build before this one stays, for the pages that are still open. */
async function activate() {
  const others = (await builds()).filter((name) => name !== CACHE)
  await Promise.all(others.slice(0, -1).map((name) => caches.delete(name)))
  await worker.clients.claim()
}

const page = async (request: Request) => (await caches.match(DOCUMENT, { cacheName: CACHE })) ?? fetch(request)

async function file(event: WorkerFetch) {
  const { request } = event
  for (const cacheName of await builds()) {
    const kept = await caches.match(request, { cacheName, ignoreVary: true })
    if (kept) return kept
  }
  const response = await fetch(request)
  if (response.ok) {
    const copy = response.clone()
    event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)))
  }
  return response
}

/**
 * What a player reads next. It gets no more than one part, and asks for the one after that by itself: an answer that went
 * on for as long as somebody watches would end with the worker, which browsers stop when it seems to do nothing.
 */
async function part({ request, clientId }: WorkerFetch): Promise<Response> {
  const stream = new URL(request.url).pathname.slice(STREAM.length)
  // A page asks so whether this worker knows of streams.
  if (!stream) return new Response(null, { status: 204 })
  const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get("range") ?? "") ?? []
  const page = await worker.clients.get(clientId)
  if (from === undefined || !page) return new Response(null, { status: from === undefined ? 416 : 404 })
  const { port1, port2 } = new MessageChannel()
  const answer = new Promise<Part>((resolve) => (port1.onmessage = ({ data }: MessageEvent<Part>) => resolve(data)))
  page.postMessage({ stream, from: Number(from), to: to ? Number(to) : undefined }, [port2])
  const found = await answer
  port1.close()
  if (!found) return new Response(null, { status: 404 })
  const { data, bytes, mimeType } = found
  const headers = {
    "Content-Type": mimeType,
    "Content-Length": String(data.byteLength),
    "Content-Range": `bytes ${from}-${Number(from) + data.byteLength - 1}/${bytes}`,
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-store",
  }
  return new Response(data, { status: 206, headers })
}

worker.addEventListener("install", (event) => event.waitUntil(install()))
worker.addEventListener("activate", (event) => event.waitUntil(activate()))
worker.addEventListener("fetch", (event) => {
  const { request } = event
  const { origin, pathname } = new URL(request.url)
  if (request.method !== "GET" || origin !== worker.location.origin) return
  if (pathname.startsWith(`${BASE}assets/`)) event.respondWith(file(event))
  else if (pathname.startsWith(STREAM)) event.respondWith(part(event))
  // An address of the app has no file extension.
  else if (request.mode === "navigate" && !pathname.startsWith(`${BASE}api/`) && !/\.\w+$/.test(pathname))
    event.respondWith(page(request))
})

/** A computer says something of a chat (`Notice` of the protocol). A browser wants to see something for each push. */
async function show({ data }: WorkerPush) {
  let said: { sessionId?: string; title?: string; body?: string; take?: string; task?: string } = {}
  try {
    said = (data?.json() ?? {}) as typeof said
  } catch {
    // It is shown all the same.
  }
  const { sessionId = "", title = "Veynode", body = "", take, task } = said
  const tag = task ?? sessionId
  // The next one of a chat takes the place of the one before, and is heard too.
  const about = {
    body,
    tag,
    renotify: tag !== "",
    icon: `${BASE}icon-192.png`,
    data: { sessionId, take, task },
  }
  await worker.registration.showNotification(title, about)
  const shown = await worker.registration.getNotifications()
  await worker.navigator.setAppBadge?.(shown.length)
}

/** Opens the chat, or the scheduled task it is a run of, in a page that is there or in a new one. That goes on to what is to be done by hand (`take`). */
async function open({ notification }: WorkerClick) {
  notification.close()
  type About = { sessionId?: string; take?: string; task?: string }
  const { sessionId = "", take, task } = (notification.data ?? {}) as About
  const pages = await worker.clients.matchAll({ type: "window", includeUncontrolled: true })
  const ours = pages.filter(({ url }) => new URL(url).pathname.startsWith(BASE))
  const page = ours.find(({ visibilityState }) => visibilityState === "visible") ?? ours[0]
  const at = take === undefined ? "" : `?take=${encodeURIComponent(take)}`
  const there =
    task !== undefined && take === undefined
      ? `scheduled/${encodeURIComponent(task)}`
      : sessionId && `s/${encodeURIComponent(sessionId)}${at}`
  if (!page) return void (await worker.clients.openWindow(BASE + there))
  if (there) page.postMessage({ open: sessionId, take, task })
  await page.focus()
}

worker.addEventListener("push", (event) => event.waitUntil(show(event)))
worker.addEventListener("notificationclick", (event) => event.waitUntil(open(event)))

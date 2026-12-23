/**
 * The service worker: keeps the app on the device, so that it opens at once and without a network. It answers only for
 * what the build made. What the node, the relay and the account service say goes past it.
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
  respondWith(response: Promise<Response>): void
}
interface WorkerScope {
  readonly location: Location
  readonly clients: { claim(): Promise<void> }
  skipWaiting(): Promise<void>
  addEventListener(type: "install" | "activate", listener: (event: WorkerEvent) => void): void
  addEventListener(type: "fetch", listener: (event: WorkerFetch) => void): void
}
const worker = self as unknown as WorkerScope

/** The one that starts at every address. */
const DOCUMENT = "404.html"
/** Where the app is on its host. */
const BASE = new URL("./", worker.location.href).pathname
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

worker.addEventListener("install", (event) => event.waitUntil(install()))
worker.addEventListener("activate", (event) => event.waitUntil(activate()))
worker.addEventListener("fetch", (event) => {
  const { request } = event
  const { origin, pathname } = new URL(request.url)
  if (request.method !== "GET" || origin !== worker.location.origin) return
  if (pathname.startsWith(`${BASE}assets/`)) event.respondWith(file(event))
  // An address of the app has no file extension.
  else if (request.mode === "navigate" && !pathname.startsWith(`${BASE}api/`) && !/\.\w+$/.test(pathname))
    event.respondWith(page(request))
})

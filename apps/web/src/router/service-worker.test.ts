import { beforeAll, beforeEach, expect, test } from "bun:test"

const HERE = "https://veynode.test"
const BASE = `${HERE}/next/`
const urlOf = (request: Request | string) => new URL(typeof request === "string" ? request : request.url, BASE).href

class FakeCache {
  readonly kept = new Map<string, Response>()
  put = async (request: Request | string, response: Response) => void this.kept.set(urlOf(request), response)
  match = async (request: Request | string) => this.kept.get(urlOf(request))?.clone()
  addAll = async (paths: string[]) => {
    for (const path of paths) await this.put(path, await fetch(path))
  }
}

const builds = new Map<string, FakeCache>()
const caches = {
  open: async (name: string) => builds.get(name) ?? builds.set(name, new FakeCache()).get(name)!,
  keys: async () => [...builds.keys()],
  delete: async (name: string) => builds.delete(name),
  match: async (request: Request | string, { cacheName }: { cacheName?: string } = {}) => {
    for (const [name, cache] of builds) {
      const found = (cacheName ?? name) === name && (await cache.match(request))
      if (found) return found
    }
    return undefined
  },
}

let online = true
let isGateway = false
const asked: string[] = []
const listeners: Record<string, (event: object) => void> = {}

/** What the worker does with an event, once all of it is done. `undefined`: it leaves it to the browser. */
async function tell(type: string, event: object = {}): Promise<Response | undefined> {
  const work: Promise<unknown>[] = []
  let answer: Promise<Response> | undefined
  listeners[type]!({
    ...event,
    waitUntil: (more: Promise<unknown>) => work.push(more),
    respondWith: (response: Promise<Response>) => (answer = response),
  })
  const response = await answer
  await Promise.all(work)
  return response
}
const ask = async (path: string, mode: "navigate" | "cors" = "navigate") =>
  (await tell("fetch", { request: { method: "GET", url: new URL(path, BASE).href, mode } }))?.text()

beforeAll(async () => {
  Object.assign(globalThis, {
    BUILD: "new",
    FILES: ["assets/index-new.js"],
    GATEWAY_FILES: ["assets/gate-new.js"],
    caches,
    self: {
      location: { origin: HERE, href: `${BASE}sw.js` },
      clients: { claim: async () => {} },
      skipWaiting: async () => {},
      addEventListener: (type: string, listener: (event: object) => void) => (listeners[type] = listener),
    },
    fetch: async (request: Request | string) => {
      if (!online) throw new TypeError("There is no network")
      asked.push(new URL(urlOf(request)).pathname)
      const mark = isGateway ? '<meta name="veynode-gateway">' : ""
      return new Response(`${mark}from the host: ${new URL(urlOf(request)).pathname}`)
    },
  })
  await import("./service-worker")
})

beforeEach(async () => {
  builds.clear()
  online = true
  isGateway = false
  for (const build of ["oldest", "old"]) {
    const cache = await caches.open(`veynode-app-${build}`)
    await cache.put("404.html", new Response(`document of ${build}`))
    await cache.put(`assets/index-${build}.js`, new Response(`script of ${build}`))
  }
  await (await caches.open("of-something-else")).put("assets/python.js", new Response("not of the app"))
  await tell("install")
  await tell("activate")
  asked.length = 0
})

test("without a network every address of the app has the document of this build", async () => {
  online = false
  for (const path of ["./", "s/a-chat", "settings/agents"])
    expect(await ask(path)).toBe("from the host: /next/404.html")
  expect(await ask("assets/index-new.js", "cors")).toBe("from the host: /next/assets/index-new.js")
})

test("what is not of the build goes past it", async () => {
  for (const path of ["api/account", "icon-512.png", "sw.js", "install.sh"]) expect(await ask(path)).toBeUndefined()
  expect(await ask("api/account", "cors")).toBeUndefined()
})

test("a page of the build before still gets its files, and older ones are gone", async () => {
  expect(await ask("assets/index-old.js", "cors")).toBe("script of old")
  expect([...builds.keys()]).toEqual(["veynode-app-old", "of-something-else", "veynode-app-new"])
})

test("a file that is not kept from the start is asked for once, and only the app's own caches are read", async () => {
  for (const _ of [1, 2]) expect(await ask("assets/python.js", "cors")).toBe("from the host: /next/assets/python.js")
  expect(asked).toEqual(["/next/assets/python.js"])
})

test("what only a gateway's page needs is kept only for one", async () => {
  const keepsGate = async () => (await (await caches.open("veynode-app-new")).match("assets/gate-new.js")) !== undefined
  expect(await keepsGate()).toBe(false)
  isGateway = true
  await tell("install")
  expect(await keepsGate()).toBe(true)
})

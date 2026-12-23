import { afterAll, afterEach, beforeAll, beforeEach, expect, setSystemTime, test } from "bun:test"
import { Connection, type Identity, relayed, type SignedIn, type Stream } from "@veynode/link"
import { defaultConfig, type Directory, PROTOCOL_VERSION, RelayEnd, type Session } from "@veynode/protocol"

import { Link, PageSocket } from "../link"
import { NodeStore } from "../node"
import { Nodes } from "../nodes"
import { NEW_CHAT, unsent } from "../unsent"
import { browserName } from "./browser-name"

const { subtle } = crypto
const textOf = (bytes: ArrayBuffer | Uint8Array<ArrayBuffer>) =>
  Buffer.from(bytes instanceof Uint8Array ? bytes.buffer : bytes).toString("base64url")

async function createIdentity(): Promise<Identity> {
  const { publicKey, privateKey } = (await subtle.generateKey("Ed25519", false, ["sign", "verify"])) as CryptoKeyPair
  return { publicKey: textOf(await subtle.exportKey("raw", publicKey)), privateKey }
}

/** A computer at the other end of the relay, with the real connection. */
class Computer {
  isOn = true
  /** Its calls that are open, each with the socket of the browser. */
  calls = new Map<RelaySocket, Connection>()

  constructor(
    readonly name: string,
    readonly identity: Identity,
    readonly sessions: string[] = [],
  ) {}
  get id() {
    return this.identity.publicKey
  }

  take(socket: RelaySocket): void {
    const over = relayed({ send: (data) => queueMicrotask(() => socket.hear(data)), close: () => socket.end() })
    const connection = Connection.answer(
      over.wire,
      this.identity,
      { name: this.name, addresses: [] },
      {
        ready: () => true,
        stream: (stream) => this.#serve(stream),
        closed: () => this.calls.delete(socket),
      },
      (from) => from === kept.now().signedIn?.identity.publicKey,
    )
    this.calls.set(socket, connection)
    socket.other = (data) => {
      const heard = over.hear(data)
      if (heard !== undefined) connection.hear(heard)
    }
    socket.onOver = () => connection.ended()
  }

  goOff(): void {
    this.isOn = false
    for (const socket of this.calls.keys()) socket.end(RelayEnd.over)
  }

  #serve(stream: Stream): void {
    const sessions = this.sessions.map((id): Session => ({
      id,
      agent: "claude",
      cwd: "/",
      title: id,
      status: "idle",
      createdAt: 1,
      updatedAt: 1,
    }))
    const hello = { event: "hello", protocol: PROTOCOL_VERSION, oldest: PROTOCOL_VERSION, agents: [], sessions }
    const rest = { folderIcons: {}, servers: [], ownApps: { git: true }, config: defaultConfig, computerUse: null }
    stream.onMessage = (data) => typeof data !== "string" && stream.send(data)
    stream.send(JSON.stringify({ ...hello, ...rest, name: this.name, hasDesktop: true, computers: [] }))
  }
}

const computers = new Map<string, Computer>()
/** What the gateway knows. */
let isSignedIn = false
/** So many calls there were. */
let called = 0

/** The browser's end of a call through the relay. */
class RelaySocket {
  binaryType = ""
  onopen = () => {}
  onmessage = (_event: { data: string | ArrayBuffer }) => {}
  onclose = (_event: { code: number }) => {}
  other = (_data: string | Uint8Array): void => {}
  onOver = () => {}
  #isOver = false

  constructor(url: string) {
    called++
    const computer = computers.get(new URL(url).searchParams.get("to") ?? "")
    queueMicrotask(() => {
      if (!isSignedIn) return this.end(RelayEnd.signedOut)
      if (!computer?.isOn) return this.end(RelayEnd.off)
      computer.take(this)
      this.onopen()
    })
  }
  send(data: string | Uint8Array) {
    queueMicrotask(() => this.#isOver || this.other(data))
  }
  hear(data: string | Uint8Array) {
    if (!this.#isOver) this.onmessage({ data: typeof data === "string" ? data : data.slice().buffer })
  }
  close() {
    this.end(1000)
  }
  end(code = 1006) {
    if (this.#isOver) return
    this.#isOver = true
    this.onOver()
    queueMicrotask(() => this.onclose({ code }))
  }
}

/** The gateway cannot be asked, but it says when this browser is signed out. */
const gateway = async () => {
  if (isSignedIn) throw new TypeError("There is no network")
  return Response.json({ error: "You are signed out" }, { status: 401 })
}

/** As much of IndexedDB as idb-keyval takes, with one store. */
const stored = new Map<string, unknown>()
const answered = <T>(result: T) => {
  const request = { result, onsuccess: () => {}, oncomplete: () => {} }
  queueMicrotask(() => {
    request.onsuccess()
    request.oncomplete()
  })
  return request
}
const indexedDB = {
  open: () =>
    answered({
      transaction: () => ({
        objectStore: () => ({
          get transaction() {
            return answered(undefined)
          },
          get: (key: string) => answered(structuredClone(stored.get(key))),
          put: (value: unknown, key: string) => stored.set(key, structuredClone(value)),
        }),
      }),
    }),
}

const names = ["location", "localStorage", "indexedDB", "WebSocket", "fetch", "document"] as const
const before = names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const)
const put = (name: (typeof names)[number], value: unknown) =>
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })

let far: typeof import("./own-node") & typeof import("./far-socket")
let kept: typeof import("./kept").kept
beforeAll(async () => {
  put("location", { origin: "http://localhost", hostname: "localhost" })
  put("WebSocket", RelaySocket)
  put("fetch", gateway)
  put("indexedDB", indexedDB)
  put("document", { visibilityState: "visible", querySelector: () => null })
  // They read the address of the page as they are loaded.
  far = { ...(await import("./own-node")), ...(await import("./far-socket")) }
  kept = (await import("./kept")).kept
})
afterAll(() => {
  for (const [name, was] of before)
    if (was) Object.defineProperty(globalThis, name, was)
    else Reflect.deleteProperty(globalThis, name)
})
beforeEach(() => {
  const saved = new Map<string, string>()
  put("localStorage", {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem(key: string, text: string) {
      saved.set(key, text)
      Object.defineProperty(this, key, { value: text, enumerable: true, configurable: true })
    },
    removeItem(key: string) {
      saved.delete(key)
      Reflect.deleteProperty(this, key)
    },
  })
})
afterEach(() => {
  setSystemTime()
  kept.setSignedIn(undefined)
  computers.clear()
  isSignedIn = false
})

const until = async (is: () => boolean) => {
  while (!is()) await new Promise((resolve) => setImmediate(resolve))
}

async function computer(name: string, sessions?: string[]): Promise<Computer> {
  const made = new Computer(name, await createIdentity(), sessions)
  computers.set(made.id, made)
  return made
}

/** A page that was just loaded. */
function open() {
  const played = (play: (socket: PageSocket) => void) => () => {
    const socket = new PageSocket()
    // As the first script does it, which loads this.
    queueMicrotask(() => play(socket))
    return socket
  }
  const own = new NodeStore(played(far.playOwn))
  const nodes = new Nodes(
    own,
    (id, chats) =>
      new NodeStore(
        played((socket) => far.playFar(socket, id)),
        chats,
      ),
    undefined,
  )
  nodes.subscribe(() => {})
  return { own, nodes }
}
/** What a sign-in leaves, with these computers in the account. That itself is tested in packages/link. */
async function signInWith(...mine: Computer[]): Promise<SignedIn> {
  const usages: KeyUsage[] = ["encrypt", "decrypt"]
  const [wrap, names] = await Promise.all(
    [0, 1].map(async () => await subtle.generateKey({ name: "AES-GCM", length: 256 }, false, usages)),
  )
  const seal = async (name: string) => {
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const sealed = await subtle.encrypt({ name: "AES-GCM", iv }, names!, new TextEncoder().encode(name))
    return Buffer.concat([iv, new Uint8Array(sealed)]).toString("base64url")
  }
  const identity = await createIdentity()
  const certificateOf = (id: string, kind: "computer" | "browser") => ({
    claims: { account: "ann", id, kind, from: 0, until: Number.MAX_SAFE_INTEGER },
    signature: "",
  })
  const rest = { seen: 1, online: true, session: "" }
  const devices = await Promise.all(
    mine.map(async ({ id, name }) => ({
      ...rest,
      certificate: certificateOf(id, "computer"),
      name: await seal(name),
    })),
  )
  const certificate = certificateOf(identity.publicKey, "browser")
  devices.push({ ...rest, certificate, name: await seal("Safari on iPhone") })
  const directory: Directory = { devices, removals: null, passkeys: [] }
  const signedIn = {
    ...{ gateway: "http://localhost", token: "t", account: "ann", email: "ann@example.com", root: "" },
    ...{ identity, certificate, directory, keys: { wrap: wrap!, names: names! } },
  }
  isSignedIn = true
  kept.setSignedIn(signedIn)
  return signedIn
}

test("a page of a gateway has the chats of the account's computers, also of one that is off", async () => {
  const [mac, mini] = [await computer("MacBook", ["a"]), await computer("Mac mini", ["b"])]
  const { own, nodes } = open()
  await until(() => own.view().status === "online")
  expect(nodes.view().places).toEqual([])
  await signInWith(mac, mini)
  await until(() => nodes.view().sessions.length === 2)
  expect(nodes.view().places.map(({ id, name }) => [id, name])).toEqual([
    [mac.id, "MacBook"],
    [mini.id, "Mac mini"],
  ])
  expect(nodes.of("b").id).toBe(mini.id)

  mini.goOff()
  await until(() => nodes.of("b").view.status === "offline")
  expect(nodes.view().sessions.map(({ id }) => id)).toEqual(["a", "b"])
  expect(own.view().computers).toHaveLength(2)

  // Loaded again, while that one is still off.
  const again = open().nodes
  await until(() => again.view().places[0]?.view.status === "online" && again.of("b").view.status === "offline")
  expect(again.view().sessions.map(({ id }) => id)).toEqual(["a", "b"])
})

test("what a terminal and a screen say goes through as bytes", async () => {
  const mac = await computer("MacBook")
  await signInWith()
  const socket = new PageSocket()
  const heard: [number, Uint8Array][] = []
  const channel = (at: number, payload: Uint8Array) => void heard.push([at, payload])
  const link = new Link(() => socket, { status: () => {}, event: () => {}, channel })
  link.start()
  far.playFar(socket, mac.id)
  await until(() => link.status === "online")
  link.send(7, new Uint8Array([1, 2, 3]))
  await until(() => heard.length > 0)
  expect(heard).toEqual([[7, new Uint8Array([1, 2, 3])]])
  link.stop()
  await until(() => mac.calls.size === 0)
})

test("a page that is seen again dials anew, unless it heard its computer a moment ago", async () => {
  const mac = await computer("MacBook")
  await signInWith(mac)
  const { nodes } = open()
  const status = () => nodes.view().places[0]?.view.status
  await until(() => status() === "online")
  const back = (after: number) => {
    setSystemTime(Date.now() + after)
    dispatchEvent(new Event("visibilitychange"))
  }
  const first = called
  back(20_000)
  expect(status()).toBe("online")
  back(20_000)
  expect(status()).toBe("offline")
  nodes.view().places[0]!.node.hurry()
  await until(() => status() === "online")
  expect(called).toBe(first + 1)
})

test("signed out, here or by another device, it knows no computer and keeps none of their chats", async () => {
  for (const leave of ["here", "elsewhere"]) {
    const mac = await computer("MacBook", ["a"])
    await signInWith(mac)
    const { own, nodes } = open()
    const isKept = () => Object.values(localStorage).some((text) => String(text).includes('"a"'))
    await until(isKept)
    isSignedIn = false
    if (leave === "here") await own.request("account/sign_out", {})
    // The relay says it first, and the gateway then.
    else for (const socket of mac.calls.keys()) socket.end(RelayEnd.signedOut)
    await until(() => own.view().computers.length === 0)
    expect(await own.request("account/read", {})).toBeNull()
    expect(nodes.view()).toEqual({ places: [], sessions: [] })
    expect(isKept()).toBe(false)
  }
})

test("who signs in over somebody else finds nothing that they wrote", async () => {
  const signedIn = await signInWith(await computer("MacBook"))
  const { own, nodes } = open()
  await until(() => nodes.view().places[0]?.view.status === "online")
  unsent.add(NEW_CHAT, "from Ann")
  // The same account, in another sign-in.
  kept.setSignedIn({ ...signedIn, token: "new" })
  await until(() => own.view().computers.length === 1)
  expect(unsent.of(NEW_CHAT).text).toBe("from Ann")
  const theirs = await signInWith(await computer("Mac mini"))
  kept.setSignedIn({ ...theirs, account: "bob" })
  await until(() => nodes.view().places[0]?.name === "Mac mini")
  expect(unsent.of(NEW_CHAT).text).toBe("")
})

test("all tabs share what is kept, and nothing is left of what an older version kept", async () => {
  stored.set("kept", { token: "old", computers: [{ id: "x", name: "Old" }] })
  // Loaded once more, as in another tab. Its name says that to Bun.
  const other = ((await import(`${"./kept"}?tab`)) as typeof import("./kept")).kept
  await other.load()
  expect(other.now()).toEqual({ signedIn: undefined, config: defaultConfig })
  const next = () => new Promise<void>((resolve) => void (stop = other.subscribe(resolve)))
  let stop = () => {}

  let heard = next()
  const { identity } = await signInWith(await computer("MacBook"))
  await heard
  stop()
  expect(other.now().signedIn?.identity.publicKey).toBe(identity.publicKey)
  // It works there too, though no script can read it.
  const { privateKey } = other.now().signedIn!.identity
  expect(privateKey).toMatchObject({ extractable: false })

  heard = next()
  kept.setTerminal({ fontSize: 20 } as never)
  await heard
  stop()
  expect(other.now()).toMatchObject({ config: { terminal: { fontSize: 20 } }, signedIn: { account: "ann" } })

  heard = next()
  other.setSignedIn(undefined)
  await heard
  await until(() => kept.now().signedIn === undefined)
  expect(stored.get("kept")).toEqual({ signedIn: undefined, config: kept.now().config })
  stop()
})

test("a browser is called by its name and its device", () => {
  const nameOf = (rest: string, maxTouchPoints = 0) => browserName({ userAgent: `Mozilla/5.0 ${rest}`, maxTouchPoints })
  const mac = "(Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko)"
  const iphone = "(iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)"
  expect(nameOf(`${mac} Chrome/143.0.0.0 Safari/537.36`)).toBe("Chrome on Mac")
  expect(nameOf(`${mac} Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0`)).toBe("Edge on Mac")
  expect(nameOf(`${mac} Version/26.0 Safari/605.1.15`, 5)).toBe("Safari on iPad")
  expect(nameOf(`${iphone} Version/26.0 Mobile/15E148 Safari/604.1`, 5)).toBe("Safari on iPhone")
  expect(nameOf(`${iphone} Mobile/15E148`, 5)).toBe("Safari on iPhone")
  expect(nameOf(`${iphone} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`, 5)).toBe("Chrome on iPhone")
  expect(nameOf("(X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0")).toBe("Firefox on Linux")
  expect(nameOf("(Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile")).toBe(
    "Chrome on Android",
  )
  expect(nameOf("something else")).toBe("Browser")
})

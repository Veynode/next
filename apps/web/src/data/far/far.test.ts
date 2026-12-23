import { afterAll, afterEach, beforeAll, beforeEach, expect, jest, setSystemTime, test } from "bun:test"
import {
  ASK,
  commitTo,
  Connection,
  createKeptIdentity,
  createNonce,
  type Identity,
  numberOf,
  readCommit,
  readOpening,
  relayed,
  type Stream,
} from "@veynode/link"
import { defaultConfig, PROTOCOL_VERSION, RelayEnd, type Session } from "@veynode/protocol"
import { getDefaultStore } from "jotai"

import { Link, PageSocket } from "../link"
import { NodeStore } from "../node"
import { Nodes } from "../nodes"
import { browserName } from "./browser-name"

/** A computer at the other end of the relay, with the real connection. */
class Computer {
  isOn = true
  knows = true
  /** Its calls that are open, each with the socket of the browser. */
  calls = new Map<RelaySocket, Connection>()
  /** What it says once the person has answered, to the browser that asks. */
  tell = (_said: "allowed" | "refused"): void => {}
  /** The number it shows. */
  number = ""
  readonly #nonces = new Map<string, string>()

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
    let browser = ""
    const connection = Connection.answer(
      over.wire,
      this.identity,
      { name: this.name, addresses: [] },
      {
        ready: (key) => {
          browser = key
          return true
        },
        stream: (stream, why) => {
          if (why === ASK) this.#ask(stream, browser)
          else if (this.knows) this.#serve(stream)
          else connection.forget()
        },
        forgotten: () => void (this.knows = false),
        closed: () => this.calls.delete(socket),
      },
      () => true,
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

  /** As the node does it: the same browser with the same commitment gets the same nonce again. */
  #ask(stream: Stream, browser: string): void {
    let commit = ""
    const hear = async (data: unknown) => {
      if (commit === "") {
        commit = readCommit(data)
        const nonce = this.#nonces.get(commit) ?? createNonce()
        this.#nonces.set(commit, nonce)
        return stream.send(JSON.stringify({ nonce }))
      }
      const theirs = readOpening(data)
      if (theirs === null) return void (this.number = "")
      expect(await commitTo(browser, this.id, theirs)).toBe(commit)
      this.tell = (said) => stream.send(JSON.stringify({ said }))
      this.number = await numberOf(browser, this.id, theirs, this.#nonces.get(commit)!)
    }
    stream.onMessage = (data) => void hear(data)
  }
}

const computers = new Map<string, Computer>()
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

const account = async (url: string) => {
  if (url.endsWith("/api/sign-in")) isSignedIn = true
  else if (!isSignedIn) return new Response("null", { status: 401 })
  if (url.endsWith("/api/sign-out")) isSignedIn = false
  return Response.json({ token: "t", email: "ann@example.com", devices: [] })
}

const names = ["location", "localStorage", "WebSocket", "fetch", "document"] as const
const before = names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const)
const put = (name: (typeof names)[number], value: unknown) =>
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })

let far: typeof import("./own-node") & typeof import("./far-socket") & typeof import("./asking")
let kept: typeof import("./kept").kept
beforeAll(async () => {
  put("location", { origin: "http://localhost", hostname: "localhost" })
  put("WebSocket", RelaySocket)
  put("fetch", account)
  put("document", { visibilityState: "visible" })
  // They read the address of the page as they are loaded.
  far = { ...(await import("./own-node")), ...(await import("./far-socket")), ...(await import("./asking")) }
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
  jest.useRealTimers()
  setSystemTime()
  far.cancelAsking()
  kept.setToken(undefined)
  computers.clear()
  isSignedIn = false
})

/** Without a timer, which a test may have stopped. */
const until = async (is: () => boolean) => {
  while (!is()) await new Promise((resolve) => setImmediate(resolve))
}

async function computer(name: string, sessions?: string[]): Promise<Computer> {
  const made = new Computer(name, await createKeptIdentity(), sessions)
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
async function signedIn() {
  const page = open()
  await until(() => page.own.view().status === "online")
  await page.own.request("account/sign_in", { email: "ann@example.com", code: "123456" })
  return page
}

test("a page without a node of its own has the chats of the computers that let it in, also of one that is off", async () => {
  const [mac, mini] = [await computer("MacBook", ["a"]), await computer("Mac mini", ["b"])]
  const { own, nodes } = await signedIn()
  expect(nodes.view().places).toEqual([])
  for (const { id, name } of [mac, mini]) kept.add({ id, name })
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

test("a computer that knows this browser no more is off the list, and one that is removed here is told", async () => {
  const [mac, mini] = [await computer("MacBook"), await computer("Mac mini")]
  const { own } = await signedIn()
  mac.knows = false
  for (const { id, name } of [mac, mini]) kept.add({ id, name })
  await until(() => own.view().computers.length === 1)
  expect(own.view().computers[0]).toMatchObject({ id: mini.id })
  await own.request("computer/remove", { id: mini.id })
  expect(own.view().computers).toEqual([])
  await until(() => !mini.knows)
})

test("what a terminal and a screen say goes through as bytes", async () => {
  const mac = await computer("MacBook")
  await signedIn()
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
  const { nodes } = await signedIn()
  kept.add({ id: mac.id, name: mac.name })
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

test("signed out, here or by the service, it keeps no computer and none of their chats", async () => {
  for (const leave of ["here", "elsewhere"]) {
    const mac = await computer("MacBook", ["a"])
    const { own, nodes } = await signedIn()
    const { publicKey } = await kept.identity()
    kept.add({ id: mac.id, name: mac.name })
    await until(() => Object.values(localStorage).some((text) => String(text).includes('"a"')))
    if (leave === "here") await own.request("account/sign_out", {})
    else {
      isSignedIn = false
      // The relay says it first, and the account then.
      for (const socket of mac.calls.keys()) socket.end(RelayEnd.signedOut)
    }
    await until(() => own.view().computers.length === 0)
    expect(await own.request("account/read", {})).toBeNull()
    expect(nodes.view()).toEqual({ places: [], sessions: [] })
    expect(Object.values(localStorage).some((text) => String(text).includes('"a"'))).toBe(false)
    expect((await kept.identity()).publicKey).toBe(publicKey)
  }
})

const asking = () => getDefaultStore().get(far.farAsking)

test("a computer is kept once it says yes and the person has compared the numbers, in either order", async () => {
  await signedIn()
  for (const first of ["allowed", "same"]) {
    const mac = await computer("MacBook")
    far.askComputer({ id: mac.id, name: "MacBook" })
    await until(() => asking()?.number !== undefined && mac.number !== "")
    expect(asking()!.number).toBe(mac.number)
    if (first === "same") far.confirmSame()
    else mac.tell("allowed")
    await until(() => (first === "same" ? asking()!.isSame : asking()!.isAllowed))
    expect(kept.now().computers.map(({ id }) => id)).not.toContain(mac.id)
    if (first === "same") mac.tell("allowed")
    else far.confirmSame()
    await until(() => asking() === undefined)
    expect(kept.now().computers.at(-1)).toEqual({ id: mac.id, name: "MacBook" })
  }
})

test("a computer that refuses, or is off, is not kept, and one hears that the person gave up", async () => {
  await signedIn()
  const mac = await computer("MacBook")
  far.askComputer({ id: mac.id, name: "MacBook" })
  await until(() => mac.number !== "")
  far.cancelAsking()
  expect(asking()).toBeUndefined()
  await until(() => mac.number === "")
  far.askComputer({ id: mac.id, name: "MacBook" })
  await until(() => mac.number !== "")
  far.confirmSame()
  mac.tell("refused")
  await until(() => asking()?.ended !== undefined)
  expect(asking()!.ended).toBe("refused")
  mac.goOff()
  far.askComputer({ id: mac.id, name: "MacBook" })
  await until(() => asking()?.ended === "off")
  expect(kept.now().computers).toEqual([])
})

test("an asking whose connection is lost goes on with the same number", async () => {
  await signedIn()
  const mac = await computer("MacBook")
  jest.useFakeTimers()
  far.askComputer({ id: mac.id, name: "MacBook" })
  await until(() => mac.number !== "" && asking()?.number !== undefined)
  const { number } = mac
  mac.number = ""
  mac.goOff()
  await until(() => mac.calls.size === 0)
  const callsAgain = async () => {
    const before = called
    await new Promise((resolve) => setImmediate(resolve))
    // What is left of the last call.
    jest.advanceTimersByTime(100)
    // How long it may take in all, and until it calls again: that begins once all that had come is decrypted.
    await until(() => jest.getTimerCount() === 2)
    // Once: keys take real time, in which a clock that goes on would end the asking.
    jest.advanceTimersByTime(1000)
    await until(() => called > before)
  }
  // It is still off, and then back.
  await callsAgain()
  mac.isOn = true
  await callsAgain()
  await until(() => mac.number !== "")
  expect(mac.number).toBe(number)
  expect(asking()).toMatchObject({ number, isSame: false, isAllowed: false })
  mac.tell("allowed")
  await until(() => asking()!.isAllowed)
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

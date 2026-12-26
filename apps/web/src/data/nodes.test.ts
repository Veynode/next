import { afterEach, beforeEach, expect, jest, test } from "bun:test"
import { type Computer, defaultConfig, type NodeMessage, PROTOCOL_VERSION, type Session } from "@veynode/protocol"

import type { KeptChats } from "./kept-chats"
import { NodeStore } from "./node"
import { isOwnHost, Nodes } from "./nodes"

const session = (id: string, createdAt: number): Session => ({
  id,
  agent: "claude",
  cwd: "/work",
  title: id,
  status: "idle",
  createdAt,
  updatedAt: createdAt,
})

class FakeSocket {
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: ((event: { code: number }) => void) | null = null
  closed = false
  close() {
    this.closed = true
  }
  send() {}
  say(message: NodeMessage) {
    this.onmessage?.({ data: JSON.stringify(message) })
  }
  hello(name: string, sessions: Session[], computers: Computer[] = [], hasDesktop = true) {
    this.say({
      event: "hello",
      protocol: PROTOCOL_VERSION,
      oldest: PROTOCOL_VERSION,
      agents: [],
      removedAgents: [],
      sessions,
      folderIcons: {},
      servers: [],
      config: defaultConfig,
      computerUse: null,
      hasScreen: true,
      name,
      hasDesktop,
      scheduled: [],
      computers,
    })
  }
}

const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage")
beforeEach(() => {
  const value: unknown = Object.create({
    getItem(this: Record<string, string>, key: string) {
      return this[key] ?? null
    },
    setItem(this: Record<string, string>, key: string, text: string) {
      this[key] = text
    },
    removeItem(this: Record<string, string>, key: string) {
      delete this[key]
    },
  })
  Object.defineProperty(globalThis, "localStorage", { value, configurable: true })
})
afterEach(() => {
  if (before) Object.defineProperty(globalThis, "localStorage", before)
  else Reflect.deleteProperty(globalThis, "localStorage")
})

/** A page that was just loaded, on the computer it comes from or on another device. */
function setup(isOpenHere = true) {
  /** By computer, "" for this one, each with the connections there were. */
  const sockets: Record<string, FakeSocket[]> = {}
  const store = (id: string, kept?: KeptChats) =>
    new NodeStore(() => {
      const socket = new FakeSocket()
      ;(sockets[id] ??= []).push(socket)
      return socket as unknown as WebSocket
    }, kept)
  const own = store("")
  const nodes = new Nodes(own, store, () => isOpenHere)
  return { own, nodes, sockets }
}
const mini = (online: boolean): Computer => ({ id: "mini", name: "Mac mini", online })

test("the chats of all computers are in one list, and each is asked of its own", () => {
  const { nodes, sockets } = setup()
  expect(sockets).toEqual({})
  nodes.subscribe(() => {})
  sockets[""]![0]!.hello("Laptop", [session("a", 1), session("c", 3)], [mini(true)])
  // It is looked for here until its computer has answered.
  expect(nodes.of("b").id).toBeUndefined()
  sockets.mini![0]!.hello("mini.local", [session("b", 2)])
  expect(nodes.view().sessions.map(({ id }) => id)).toEqual(["c", "b", "a"])
  expect(nodes.of("b").id).toBe("mini")
  expect(nodes.of("a").id).toBeUndefined()
})

test("a computer that is too old goes by the name the person gave it", () => {
  const { nodes, sockets } = setup()
  nodes.subscribe(() => {})
  sockets[""]![0]!.hello("Laptop", [], [mini(true)])
  const hello = { event: "hello", protocol: 1, oldest: 1, name: "mini.local" } as unknown as NodeMessage
  sockets.mini![0]!.say(hello)
  expect(nodes.view().places[1]).toMatchObject({ name: "Mac mini", view: { status: "outdated" } })
})

test("what this computer said before the first page listened is shown", () => {
  const { own, nodes, sockets } = setup()
  // The splash asks it first.
  own.subscribe(() => {})
  sockets[""]![0]!.hello("Laptop", [session("a", 1)], [mini(true)])
  nodes.subscribe(() => {})
  expect(nodes.view().sessions.map(({ id }) => id)).toEqual(["a"])
  expect(nodes.view().places.map(({ view }) => view.status)).toEqual(["online", "connecting"])
})

test("the person sits at the computer the page comes from only if the page is open there", () => {
  for (const isOpenHere of [true, false]) {
    const { nodes, sockets } = setup(isOpenHere)
    nodes.subscribe(() => {})
    sockets[""]![0]!.hello("Laptop", [], [mini(true)])
    expect(nodes.view().places.map(({ isHere }) => isHere)).toEqual([isOpenHere, false])
  }
  expect(["localhost", "127.0.0.1", "[::1]"].every(isOwnHost)).toBe(true)
  expect(["192.168.1.20", "beta.veynode.com", "localhost.example.com", "127.example.com", ""].some(isOwnHost)).toBe(
    false,
  )
})

test("a computer that is gone keeps its chats in the list, and is connected as soon as it is back", () => {
  const { nodes, sockets } = setup()
  nodes.subscribe(() => {})
  sockets[""]![0]!.hello("Laptop", [], [mini(true)])
  sockets.mini![0]!.hello("mini.local", [session("b", 2)])
  sockets.mini![0]!.onclose!({ code: 1006 })
  sockets[""]![0]!.say({ event: "computers", computers: [mini(false)] })
  expect(nodes.of("b").view.status).toBe("offline")
  expect(nodes.view().sessions).toHaveLength(1)
  expect(sockets.mini).toHaveLength(1)
  sockets[""]![0]!.say({ event: "computers", computers: [mini(true)] })
  expect(sockets.mini).toHaveLength(2)
  sockets.mini![1]!.hello("mini.local", [session("b", 2)])
  expect(nodes.of("b").view.status).toBe("online")
})

test("a connection that went is first not spoken of, then tried again, and only then given up", () => {
  jest.useFakeTimers()
  try {
    const { nodes, sockets } = setup()
    nodes.subscribe(() => {})
    const own = sockets[""]!
    own[0]!.hello("Laptop", [{ ...session("a", 1), status: "running" }], [mini(true)])
    sockets.mini![0]!.hello("mini.local", [session("b", 2)])
    const reaches = () => nodes.view().places.map(({ reach }) => reach)
    const statusOfA = () => nodes.view().sessions.find(({ id }) => id === "a")?.status
    own[0]!.onclose!({ code: 1006 })
    expect(reaches()).toEqual(["lapse", "lapse"])
    jest.advanceTimersByTime(1500)
    // Each try that fails is not another beginning.
    own.at(-1)!.onclose!({ code: 1006 })
    expect(reaches()).toEqual(["reconnecting", "reconnecting"])
    expect(statusOfA()).toBe("running")
    jest.advanceTimersByTime(20_000)
    expect(reaches()).toEqual(["away", "away"])
    expect(statusOfA()).toBe("idle")
    own.at(-1)!.hello("Laptop", [{ ...session("a", 1), status: "running" }], [mini(false)])
    expect(reaches()[0]).toBe("there")
    expect(statusOfA()).toBe("running")
    sockets.mini![0]!.onclose!({ code: 1006 })
    // The other one is known to be off: there is nothing to wait for.
    expect(reaches()).toEqual(["there", "off"])
  } finally {
    jest.useRealTimers()
  }
})

test("a computer that is removed takes its chats and its connection along", () => {
  const { nodes, sockets } = setup()
  nodes.subscribe(() => {})
  sockets[""]![0]!.hello("Laptop", [session("a", 1)], [mini(true)])
  sockets.mini![0]!.hello("mini.local", [session("b", 2)])
  sockets[""]![0]!.say({ event: "computers", computers: [] })
  expect(nodes.view().sessions.map(({ id }) => id)).toEqual(["a"])
  expect(sockets.mini![0]!.closed).toBe(true)
})

/** A page that has seen these chats on the other computer, and is closed. */
function seen(...sessions: Session[]) {
  const { nodes, sockets } = setup()
  nodes.subscribe(() => {})
  sockets[""]![0]!.hello("Laptop", [], [mini(true)])
  sockets.mini![0]!.hello("mini.local", sessions)
}

test("a page that is loaded while a computer is away has its chats as they were, until it says what there is", () => {
  seen({ ...session("b", 2), status: "waiting", asking: { requestId: "r", at: 2, text: "ls" } }, session("d", 4))
  const { nodes, sockets } = setup()
  nodes.subscribe(() => {})
  sockets[""]![0]!.hello("Laptop", [session("c", 3)], [mini(false)])
  expect(nodes.view().sessions.map(({ id }) => id)).toEqual(["d", "c", "b"])
  expect(nodes.of("b")).toMatchObject({ id: "mini", view: { status: "offline" } })
  // What it did then is not what it does now.
  expect(nodes.view().sessions.at(-1)).toMatchObject({ title: "b", status: "idle" })
  expect(nodes.view().sessions.at(-1)?.asking).toBeUndefined()

  sockets[""]![0]!.say({ event: "computers", computers: [mini(true)] })
  sockets.mini![0]!.hello("mini.local", [session("d", 4), session("e", 5)])
  expect(nodes.view().sessions.map(({ id }) => id)).toEqual(["e", "d", "c"])
})

test("a computer that is away still has its own icon, and is known to have no desktop", () => {
  const icon = { kind: "server", color: "teal" }
  const first = setup()
  first.nodes.subscribe(() => {})
  first.sockets[""]![0]!.hello("Laptop", [], [mini(true)])
  first.sockets.mini![0]!.hello("mini.local", [], [], false)
  first.sockets.mini![0]!.say({ event: "config", config: { ...defaultConfig, icon } })
  const { nodes, sockets } = setup()
  nodes.subscribe(() => {})
  sockets[""]![0]!.hello("Laptop", [], [mini(false)])
  expect(nodes.view().places[1]!.view).toMatchObject({ config: { icon }, hasDesktop: false })
})

test("a computer has the name the person gave it, also while it is away, and without one that of its system", () => {
  const nameOf = ({ nodes }: ReturnType<typeof setup>) => nodes.view().places[1]!.name
  const first = setup()
  first.nodes.subscribe(() => {})
  first.sockets[""]![0]!.hello("Laptop", [], [mini(true)])
  expect(nameOf(first)).toBe("Mac mini")
  first.sockets.mini![0]!.hello("mini.local", [])
  first.sockets.mini![0]!.say({ event: "config", config: { ...defaultConfig, name: "Studio" } })
  expect(nameOf(first)).toBe("Studio")

  const second = setup()
  second.nodes.subscribe(() => {})
  second.sockets[""]![0]!.hello("Laptop", [], [mini(false)])
  expect(nameOf(second)).toBe("Studio")

  first.sockets.mini![0]!.say({ event: "config", config: defaultConfig })
  expect(nameOf(first)).toBe("mini.local")
})

test("the chats of a computer are kept until this one does not know it any more", () => {
  seen(session("b", 2))
  // Nobody has said yet which computers there are.
  const early = setup()
  early.nodes.subscribe(() => {})
  early.sockets[""]![0]!.onclose!({ code: 1006 })
  const chats = (computers: Computer[]) => {
    const { nodes, sockets } = setup()
    nodes.subscribe(() => {})
    sockets[""]![0]!.hello("Laptop", [], computers)
    return nodes.view().sessions.map(({ id }) => id)
  }
  expect(chats([mini(false)])).toEqual(["b"])
  expect(chats([])).toEqual([])
  expect(chats([mini(false)])).toEqual([])
})

test("a computer is found by the id that the others know it by, also the one the page comes from", () => {
  const { nodes, sockets } = setup()
  nodes.subscribe(() => {})
  const own = sockets[""]![0]!
  own.hello("Laptop", [], [{ ...mini(true), controlled: true }])
  expect(nodes.at("laptop")).toBeUndefined()
  own.say({ event: "computers", computers: [mini(true)], here: "laptop" })
  expect(nodes.at("laptop")).toMatchObject({ id: undefined, name: "Laptop" })
  expect(nodes.at("mini")).toMatchObject({ id: "mini", isControlled: false })
  own.say({ event: "computers", computers: [{ ...mini(true), controlled: true }], here: "laptop" })
  expect(nodes.at("mini")?.isControlled).toBe(true)
})

import { expect, jest, test } from "bun:test"
import {
  type GlobalTabs,
  type BenchTab,
  defaultConfig,
  type NodeMessage,
  OLDEST_PROTOCOL,
  PAUSES_SINCE,
  PROTOCOL_VERSION,
  RelayEnd,
  type Session,
  type SessionEvent,
  type Update,
} from "@veynode/protocol"

import { withComing } from "@veynode/chat/log"

import type { KeptTalk, KeptTalks } from "./kept-talks"
import { NodeStore } from "./node"
import { opensAt, placeOf, readingPlace } from "./reading"

const session: Session = {
  id: "s",
  agent: "claude",
  cwd: "/work",
  title: "Fix the test",
  status: "running",
  createdAt: 1,
  updatedAt: 1,
}
const state = {
  starting: false,
  config: [],
  commands: [],
  usage: null,
  queue: [],
  tasks: [],
  notes: [],
  bench: { tabs: [], canReopen: false },
}
const say = (seq: number, text: string): SessionEvent => ({
  seq,
  at: seq,
  type: "update",
  update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text } },
})

class FakeSocket {
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: ((event: { code: number }) => void) | null = null
  sent: { id: number; method: string; params: Record<string, unknown> }[] = []
  send(text: string) {
    this.sent.push(JSON.parse(text))
  }
  close() {}
  say(message: NodeMessage) {
    this.onmessage?.({ data: JSON.stringify(message) })
  }
  hello(protocol = PROTOCOL_VERSION, sessions = [session], oldest = protocol, global?: GlobalTabs) {
    this.say({
      event: "hello",
      protocol,
      oldest,
      agents: [{ id: "claude", name: "Claude Code" }],
      removedAgents: [],
      sessions,
      folderIcons: {},
      servers: [],
      config: defaultConfig,
      computerUse: null,
      hasScreen: true,
      name: "Laptop",
      hasDesktop: true,
      scheduled: [],
      computers: [],
      ...(global && { global }),
    })
  }
}

function setup(talks?: KeptTalks) {
  const sockets: FakeSocket[] = []
  const connect = () => {
    sockets.push(new FakeSocket())
    return sockets.at(-1) as unknown as WebSocket
  }
  return { store: new NodeStore(connect, undefined, talks), sockets }
}
const drawn = async () => {
  // What was said is heard first, so that the wait begins after the store's own.
  await Bun.sleep(0)
  await Bun.sleep(1)
}
/** What waits for an answer has gone on: without a timer, which a test may have stopped. */
const settled = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve()
}
const textOf = (store: NodeStore) => store.session("s").timeline.items.map((item) => "text" in item && item.text)

test("it connects when someone wants to know, and shows what the node says", () => {
  const { store, sockets } = setup()
  expect(sockets).toHaveLength(0)
  store.subscribe(() => {})
  expect(store.view().status).toBe("connecting")
  sockets[0]!.hello()
  expect(store.view()).toMatchObject({ status: "online", agents: [{ id: "claude" }], sessions: [{ id: "s" }] })
  sockets[0]!.say({ event: "session", session: { ...session, status: "idle" } })
  expect(store.view().sessions).toMatchObject([{ id: "s", status: "idle" }])
  sockets[0]!.say({ event: "session_removed", sessionId: "s" })
  expect(store.view().sessions).toEqual([])
})

test("a computer that does not have every setting yet is shown with the usual ones for the others", () => {
  const { store, sockets } = setup()
  store.subscribe(() => {})
  sockets[0]!.hello()
  // As 0.2.0-beta.4 says them, and one of later whose group has less in it.
  const { web: _, autoUpdate: __, ...early } = { ...defaultConfig, computerUse: false }
  sockets[0]!.say({ event: "config", config: early } as unknown as NodeMessage)
  expect(store.view().config).toEqual({ ...defaultConfig, computerUse: false })
  sockets[0]!.say({ event: "config", config: { ...early, web: { engine: "electron" } } } as unknown as NodeMessage)
  expect(store.view().config.web).toEqual({ engine: "electron", closedToAgents: [] })
})

test("what is taken away is gone at once, and the node hears of it when it cannot be undone any more", async () => {
  const { store, sockets } = setup()
  store.subscribe(() => {})
  const [socket] = sockets
  socket!.hello()
  const first = store.takeAway("session", "s")
  expect(store.view().sessions).toEqual([])
  // It goes on meanwhile, which does not bring it back.
  socket!.say({ event: "session", session: { ...session, status: "idle" } })
  expect(store.view().sessions).toEqual([])
  first.undo()
  await first.done()
  expect(store.view().sessions).toMatchObject([{ id: "s", status: "idle" }])
  expect(socket!.sent).toEqual([])

  const second = store.takeAway("session", "s")
  const done = second.done()
  void store.settle()
  second.undo()
  expect(store.view().sessions).toEqual([])
  expect(socket!.sent).toMatchObject([{ method: "session/remove", params: { sessionId: "s" } }])
  socket!.say({ id: socket!.sent[0]!.id, error: "No" } as unknown as NodeMessage)
  expect(await done.catch((error: Error) => error.message)).toBe("No")
  expect(store.view().sessions).toHaveLength(1)
})

test("an agent that was taken away can be brought back, and its chats show it meanwhile as one that was removed", async () => {
  const { store, sockets } = setup()
  store.subscribe(() => {})
  const [socket] = sockets
  socket!.hello()
  const claude = { id: "claude", name: "Claude Code" }
  const first = store.takeAway("agent", "claude")
  expect(store.view()).toMatchObject({ agents: [], removedAgents: [claude] })
  first.undo()
  await first.done()
  expect(store.view()).toMatchObject({ agents: [claude], removedAgents: [] })
  expect(socket!.sent).toEqual([])

  const done = store.takeAway("agent", "claude").done()
  expect(socket!.sent).toMatchObject([{ method: "agent/remove", params: { id: "claude" } }])
  socket!.say({ event: "agents", agents: [], removedAgents: [claude] })
  socket!.say({ id: socket!.sent[0]!.id, result: null } as NodeMessage)
  await done
  expect(store.view()).toMatchObject({ agents: [], removedAgents: [claude] })
})

test("what was taken away stays away without a connection, and the next one is told if it is still there", async () => {
  jest.useFakeTimers()
  try {
    const { store, sockets } = setup()
    store.subscribe(() => {})
    sockets[0]!.hello()
    const done = store.takeAway("session", "s").done()
    sockets[0]!.onclose?.({ code: 1006 })
    await settled()
    jest.advanceTimersByTime(10_000)
    expect(store.view()).toMatchObject({ status: "offline", sessions: [] })
    sockets[1]!.hello()
    await settled()
    expect(store.view().sessions).toEqual([])
    expect(sockets[1]!.sent).toMatchObject([{ method: "session/remove", params: { sessionId: "s" } }])
    // This time the node has done it, and the connection goes before it says so.
    sockets[1]!.onclose?.({ code: 1006 })
    await settled()
    jest.advanceTimersByTime(10_000)
    sockets[2]!.hello(PROTOCOL_VERSION, [])
    await done
    expect(sockets[2]!.sent).toEqual([])
  } finally {
    jest.useRealTimers()
  }
})

/** The page as the browser has it while another tab is in front. */
async function inHiddenPage(does: (page: { visibilityState: string }) => Promise<void> | void) {
  const page = { visibilityState: "hidden" }
  const before = Object.getOwnPropertyDescriptor(globalThis, "document")
  Object.defineProperty(globalThis, "document", { value: page, configurable: true })
  jest.useFakeTimers()
  try {
    await does(page)
  } finally {
    jest.useRealTimers()
    if (before) Object.defineProperty(globalThis, "document", before)
    else Reflect.deleteProperty(globalThis, "document")
  }
}

test("a page in a hidden tab draws words seldom, but the end of a turn at once, and all of it when it is shown", () =>
  inHiddenPage(async () => {
    const { store, sockets } = setup()
    store.subscribeSession("s", () => {})
    const [socket] = sockets
    socket!.hello()
    socket!.say({ id: 1, result: { state, events: [say(1, "a")] } })
    await settled()
    expect(textOf(store)).toEqual(["a"])
    const hear = (...entries: SessionEvent[]) => {
      socket!.say({ event: "log", sessionId: "s", entries })
      jest.advanceTimersByTime(100)
    }
    hear(say(2, "b"))
    expect(textOf(store)).toEqual(["a"])
    store.seen()
    expect(textOf(store)).toEqual(["ab"])
    hear(say(3, "c"))
    expect(textOf(store)).toEqual(["ab"])
    hear({ seq: 4, at: 4, type: "turn_end", stopReason: "end_turn" })
    expect(textOf(store)[0]).toBe("abc")
  }))

test("a computer that is off is not called for ever by a hidden page, but again once that is seen", () =>
  inHiddenPage((page) => {
    const { store, sockets } = setup()
    store.subscribe(() => {})
    const pass = (minutes: number) => {
      for (let i = 0; i < 120 * minutes; i++) {
        sockets.at(-1)!.onclose?.({ code: RelayEnd.off })
        sockets.at(-1)!.onclose = null
        jest.advanceTimersByTime(500)
      }
    }
    // Long enough for one that only starts again.
    pass(2)
    const { length } = sockets
    expect(length).toBeGreaterThan(5)
    pass(10)
    expect(sockets).toHaveLength(length)
    page.visibilityState = "visible"
    store.hurry()
    expect(sockets).toHaveLength(length + 1)
    pass(10)
    expect(sockets.length).toBeGreaterThan(length + 20)
  }))

test("a prompt whose answer was lost is asked for again with the next connection, under the same id", async () => {
  jest.useFakeTimers()
  try {
    const { store, sockets } = setup()
    store.subscribe(() => {})
    const pass = async (ms: number) => {
      for (let left = ms; left > 0; left -= 500) {
        await settled()
        jest.advanceTimersByTime(500)
      }
      await settled()
    }
    const ended: string[] = []
    const send = (text: string) =>
      void store.prompt("s", [{ type: "text", text }]).then(
        () => ended.push(`${text} arrived`),
        () => ended.push(`${text} did not`),
      )
    const last = () => sockets.at(-1)!
    const lose = () => last().onclose?.({ code: 1006 })
    last().hello()
    send("one")
    const [first] = last().sent
    lose()
    await pass(3000)
    last().hello()
    await settled()
    expect(last().sent).toMatchObject([{ method: "session/prompt", params: (first as { params: object }).params }])
    last().say({ id: last().sent[0]!.id, result: null })
    await settled()
    expect(ended).toEqual(["one arrived"])
    // Nobody comes back.
    send("two")
    lose()
    await pass(5000)
    expect(ended).toHaveLength(1)
    await pass(6000)
    expect(ended).toEqual(["one arrived", "two did not"])
  } finally {
    jest.useRealTimers()
  }
})

test("a first prompt that never arrived goes into a chat of its own when somebody else has that one", async () => {
  const { store, sockets } = setup()
  jest.useFakeTimers()
  try {
    store.subscribe(() => {})
    sockets[0]!.hello()
    const begun = store.begin("claude", "/w", [{ type: "text", text: "hi" }])
    sockets[0]!.say({ id: sockets[0]!.sent[0]!.id, result: { ...session, id: "old" } })
    await settled()
    expect(sockets[0]!.sent.at(-1)).toMatchObject({
      method: "session/prompt",
      params: { sessionId: "old", first: true },
    })
    sockets[0]!.onclose?.({ code: 1006 })
    while (sockets.length === 1) {
      jest.advanceTimersByTime(500)
      await settled()
    }
    const back = sockets[1]!
    back.hello()
    const seen = new Set<number>()
    const prompts: unknown[] = []
    for (let i = 0; i < 10; i++) {
      for (const { id, method, params } of back.sent.filter((one) => !seen.has(one.id))) {
        seen.add(id)
        if (method === "session/prompt") prompts.push(params.sessionId)
        if (method === "session/create") back.say({ id, result: { ...session, id: "new" } })
        else if (params.sessionId === "old") back.say({ id, error: "This chat was begun from somewhere else" })
        else if (method === "session/prompt") back.say({ id, result: null })
        else if (method === "session/open") back.say({ id, result: { state, events: [] } })
      }
      await settled()
    }
    expect(prompts).toEqual(["old", "new"])
    expect(await begun).toBe("new")
  } finally {
    jest.useRealTimers()
  }
})

test("a node of another version is listened to if one of the two still speaks the other's", () => {
  const statusWith = (protocol: number, oldest: number) => {
    const { store, sockets } = setup()
    store.subscribe(() => {})
    sockets[0]!.hello(protocol, [session], oldest)
    return store.view().status
  }
  expect(statusWith(PROTOCOL_VERSION + 1, PROTOCOL_VERSION + 1)).toBe("outdated")
  expect(statusWith(PROTOCOL_VERSION + 1, PROTOCOL_VERSION)).toBe("online")
  expect(statusWith(OLDEST_PROTOCOL - 1, 1)).toBe("outdated")
})

test("a computer away for an update is known as one that this page understood, or did not", () => {
  const { store, sockets } = setup()
  store.subscribe(() => {})
  const [socket] = sockets
  const awayAfter = (protocol: number, oldest: number) => {
    socket!.hello(protocol, [session], oldest)
    socket!.onclose!({ code: 1006 })
    return store.view()
  }
  expect(awayAfter(PROTOCOL_VERSION, OLDEST_PROTOCOL)).toMatchObject({ status: "offline", understood: true })
  expect(awayAfter(OLDEST_PROTOCOL - 1, 1)).toMatchObject({ status: "offline", understood: false })
  expect(awayAfter(PROTOCOL_VERSION + 1, PROTOCOL_VERSION + 1)).toMatchObject({ status: "offline", understood: false })
})

test("a computer that is too old is told to update, and asked for nothing else", async () => {
  const { store, sockets } = setup()
  store.subscribe(() => {})
  const [socket] = sockets
  // As 0.2.0-beta.12 begins before it has looked for a newer one. The rest could mean anything.
  const early = { version: "0.2.0-beta.12", stage: "found" }
  socket!.say({ event: "hello", protocol: 1, oldest: 1, name: "Mini", update: early } as unknown as NodeMessage)
  expect(store.view()).toMatchObject({ status: "outdated", protocol: 1, name: "Mini", update: early })
  await expect(store.request("agent/list", {})).rejects.toThrow("not connected")

  const updating = store.update(true)
  expect(socket!.sent).toMatchObject([{ method: "update/check", params: {} }])
  const update = { ...early, next: "0.2.0-beta.13" } as Update
  socket!.say({ event: "update", update })
  socket!.say({ id: socket!.sent[0]!.id, result: null })
  await settled()
  expect(socket!.sent[1]).toMatchObject({ method: "update/now", params: { anyway: true } })
  socket!.say({ id: socket!.sent[1]!.id, result: [] })
  expect(await updating).toEqual([])
  socket!.say({ event: "session_removed", sessionId: "s" })
  socket!.say({ event: "update", update: { ...update, stage: "starting" } })
  expect(store.view()).toMatchObject({ status: "outdated", update: { stage: "starting" } })
})

test("what is said while a session opens is not lost", async () => {
  const { store, sockets } = setup()
  store.subscribeSession("s", () => {})
  const [socket] = sockets
  socket!.hello()
  expect(socket!.sent).toMatchObject([{ method: "session/open", params: { sessionId: "s", after: 0 } }])
  socket!.say({ event: "log", sessionId: "s", entries: [say(2, "b")] })
  await drawn()
  expect(store.session("s").loaded).toBe(false)
  socket!.say({ id: 1, result: { state, events: [say(1, "a")] } })
  await drawn()
  expect(textOf(store)).toEqual(["ab"])
})

test("a session read ahead is asked for once, and left again when nobody opens it", async () => {
  const { store, sockets } = setup()
  store.subscribe(() => {})
  const [socket] = sockets
  socket!.hello()
  const asked = () => socket!.sent.map(({ method }) => method)

  const first = store.readAhead("s")
  const stop = store.subscribeSession("s", () => {})
  expect(asked()).toEqual(["session/open"])
  socket!.say({ id: 1, result: { state, events: [say(1, "a")] } })
  await first
  expect(textOf(store)).toEqual(["a"])
  socket!.say({ event: "log", sessionId: "s", entries: [say(2, "b")] })
  await drawn()
  expect(textOf(store)).toEqual(["ab"])
  stop()

  const other = store.readAhead("t")
  socket!.say({ id: socket!.sent.at(-1)!.id, result: { state, events: [say(1, "c")] } })
  await other
  expect(store.session("t").loaded).toBe(true)
  expect(asked()).toEqual(["session/open", "session/leave", "session/open", "session/leave"])
})

test("a page that looks away for a moment while its session is read ahead still follows it", async () => {
  const { store, sockets } = setup()
  store.subscribe(() => {})
  const [socket] = sockets
  socket!.hello()
  const ahead = store.readAhead("s")
  store.subscribeSession("s", () => {})()
  store.subscribeSession("s", () => {})
  socket!.say({ id: 1, result: { state, events: [say(1, "a")] } })
  await ahead
  expect(socket!.sent.map(({ method }) => method)).toEqual(["session/open"])
  socket!.say({ event: "log", sessionId: "s", entries: [say(2, "b")] })
  await drawn()
  expect(textOf(store)).toEqual(["ab"])
})

test("a page that stays hidden does without what is said, and asks for it when it is seen", async () => {
  await inHiddenPage(async (page) => {
    const { store, sockets } = setup()
    store.subscribeSession("s", () => {})
    page.visibilityState = "visible"
    sockets[0]!.hello()
    await settled()
    const { sent } = sockets[0]!
    sockets[0]!.say({ id: sent[0]!.id, result: { state, events: [say(1, "a")] } })
    await settled()
    const asked = () => sent.splice(0).map(({ method, params }) => [method, params["after"]])
    asked()

    store.rest()
    jest.advanceTimersByTime(4000)
    store.seen()
    jest.advanceTimersByTime(10_000)
    expect(asked()).toEqual([])

    store.rest()
    jest.advanceTimersByTime(5000)
    expect(asked()).toEqual([["session/pause", undefined]])
    // Read anew while it is hidden, it is paused again.
    sockets[0]!.say({ event: "log_cut", sessionId: "s", seq: 9 })
    await settled()
    sockets[0]!.say({ id: sent[0]!.id, result: { state, events: [say(1, "a")] } })
    await settled()
    expect(asked()).toEqual([
      ["session/open", 0],
      ["session/pause", undefined],
    ])

    store.seen()
    await settled()
    const { id } = sent[0]!
    expect(asked()).toEqual([["session/open", 1]])
    sockets[0]!.say({ id, result: { state, events: [say(2, "b")] } })
    await settled()
    expect(textOf(store)).toEqual(["ab"])
  })
})

test("a computer that knows no pause goes on telling a hidden page", async () => {
  await inHiddenPage(async () => {
    const { store, sockets } = setup()
    store.subscribeSession("s", () => {})
    sockets[0]!.hello(PAUSES_SINCE - 1)
    await settled()
    sockets[0]!.say({ id: sockets[0]!.sent[0]!.id, result: { state, events: [say(1, "a")] } })
    await settled()
    jest.advanceTimersByTime(10_000)
    store.seen()
    await settled()
    expect(sockets[0]!.sent.map(({ method }) => method)).toEqual(["session/open"])
  })
})

/** Eight sessions stay read: these, and three that a test is about. */
const OTHERS = ["1", "2", "3", "4", "5"]

/** Someone looks at the session. The node answers with what is asked for, of two entries. */
async function look(store: NodeStore, socket: FakeSocket, sessionId: string) {
  const stop = store.subscribeSession(sessionId, () => {})
  const { id, params } = socket.sent.at(-1)!
  const events = [say(1, "a"), say(2, "b")].filter(({ seq }) => seq > Number(params.after))
  socket.say({ id, result: { state: { ...state, usage: { used: 1, size: 2 } }, events } })
  await settled()
  return { stop, after: params.after }
}

test("what was said in a session stays read for the ones left last, and is read again for the others", async () => {
  const { store, sockets } = setup()
  store.subscribe(() => {})
  const [socket] = sockets
  socket!.hello()
  for (const id of ["t", "s", "t", ...OTHERS, "u", "v"]) {
    const { stop } = await look(store, socket!, id)
    stop()
    await drawn()
  }
  expect(["s", "t", "u", "v"].map((id) => store.session(id).loaded)).toEqual([false, true, true, true])
  expect(store.session("s").state.usage).toEqual({ used: 1, size: 2 })

  const again = await look(store, socket!, "s")
  expect(again.after).toBe(0)
  expect(textOf(store)).toEqual(["ab"])

  // From one page to the next: the first is left before the second is taken.
  again.stop()
  expect((await look(store, socket!, "t")).after).toBe(2)
  await drawn()
  expect(store.session("t").loaded).toBe(true)
})

test("a session that is let go while it is asked for more is whole when the answer comes", async () => {
  const { store, sockets } = setup()
  store.subscribe(() => {})
  const [socket] = sockets
  socket!.hello()
  ;(await look(store, socket!, "s")).stop()
  store.subscribeSession("s", () => {})()
  const { id, params } = socket!.sent.at(-2)!
  expect(params.after).toBe(2)
  for (const other of ["t", ...OTHERS, "u", "v"]) (await look(store, socket!, other)).stop()
  await drawn()
  expect(store.session("s").loaded).toBe(false)
  socket!.say({ id, result: { state, events: [say(3, "c")] } })
  await settled()
  expect(textOf(store)).toEqual(["abc"])
})

test("a session that was only pressed takes no place of one that was left", async () => {
  const { store, sockets } = setup()
  store.subscribe(() => {})
  const [socket] = sockets
  socket!.hello()
  for (const id of ["s", ...OTHERS, "t", "u"]) (await look(store, socket!, id)).stop()
  for (const id of ["v", "w"]) {
    const ahead = store.readAhead(id)
    // Its page is built out of sight, and goes again.
    const stop = store.subscribeSession(id, () => {})
    socket!.say({ id: socket!.sent.at(-1)!.id, result: { state, events: [say(1, "a")] } })
    await ahead
    stop()
    await drawn()
  }
  expect(["s", "t", "u", "v", "w"].map((id) => store.session(id).loaded)).toEqual([true, true, true, false, true])
  // One that was seen after the press counts as the others do, and one that was read already keeps its place.
  store.looked("w")
  await store.readAhead("s")
  store.subscribeSession("s", () => {})()
  store.subscribeSession("u", () => {})()
  await drawn()
  expect(["s", "t", "u", "w"].map((id) => store.session(id).loaded)).toEqual([false, true, true, true])
})

test("a session whose log comes after it was left is let go too, and takes nothing more", async () => {
  const { store, sockets } = setup()
  store.subscribe(() => {})
  const [socket] = sockets
  socket!.hello()
  const all = ["s", ...OTHERS, "t", "u", "v"]
  const asked = all.map((id) => {
    store.subscribeSession(id, () => {})()
    return socket!.sent.at(-2)!.id
  })
  await drawn()
  for (const id of asked) socket!.say({ id, result: { state, events: [say(1, "a")] } })
  await drawn()
  expect(all.filter((id) => !store.session(id).loaded)).toEqual(["s"])
  socket!.say({ event: "log", sessionId: "s", entries: [say(2, "b")] })
  await drawn()
  expect((await look(store, socket!, "s")).after).toBe(0)
  expect(textOf(store)).toEqual(["ab"])
})

test("a tab that is moved or closed is there at once, and then as the node says", async () => {
  const { store, sockets } = setup()
  store.subscribeSession("s", () => {})
  const [socket] = sockets
  socket!.hello()
  const tabs = ["a", "b", "c"].map((id) => ({ id, kind: "blank" as const }))
  socket!.say({ id: 1, result: { state: { ...state, bench: { tabs, canReopen: false } }, events: [] } })
  await drawn()
  const shown = () =>
    store
      .session("s")
      .state.bench.tabs.map(({ id }) => id)
      .join("")
  void store.moveTab("s", "a", 2)
  expect(shown()).toBe("bca")
  void store.closeTabs("s", ["c"])
  expect(shown()).toBe("ba")
  expect(socket!.sent.slice(-2)).toMatchObject([
    { method: "bench/move", params: { tabId: "a", to: 2 } },
    { method: "bench/close", params: { tabIds: ["c"] } },
  ])
  socket!.say({ event: "state", sessionId: "s", state: { bench: { tabs, canReopen: true } } })
  await drawn()
  expect(shown()).toBe("abc")
})

test("a closed tab is brought back once the connection is there again, but not when that takes too long", async () => {
  jest.useFakeTimers()
  try {
    const { store, sockets } = setup()
    store.subscribe(() => {})
    sockets[0]!.hello()
    sockets[0]!.onclose?.({ code: 1006 })
    const back = store.reopenTab("s", "t", Date.now() + 50_000)
    const late = store.reopenTab("s", "u", Date.now() + 100).catch((error: Error) => error.message)
    await settled()
    for (let i = 0; i < 4; i++) {
      jest.advanceTimersByTime(500)
      await settled()
    }
    expect(await late).toBe("Veynode is not connected")
    const socket = sockets.at(-1)!
    socket.hello()
    await settled()
    const asked = socket.sent.filter(({ method }) => method === "bench/reopen")
    expect(asked).toMatchObject([{ params: { sessionId: "s", tabId: "t" } }])
    socket.say({ id: asked[0]!.id, result: "t" })
    expect(await back).toBe("t")
  } finally {
    jest.useRealTimers()
  }
})

test("after a lost connection it asks only for what it does not have", async () => {
  const { store, sockets } = setup()
  store.subscribeSession("s", () => {})
  sockets[0]!.hello()
  sockets[0]!.say({ id: 1, result: { state, events: [say(1, "a")] } })
  await drawn()
  const asked = store.request("session/cancel", { sessionId: "s" })
  sockets[0]!.onclose?.({ code: 1006 })
  await expect(asked).rejects.toThrow("The connection was lost")
  expect(store.view().status).toBe("offline")
  await Bun.sleep(600)
  sockets[1]!.hello()
  expect(sockets[1]!.sent).toMatchObject([{ method: "session/open", params: { after: 1 } }])
  sockets[1]!.say({ id: sockets[1]!.sent[0]!.id, result: { state, events: [say(2, "b")] } })
  await drawn()
  expect(textOf(store)).toEqual(["ab"])
})

/** Texts that are not one message, each an item of its own. */
const texts = (from: number, count: number) =>
  Array.from({ length: count }, (_, i): SessionEvent => {
    const content = { type: "text" as const, text: "a" }
    const seq = from + i
    return {
      seq,
      at: seq,
      type: "update",
      update: { sessionUpdate: "agent_message_chunk", messageId: `${seq}`, content },
    }
  })
const earlier = (seq: number) => ({ seq, at: seq, running: false })

test("a long session is read from its end, and what is before that when the reader goes there", async () => {
  const { store, sockets } = setup()
  store.subscribeSession("s", () => {})
  const [socket] = sockets
  socket!.hello()
  expect(socket!.sent).toMatchObject([{ method: "session/open", params: { after: 0 } }])
  socket!.say({ id: 1, result: { state, events: [say(11, "end")], earlier: earlier(11) } })
  await settled()
  void store.readEarlier("s")
  void store.readEarlier("s")
  expect(socket!.sent.slice(1)).toMatchObject([{ method: "session/earlier", params: { before: 11 } }])
  // The connection goes before it comes: the next one brings it.
  socket!.onclose?.({ code: 1006 })
  await settled()
  store.hurry()
  sockets[1]!.hello()
  expect(sockets[1]!.sent).toMatchObject([{ method: "session/open", params: { after: 11 } }])
  sockets[1]!.say({ id: sockets[1]!.sent[0]!.id, result: { state, events: [] } })
  await settled()
  expect(sockets[1]!.sent.slice(1)).toMatchObject([{ method: "session/earlier", params: { before: 11 } }])
  sockets[1]!.say({ id: sockets[1]!.sent[1]!.id, result: { events: texts(1, 2) } })
  await settled()
  expect(textOf(store)).toEqual(["a", "a", "end"])
  await store.readEarlier("s")
  expect(sockets[1]!.sent).toHaveLength(2)
})

test("a session that got long is read again without its beginning, but not under the eyes of who reads there", async () => {
  const { store, sockets } = setup()
  store.subscribeSession("s", () => {})
  const [socket] = sockets
  socket!.hello()
  socket!.say({ id: 1, result: { state, events: texts(1, 10) } })
  await settled()
  const place = readingPlace("s")
  place.onAtEndChange?.(false)
  socket!.say({ event: "log", sessionId: "s", entries: texts(11, 800) })
  await drawn()
  expect(textOf(store)).toHaveLength(810)
  expect(socket!.sent).toHaveLength(1)
  place.onAtEndChange?.(true)
  socket!.say({ event: "log", sessionId: "s", entries: texts(811, 1) })
  await drawn()
  expect(socket!.sent.slice(1)).toMatchObject([{ method: "session/open", params: { after: 0 } }])
  // What comes meanwhile is not lost, and all of it is there until the answer is.
  socket!.say({ event: "log", sessionId: "s", entries: texts(812, 1) })
  await drawn()
  expect(textOf(store).length).toBeGreaterThan(800)
  socket!.say({ id: 2, result: { state, events: texts(700, 112), earlier: earlier(700) } })
  await drawn()
  expect(textOf(store)).toHaveLength(113)
})

/** What the list of a reader says who sees only this row. */
const seeing = (id: string) => () => ({ reader: id, first: id, last: id })
const seqsOf = (store: NodeStore) => store.session("s").timeline.items.map(({ seq }) => seq)
const asked = (seq: number): SessionEvent => ({
  seq,
  at: seq,
  type: "question",
  requestId: "q",
  message: "Which one?",
  schema: { type: "object", properties: {} },
})

test("a reader who is further up has only so much of a session, and its end again when they go there", async () => {
  const { store, sockets } = setup()
  store.subscribeSession("s", () => {})
  const [socket] = sockets
  const place = readingPlace("s", () => store.readEnd("s"))
  socket!.hello()
  socket!.say({ id: 1, result: { state, events: texts(9001, 1000), earlier: earlier(9001) } })
  await settled()
  place.onAtEndChange?.(false)
  for (const [id, start] of [
    [2, 6501],
    [3, 4001],
  ] as const) {
    void store.readEarlier("s", seeing(store.session("s").timeline.items[0]!.id))
    socket!.say({ id, result: { events: texts(start, 2500), earlier: earlier(start) } })
    await settled()
  }
  expect([seqsOf(store).length, seqsOf(store)[0]]).toEqual([5000, 4001])
  // What comes would be behind a gap. But a question waits for them.
  socket!.say({ event: "log", sessionId: "s", entries: [...texts(10_001, 1), asked(10_002)] })
  await drawn()
  expect(seqsOf(store).at(-1)).toBe(9000)
  expect(store.session("s").timeline.cut).toMatchObject([{ kind: "question", id: "q" }])
  // Nor is it asked for with another connection.
  socket!.onclose?.({ code: 1006 })
  store.hurry()
  sockets[1]!.hello()
  expect(sockets[1]!.sent).toMatchObject([{ method: "session/open", params: { after: 10_002 } }])
  sockets[1]!.say({ id: sockets[1]!.sent[0]!.id, result: { state, events: texts(10_003, 1) } })
  await drawn()
  expect(seqsOf(store).at(-1)).toBe(9000)
  place.onAtEndChange?.(true)
  expect(sockets[1]!.sent.slice(1)).toMatchObject([{ method: "session/open", params: { after: 0 } }])
  sockets[1]!.say({
    id: sockets[1]!.sent[1]!.id,
    result: { state, events: texts(9801, 203), earlier: earlier(9801) },
  })
  await drawn()
  expect([seqsOf(store)[0], seqsOf(store).at(-1)]).toEqual([9801, 10_003])
  sockets[1]!.say({ event: "log", sessionId: "s", entries: texts(10_004, 1) })
  await drawn()
  expect(seqsOf(store).at(-1)).toBe(10_004)
})

test("a reader who was further up reads on down to the end, and what is far above them goes", async () => {
  const { store, sockets } = setup()
  store.subscribeSession("s", () => {})
  const [socket] = sockets
  const place = readingPlace("s")
  socket!.hello()
  socket!.say({ id: 1, result: { state, events: texts(9001, 1000), earlier: earlier(9001) } })
  await settled()
  place.onAtEndChange?.(false)
  for (const [id, start] of [
    [2, 6001],
    [3, 4001],
    [4, 1],
  ] as const) {
    void store.readEarlier("s", seeing(store.session("s").timeline.items[0]!.id))
    const count = seqsOf(store)[0]! - start
    socket!.say({ id, result: { events: texts(start, count), ...(start > 1 && { earlier: earlier(start) }) } })
    await settled()
  }
  expect([seqsOf(store)[0], seqsOf(store).at(-1)]).toEqual([1, 6500])
  void store.readLater("s", seeing("6490"))
  expect(socket!.sent.at(-1)).toMatchObject({ method: "session/later", params: { from: 6501 } })
  // Meanwhile the agent goes on.
  socket!.say({ event: "log", sessionId: "s", entries: texts(10_001, 1) })
  socket!.say({ id: 5, result: { events: texts(6501, 1500), later: earlier(8001) } })
  await drawn()
  // The last place where a part begins that is far enough above them.
  expect([seqsOf(store)[0], seqsOf(store).at(-1), seqsOf(store).length]).toEqual([1, 8000, 8000])
  void store.readLater("s", seeing("7990"))
  socket!.say({ id: 6, result: { events: texts(8001, 2001) } })
  await drawn()
  expect([seqsOf(store)[0], seqsOf(store).at(-1), seqsOf(store).length]).toEqual([4001, 10_002 - 1, 6001])
  expect(store.session("s").timeline.cut).toBeUndefined()
  socket!.say({ event: "log", sessionId: "s", entries: texts(10_002, 1) })
  await drawn()
  expect(seqsOf(store).at(-1)).toBe(10_002)
  place.onAtEndChange?.(true)
})

test("the rows that a list asks for stay on both sides, also where they are more than there should be", async () => {
  const { store, sockets } = setup()
  store.subscribeSession("s", () => {})
  const [socket] = sockets
  const place = readingPlace("s")
  socket!.hello()
  socket!.say({ id: 1, result: { state, events: texts(9001, 1000), earlier: earlier(9001) } })
  await settled()
  place.onAtEndChange?.(false)
  let rows = { reader: "9001", first: "9001", last: "9800" }
  const list = () => rows
  void store.readEarlier("s", list)
  socket!.say({ id: 2, result: { events: texts(4001, 5000), earlier: earlier(4001) } })
  await settled()
  expect([seqsOf(store)[0], seqsOf(store).at(-1)]).toEqual([4001, 10_000])
  // They go up while the next one is on its way.
  void store.readEarlier("s", list)
  rows = { reader: "4100", first: "4001", last: "8900" }
  socket!.say({ id: 3, result: { events: texts(3001, 1000), earlier: earlier(3001) } })
  await settled()
  expect([seqsOf(store)[0], seqsOf(store).at(-1)]).toEqual([3001, 8900])
  void store.readLater("s", list)
  rows = { reader: "8800", first: "3900", last: "8900" }
  socket!.say({ id: 4, result: { events: texts(8901, 1100) } })
  await drawn()
  expect([seqsOf(store)[0], seqsOf(store).at(-1)]).toEqual([3001, 10_000])
  place.onAtEndChange?.(true)
})

test("they stay also when the reader leaves and comes back, when their list is gone", async () => {
  const { store, sockets } = setup()
  const stop = store.subscribeSession("s", () => {})
  const [socket] = sockets
  const place = readingPlace("s")
  socket!.hello()
  socket!.say({ id: 1, result: { state, events: texts(9001, 1000), earlier: earlier(9001) } })
  await settled()
  place.onAtEndChange?.(false)
  let isThere = true
  void store.readEarlier("s", () => (isThere ? { reader: "4100", first: "4001", last: "9800" } : undefined))
  socket!.say({ id: 2, result: { events: texts(4001, 5000), earlier: earlier(4001) } })
  await settled()
  expect(seqsOf(store).at(-1)).toBe(9800)
  stop()
  isThere = false
  store.subscribeSession("s", () => {})
  await settled()
  const { id } = socket!.sent.at(-1)!
  socket!.say({ id, result: { state, events: texts(4001, 6000), earlier: earlier(4001) } })
  await settled()
  expect(seqsOf(store).at(-1)).toBe(9800)
  // The end is read once, however often they ask for it.
  const asked = socket!.sent.length
  void store.toEnd("s")
  void store.toEnd("s")
  await settled()
  expect(socket!.sent).toHaveLength(asked + 1)
  place.onAtEndChange?.(true)
})

test("a part that could not be read is asked for again by itself, while the reader is there", async () => {
  jest.useFakeTimers()
  const place = readingPlace("s")
  try {
    const { store, sockets } = setup()
    const stop = store.subscribeSession("s", () => {})
    const [socket] = sockets
    const pass = async (ms: number) => {
      for (let left = ms; left > 0; left -= 500) {
        await settled()
        jest.advanceTimersByTime(500)
      }
      await settled()
    }
    const last = () => socket!.sent.at(-1)!
    const fail = () => socket!.say({ id: last().id, error: "The log could not be read" })
    socket!.hello()
    socket!.say({ id: 1, result: { state, events: texts(9001, 1000), earlier: earlier(9001) } })
    await settled()
    place.onAtEndChange?.(false)
    const rows = seeing("100")
    void store.readEarlier("s", rows)
    fail()
    await pass(500)
    expect(socket!.sent).toHaveLength(2)
    await pass(500)
    expect(last()).toMatchObject({ id: 3, method: "session/earlier", params: { before: 9001 } })
    // The next time it waits longer.
    fail()
    await pass(1500)
    expect(socket!.sent).toHaveLength(3)
    await pass(500)
    expect(last()).toMatchObject({ id: 4, method: "session/earlier", params: { before: 9001 } })
    socket!.say({ id: 4, result: { events: texts(1, 9000) } })
    await settled()
    const from = seqsOf(store).at(-1)! + 1
    void store.readLater("s", rows)
    fail()
    await pass(1000)
    expect(socket!.sent.slice(4)).toMatchObject([
      { method: "session/later", params: { from } },
      { method: "session/later", params: { from } },
    ])
    fail()
    stop()
    await pass(60_000)
    expect(socket!.sent.slice(6)).toMatchObject([{ method: "session/leave" }])
  } finally {
    place.onAtEndChange?.(true)
    jest.useRealTimers()
  }
})

test("what a reader sees who is further up stays, however much comes before it or behind it", async () => {
  const { store, sockets } = setup()
  store.subscribeSession("s", () => {})
  const place = readingPlace("s")
  sockets[0]!.hello()
  sockets[0]!.say({ id: 1, result: { state, events: texts(9001, 1000), earlier: earlier(9001) } })
  await settled()
  place.onAtEndChange?.(false)
  // A long turn, in which no part can begin.
  void store.readEarlier("s")
  sockets[0]!.say({ id: 2, result: { events: texts(3001, 6000), earlier: earlier(3001) } })
  await settled()
  expect([seqsOf(store).length, seqsOf(store).at(-1)]).toEqual([7000, 10_000])
  // They rest on the last one. The phone sleeps, and the agent goes on for hours.
  place.onPositionChange?.({ key: "10000", top: 0, seen: undefined })
  sockets[0]!.onclose?.({ code: 1006 })
  store.hurry()
  sockets[1]!.hello()
  sockets[1]!.say({ id: sockets[1]!.sent[0]!.id, result: { state, events: texts(10_001, 20_000) } })
  await drawn()
  expect([seqsOf(store).length, seqsOf(store).at(-1)]).toEqual([9499, 12_499])
  place.onPositionChange?.(undefined)
  place.onAtEndChange?.(true)
})

test("what was read of a beginning stays when a session was opened twice meanwhile", async () => {
  const { store, sockets } = setup()
  const stop = store.subscribeSession("s", () => {})
  const place = readingPlace("s")
  const [socket] = sockets
  socket!.hello()
  socket!.say({ id: 1, result: { state, events: texts(601, 600), earlier: earlier(601) } })
  await settled()
  place.onAtEndChange?.(false)
  // It is left and looked at again, twice, and both answers are on their way when the part before comes.
  stop()
  store.subscribeSession("s", () => {})()
  store.subscribeSession("s", () => {})
  const opens = () => socket!.sent.filter(({ method }) => method === "session/open").map(({ id }) => id)
  const [, first, second] = opens()
  void store.readEarlier("s")
  socket!.say({ id: first!, result: { state, events: texts(1201, 5) } })
  await settled()
  socket!.say({ id: socket!.sent.at(-1)!.id, result: { events: texts(1, 600) } })
  await settled()
  expect(seqsOf(store)[0]).toBe(1)
  socket!.say({ id: second!, result: { state, events: texts(1201, 9) } })
  await settled()
  expect(socket!.sent.at(-1)).toMatchObject({ method: "session/open", params: { after: 0, from: 1 } })
  expect(seqsOf(store)[0]).toBe(1)
  place.onAtEndChange?.(true)
})

test("a session opens at an entry far up, and one that is open reads up to there", async () => {
  const { store, sockets } = setup()
  const [seq, further] = [700, 90]
  const stop = store.subscribeSession("s", () => {})
  const [socket] = sockets
  socket!.hello()
  socket!.say({ id: 1, result: { state, events: texts(9001, 600), earlier: earlier(9001) } })
  await settled()
  stop()
  await store.readAt("s", seq)
  // Its page does not show the end first.
  expect(store.session("s").readable).toBe(false)
  store.subscribeSession("s", () => {})
  await settled()
  expect(socket!.sent.at(-1)).toMatchObject({ method: "session/open", params: { after: 0, from: seq } })
  socket!.say({ id: socket!.sent.at(-1)!.id, result: { state, events: texts(601, 9000), earlier: earlier(601) } })
  await settled()
  expect(opensAt("s", store.session("s").timeline)).toMatchObject({ key: String(seq) })
  void store.readAt("s", further)
  await settled()
  expect(socket!.sent.at(-1)).toMatchObject({ method: "session/open", params: { after: 0, from: further } })
  readingPlace("s").onPositionChange?.(undefined)
})

test("a part of the log is not shown when the reader wants something else before it is here", async () => {
  const { store, sockets } = setup()
  store.subscribeSession("s", () => {})
  const [socket] = sockets
  const asked = () => socket!.sent.at(-1)!
  const range = () => [seqsOf(store)[0], seqsOf(store).at(-1)]
  socket!.hello()
  socket!.say({ id: 1, result: { state, events: texts(9001, 600), earlier: earlier(9001) } })
  await settled()

  // They close the bar, or scroll.
  const far = store.readAt("s", 90)
  const first = asked()
  expect(first.params).toMatchObject({ after: 0, from: 90 })
  store.stay("s")
  await settled()
  expect(placeOf("s")).toBeUndefined()
  // What came meanwhile is still asked for.
  expect(asked()).toMatchObject({ method: "session/open", params: { after: 9600 } })
  expect(asked().params).not.toMatchObject({ from: 90 })
  socket!.say({ id: first.id, result: { state, events: texts(1, 9600) } })
  expect(await far).toBe(false)
  expect(range()).toEqual([9001, 9600])
  socket!.say({ id: asked().id, result: { state, events: texts(9601, 2) } })
  await drawn()
  expect(range()).toEqual([9001, 9602])

  // They go on to what is here, and then to another part: only that is shown.
  const second = store.readAt("s", 90)
  const { id: voided } = asked()
  expect(await store.readAt("s", 9100)).toBe(true)
  const third = store.readAt("s", 5000)
  await settled()
  expect(asked().params).toMatchObject({ after: 0, from: 5000 })
  socket!.say({ id: voided, result: { state, events: texts(1, 9602) } })
  expect(await second).toBe(false)
  expect(range()).toEqual([9001, 9602])
  socket!.say({ id: asked().id, result: { state, events: texts(4801, 4802), earlier: earlier(4801) } })
  expect(await third).toBe(true)
  expect(range()[0]).toBe(4801)
  readingPlace("s").onPositionChange?.(undefined)
})

test("an answer that is not for the last step does not have that one forgotten", async () => {
  const { store, sockets } = setup()
  store.subscribeSession("s", () => {})
  const [socket] = sockets
  const asked = () => socket!.sent.at(-1)!
  socket!.hello()
  socket!.say({ id: 1, result: { state, events: texts(9001, 600), earlier: earlier(9001) } })
  await settled()
  // To a far message, back to one that is here, and to the far one again.
  void store.readAt("s", 90)
  await store.readAt("s", 9100)
  await settled()
  const between = asked()
  expect(between.params).toMatchObject({ after: 9600 })
  const far = store.readAt("s", 90)
  const last = asked()
  expect(last.params).toMatchObject({ after: 0, from: 90 })
  socket!.say({ id: between.id, result: { state, events: [] } })
  await settled()
  store.stay("s")
  expect(placeOf("s")).toBeUndefined()
  socket!.say({ id: last.id, result: { state, events: texts(1, 5000), later: 5001 } })
  expect(await far).toBe(false)
  await settled()
  expect([seqsOf(store)[0], seqsOf(store).at(-1)]).toEqual([9001, 9600])
})

test("a step to a far part goes on with the next connection, unless the reader wants something else by then", async () => {
  for (const wants of [true, false]) {
    const { store, sockets } = setup()
    store.subscribeSession("s", () => {})
    sockets[0]!.hello()
    sockets[0]!.say({ id: 1, result: { state, events: texts(9001, 600), earlier: earlier(9001) } })
    await settled()
    let came: boolean | undefined
    void store.readAt("s", 90).then((is) => (came = is))
    sockets[0]!.onclose?.({ code: 1006 })
    await settled()
    expect(came).toBeUndefined()
    if (!wants) store.stay("s")
    await settled()
    store.hurry()
    sockets[1]!.hello()
    await settled()
    const { id, params } = sockets[1]!.sent.at(-1)!
    if (wants) expect(params).toMatchObject({ after: 0, from: 90 })
    else expect(params).toMatchObject({ after: 9600 })
    sockets[1]!.say({ id, result: { state, events: wants ? texts(1, 5000) : [], ...(wants && { later: 5001 }) } })
    await settled()
    expect(came).toBe(wants)
    expect(store.hasEntry("s", 90)).toBe(wants)
    readingPlace("s").onPositionChange?.(undefined)
  }
})

test("what the reader sees stays when much is read for a fling, and no more is read than that needs", async () => {
  const { store, sockets } = setup()
  store.subscribeSession("s", () => {})
  const [socket] = sockets
  const place = readingPlace("s")
  socket!.hello()
  socket!.say({ id: 1, result: { state, events: texts(9001, 1000), earlier: earlier(9001) } })
  await settled()
  place.onAtEndChange?.(false)
  const reader = store.session("s").timeline.items[900]!.id
  void store.readEarlier("s", seeing(reader), false)
  socket!.say({ id: 2, result: { events: texts(4501, 4500), earlier: earlier(4501) } })
  await settled()
  expect(store.session("s").timeline.items.some(({ id }) => id === reader)).toBe(true)
  void store.readEarlier("s", seeing(reader), false)
  expect(socket!.sent).toHaveLength(2)
  void store.readEarlier("s", seeing(reader), true)
  expect(socket!.sent).toHaveLength(3)
  place.onAtEndChange?.(true)
})

test("what is sent from further up is there, also when the reader scrolls on meanwhile", async () => {
  const { store, sockets } = setup()
  store.subscribeSession("s", () => {})
  const [socket] = sockets
  const place = readingPlace("s", () => store.readEnd("s"))
  socket!.hello()
  socket!.say({ id: 1, result: { state, events: texts(9001, 1000), earlier: earlier(9001) } })
  await settled()
  place.onAtEndChange?.(false)
  for (const [id, start] of [
    [2, 6501],
    [3, 4001],
  ] as const) {
    void store.readEarlier("s", seeing(store.session("s").timeline.items[0]!.id))
    socket!.say({ id, result: { events: texts(start, 2500), earlier: earlier(start) } })
    await settled()
  }
  const sent = store.prompt("s", [{ type: "text", text: "Go on" }])
  expect(socket!.sent.slice(3)).toMatchObject([
    { id: 4, method: "session/open", params: { after: 0 } },
    { id: 5, method: "session/prompt" },
  ])
  place.onPositionChange?.({ key: "4100", top: 0, seen: undefined })
  socket!.say({ id: 4, result: { state, events: texts(9801, 200), earlier: earlier(9801) } })
  await settled()
  const prompt: SessionEvent = { seq: 10_001, at: 1, type: "prompt", content: [{ type: "text", text: "Go on" }] }
  socket!.say({ event: "log", sessionId: "s", entries: [prompt] })
  socket!.say({ id: 5, result: null })
  await sent
  expect([seqsOf(store)[0], textOf(store).at(-1)]).toEqual([9801, "Go on"])
  expect(socket!.sent).toHaveLength(5)
  place.onPositionChange?.(undefined)
  place.onAtEndChange?.(true)
})

test("what is sent is in the talk at once, and is the same row when the log has it", async () => {
  const { store, sockets } = setup()
  store.subscribeSession("s", () => {})
  const [socket] = sockets
  socket!.hello()
  socket!.say({ id: 1, result: { state, events: [say(1, "a")] } })
  await settled()
  const shown = () => {
    const { timeline, coming, state } = store.session("s")
    return { talk: withComing(timeline, coming).items.map(({ id }) => id), waits: state.queue.map(({ id }) => id) }
  }
  const send = (text: string) => {
    const sent = store.prompt("s", [{ type: "text", text }]).catch(() => {})
    const { id, params } = socket!.sent.at(-1)!
    return { sent, id, prompt: String(params.id) }
  }
  const one = send("one")
  expect(shown()).toEqual({ talk: ["1", one.prompt], waits: [] })
  // The agent is at work with the first one, or will be.
  const two = send("two")
  expect(shown()).toEqual({ talk: ["1", one.prompt], waits: [two.prompt] })
  const entry = (seq: number, id: string, text: string): SessionEvent => ({
    ...{ seq, at: seq, type: "prompt", id },
    content: [{ type: "text", text }],
  })
  socket!.say({ event: "log", sessionId: "s", entries: [entry(2, one.prompt, "one")] })
  expect(shown()).toEqual({ talk: ["1", one.prompt], waits: [two.prompt] })
  expect(store.session("s").coming).toEqual([])
  socket!.say({
    event: "log",
    sessionId: "s",
    entries: [{ ...entry(3, two.prompt, "two"), waited: true } as SessionEvent],
  })
  expect(shown()).toEqual({ talk: ["1", one.prompt, two.prompt], waits: [] })
  socket!.say({ event: "log", sessionId: "s", entries: [{ seq: 4, at: 4, type: "turn_end", stopReason: "end_turn" }] })
  await drawn()
  const three = send("three")
  expect(shown().talk).toContain(three.prompt)
  socket!.say({ id: three.id, error: "A file is not there any more" })
  await three.sent
  expect(shown()).toEqual({ talk: ["1", one.prompt, two.prompt], waits: [] })
  // It was at work with something else that this page did not know of yet.
  const four = send("four")
  const queue = [{ id: four.prompt, content: [] }]
  socket!.say({ event: "state", sessionId: "s", state: { queue } })
  expect(shown()).toEqual({ talk: ["1", one.prompt, two.prompt], waits: [four.prompt] })
})

test("an answer shows at once, and the question waits again when it did not arrive", async () => {
  const { store, sockets } = setup()
  store.subscribeSession("s", () => {})
  const [socket] = sockets
  socket!.hello()
  const options = [{ optionId: "yes", name: "Yes", kind: "allow_once" as const }]
  const ask: SessionEvent = {
    ...{ seq: 1, at: 1, type: "permission", requestId: "r", options },
    toolCall: { toolCallId: "t", title: "ls", kind: "execute" },
  }
  socket!.say({ id: 1, result: { state, events: [ask] } })
  await settled()
  const given = () => store.session("s").timeline.items.map((item) => item.kind === "tool" && item.ask?.answer)
  const press = () => {
    const answer = { kind: "option", optionId: "yes" } as const
    const done = store.request("session/answer", { sessionId: "s", requestId: "r", answer }).catch(() => {})
    return { done, id: socket!.sent.at(-1)!.id }
  }
  const first = press()
  expect(given()).toEqual(["allowed"])
  socket!.say({ id: first.id, error: "No" })
  await first.done
  expect(given()).toEqual([undefined])
  const second = press()
  const answer = { kind: "option", optionId: "yes" } as const
  socket!.say({ event: "log", sessionId: "s", entries: [{ seq: 2, at: 2, type: "answer", requestId: "r", answer }] })
  await drawn()
  // It arrived all the same: what the log says stays.
  socket!.say({ id: second.id, error: "This question is no longer open" })
  await second.done
  expect(given()).toEqual(["allowed"])
})

test("a setting shows from the press on, the last one of several, and the old one again when it failed", async () => {
  const { store, sockets } = setup()
  store.subscribe(() => {})
  const [socket] = sockets
  socket!.hello()
  const { git, terminal } = defaultConfig
  const set = (params: { git?: boolean; terminal?: { fontSize: number } }) => {
    const done = store.request("config/set", params).catch(() => {})
    return { done, id: socket!.sent.at(-1)!.id }
  }
  const [off, on] = [set({ git: !git }), set({ git })]
  expect(store.view().config.git).toBe(git)
  socket!.say({ event: "config", config: { ...defaultConfig, git: !git } })
  socket!.say({ id: off.id, result: null })
  await off.done
  expect(store.view().config.git).toBe(git)
  socket!.say({ event: "config", config: defaultConfig })
  socket!.say({ id: on.id, result: null })
  await on.done
  const size = set({ terminal: { fontSize: terminal.fontSize + 1 } })
  expect(store.view().config.terminal).toEqual({ ...terminal, fontSize: terminal.fontSize + 1 })
  socket!.say({ id: size.id, error: "config.json has a mistake in it" })
  await size.done
  expect(store.view().config).toEqual(defaultConfig)
})

test("what an agent writes out of the reader's sight waits a little, a question and older parts do not", async () => {
  jest.useFakeTimers()
  try {
    const { store, sockets } = setup()
    const [seen, stop] = [() => textOf(store).at(-1), store.subscribeSession("s", () => {})]
    const [socket] = sockets
    const log = (...entries: SessionEvent[]) => {
      socket!.say({ event: "log", sessionId: "s", entries })
      jest.advanceTimersByTime(1)
    }
    socket!.hello()
    socket!.say({ id: 1, result: { state, events: [say(11, "a")], earlier: earlier(11) } })
    await settled()
    store.seesEnd("s", false)
    log(say(12, "b"))
    jest.advanceTimersByTime(1500)
    log(say(13, "c"))
    expect(seen()).toBe("a")
    jest.advanceTimersByTime(1500)
    expect(seen()).toBe("abc")
    log(say(14, "d"))
    expect(seen()).toBe("abc")
    store.seesEnd("s", true)
    expect(seen()).toBe("abcd")
    store.seesEnd("s", false)
    log(say(15, "e"))
    log(asked(16))
    expect(store.session("s").timeline.items).toMatchObject([{ text: "abcde" }, { kind: "question" }])
    void store.readEarlier("s")
    socket!.say({ id: 2, result: { events: texts(1, 10) } })
    await settled()
    expect(textOf(store)).toHaveLength(12)
    stop()
  } finally {
    jest.useRealTimers()
  }
})

test("the sessions that were left further up do not add up without end", async () => {
  const { store, sockets } = setup()
  store.subscribe(() => {})
  const [socket] = sockets
  socket!.hello()
  const ids = ["a", "b", "c"]
  for (const id of ids) {
    const stop = store.subscribeSession(id, () => {})
    readingPlace(id).onAtEndChange?.(false)
    socket!.say({ id: socket!.sent.at(-1)!.id, result: { state, events: texts(1, 2000) } })
    await drawn()
    stop()
    await drawn()
  }
  expect(ids.map((id) => store.session(id).timeline.items.length)).toEqual([0, 2000, 2000])
  for (const id of ids) readingPlace(id).onAtEndChange?.(true)
})

test("a session that is opened again and again while it goes on does not get longer and longer", async () => {
  const { store, sockets } = setup()
  store.subscribe(() => {})
  const [socket] = sockets
  socket!.hello()
  const lengths: number[] = []
  for (let end = 400; end <= 2400; end += 400) {
    const stop = store.subscribeSession("s", () => {})
    const { id, params } = socket!.sent.at(-1)!
    // As the node: what is new, or for one who asks for all the last part.
    const isAll = params.after === 0 && end > 400
    const events = texts(end - 399, 400)
    socket!.say({ id, result: { state, events, ...(isAll && { earlier: earlier(end - 399) }) } })
    await drawn()
    stop()
    await drawn()
    lengths.push(textOf(store).length)
  }
  expect(Math.max(...lengths)).toBeLessThanOrEqual(1200)
})

test("a session whose log was put back to a day before is read anew", async () => {
  const { store, sockets } = setup()
  store.subscribeSession("s", () => {})
  sockets[0]!.hello()
  sockets[0]!.say({ id: 1, result: { state, events: [say(1, "a"), say(2, "b"), say(3, "c")] } })
  await settled()
  sockets[0]!.onclose?.({ code: 1006 })
  store.hurry()
  sockets[1]!.hello()
  sockets[1]!.say({ id: sockets[1]!.sent[0]!.id, result: { state, events: [say(1, "a"), say(2, "d")] } })
  await settled()
  expect(textOf(store)).toEqual(["ad"])
})

test("the parts that a page needs to be full are not left out again at once", async () => {
  const { store, sockets } = setup()
  store.subscribeSession("s", () => {})
  const [socket] = sockets
  socket!.hello()
  socket!.say({ id: 1, result: { state, events: texts(1001, 500), earlier: earlier(1001) } })
  await settled()
  void store.readEarlier("s")
  socket!.say({ id: 2, result: { events: texts(501, 500), earlier: earlier(501) } })
  await settled()
  socket!.say({ event: "log", sessionId: "s", entries: texts(1501, 10) })
  await drawn()
  expect(textOf(store)).toHaveLength(1010)
  expect(socket!.sent).toHaveLength(2)
})

test("a session is read again further back when something from there goes on", async () => {
  const { store, sockets } = setup()
  store.subscribeSession("s", () => {})
  const [socket] = sockets
  socket!.hello()
  socket!.say({ id: 1, result: { state, events: [say(11, "end")], earlier: earlier(11) } })
  await settled()
  const update = { sessionUpdate: "tool_call_update" as const, toolCallId: "long ago", status: "completed" as const }
  socket!.say({ event: "log", sessionId: "s", entries: [{ seq: 12, at: 12, type: "update", update }] })
  await drawn()
  expect(socket!.sent.slice(1)).toMatchObject([{ method: "session/open", params: { after: 0 } }])
})

test("but only once for what is nowhere in the log, such as the call of a skill that runs by itself", async () => {
  const { store, sockets } = setup()
  store.subscribeSession("s", () => {})
  const [socket] = sockets
  socket!.hello()
  socket!.say({ id: 1, result: { state, events: [say(11, "end")], earlier: earlier(11) } })
  await settled()
  const step = (seq: number, toolUse = "forked"): SessionEvent => ({
    seq,
    at: seq,
    type: "update",
    update: {
      sessionUpdate: "tool_call",
      toolCallId: `${seq}`,
      title: "ls",
      _meta: { claudeCode: { parentToolUseId: toolUse } },
    },
  })
  socket!.say({ event: "log", sessionId: "s", entries: [step(12)] })
  await drawn()
  socket!.say({ id: 2, result: { state, events: [say(11, "end"), step(12)], earlier: earlier(11) } })
  await settled()
  socket!.say({ event: "log", sessionId: "s", entries: [step(13), step(14)] })
  await drawn()
  expect(seqsOf(store)).toEqual([11, 12, 13, 14])
  expect(socket!.sent).toHaveLength(2)
  socket!.say({ event: "log", sessionId: "s", entries: [step(15, "long ago")] })
  await drawn()
  expect(socket!.sent).toHaveLength(3)
})

/** A browser that kept the session when it was last read. */
function kept() {
  const all = new Map<string, KeptTalk>()
  const talks: KeptTalks = {
    of: async (id) => all.get(id),
    keep: async (id, talk) => void all.set(id, talk),
    only: async (ids) => {
      for (const id of all.keys()) if (!ids.includes(id)) all.delete(id)
    },
  }
  return { all, talks }
}

test("a page that is loaded again asks only for what is new in a session", async () => {
  const { all, talks } = kept()
  const before = setup(talks)
  before.store.subscribe(() => {})
  before.sockets[0]!.hello()
  const stop = before.store.subscribeSession("s", () => {})
  await settled()
  before.sockets[0]!.say({ id: 1, result: { state, events: [say(1, "a")] } })
  await settled()
  stop()
  expect(all.size).toBe(1)

  const { store, sockets } = setup(talks)
  store.subscribe(() => {})
  sockets[0]!.hello()
  store.subscribeSession("s", () => {})
  await settled()
  // Not shown yet: more may have been said, and it would jump.
  expect(store.session("s").readable).toBe(false)
  expect(sockets[0]!.sent).toMatchObject([{ method: "session/open", params: { after: 1 } }])
  sockets[0]!.say({ id: 1, result: { state, events: [say(2, "b")] } })
  await settled()
  expect(textOf(store)).toEqual(["ab"])
  // It goes with the session.
  sockets[0]!.say({ event: "session_removed", sessionId: "s" })
  await settled()
  expect(all.size).toBe(0)
})

test("of a session that was read further up its end is kept", async () => {
  const { all, talks } = kept()
  const { store, sockets } = setup(talks)
  store.subscribe(() => {})
  const [socket] = sockets
  socket!.hello()
  const stop = store.subscribeSession("s", () => {})
  await settled()
  socket!.say({ id: 1, result: { state, events: [say(901, "end")], earlier: earlier(901) } })
  await settled()
  void store.readEarlier("s")
  socket!.say({ id: 2, result: { events: texts(1, 900) } })
  await settled()
  expect(store.session("s").timeline.items).toHaveLength(901)
  stop()
  expect([...all.values()]).toMatchObject([{ timeline: { earlier: { seq: 901 }, items: [{ seq: 901 }] } }])
})

test("a session is kept from further up when something there has changed since", async () => {
  const { all, talks } = kept()
  const { store, sockets } = setup(talks)
  store.subscribe(() => {})
  const [socket] = sockets
  socket!.hello()
  const stop = store.subscribeSession("s", () => {})
  await settled()
  socket!.say({ id: 1, result: { state, events: [say(901, "end")], earlier: earlier(901) } })
  await settled()
  void store.readEarlier("s")
  const takeover = { task: "Sign in", reason: "", until: "" }
  socket!.say({ id: 2, result: { events: [{ seq: 1, at: 1, type: "takeover", requestId: "t", takeover }] } })
  await settled()
  const answer = { kind: "handed_back" as const, done: true }
  socket!.say({
    event: "log",
    sessionId: "s",
    entries: [{ seq: 902, at: 902, type: "answer", requestId: "t", answer }],
  })
  await drawn()
  stop()
  expect([...all.values()]).toMatchObject([
    { timeline: { seq: 902, items: [{ seq: 1, answer: "done" }, { seq: 901 }] } },
  ])
  expect([...all.values()][0]!.timeline.earlier).toBeUndefined()
})

test("a session is opened for nobody, nor kept when it is gone", async () => {
  const { all, talks } = kept()
  const { store, sockets } = setup(talks)
  store.subscribe(() => {})
  const [socket] = sockets
  socket!.hello()
  // Left before the browser has said what it has.
  store.subscribeSession("s", () => {})()
  await settled()
  expect(socket!.sent.map(({ method }) => method)).toEqual(["session/leave"])
  const stop = store.subscribeSession("s", () => {})
  await settled()
  socket!.say({ id: socket!.sent.at(-1)!.id, result: { state, events: [say(1, "a")] } })
  await settled()
  // It was removed while there was no connection, so nothing says so but the list.
  socket!.hello(undefined, [])
  stop()
  await settled()
  expect(all.size).toBe(0)
})

test("a browser that never says what it kept holds nothing up for long", async () => {
  jest.useFakeTimers()
  try {
    const { store, sockets } = setup({ ...kept().talks, of: () => new Promise(() => {}) })
    store.subscribe(() => {})
    sockets[0]!.hello()
    store.subscribeSession("s", () => {})
    for (let i = 0; i < 6; i++) {
      expect(sockets[0]!.sent).toEqual([])
      jest.advanceTimersByTime(50)
      await settled()
    }
    expect(sockets[0]!.sent).toMatchObject([{ method: "session/open", params: { after: 0 } }])
  } finally {
    jest.useRealTimers()
  }
})

test("what this browser kept of a session is there while its computer is not", async () => {
  const { talks } = kept()
  await talks.keep("s", {
    timeline: { seq: 1, running: false, items: [{ kind: "text", id: "1", seq: 1, messageId: null, text: "a" }] },
    state,
  })
  const { store, sockets } = setup(talks)
  let times = 0
  store.subscribeSession("s", () => times++)
  sockets[0]!.onclose?.({ code: 1006 })
  await settled()
  // What is in it is known, but not how it is now.
  expect(store.session("s")).toMatchObject({ readable: true, loaded: false })
  expect(textOf(store)).toEqual(["a"])
  expect(times).toBe(1)
})

test("the next session is one until its first prompt, and keeps what was set when the folder changes", async () => {
  const { store, sockets } = setup()
  store.subscribe(() => {})
  const [socket] = sockets
  socket!.hello()
  const asked = () => socket!.sent.map(({ method, params }) => [method, params])
  const made = store.draft("claude", undefined)
  void store.draft("claude", undefined)
  socket!.say({ id: 1, result: { ...session, id: "d1" } })
  expect(await made).toBe("d1")
  const set = store.configureDraft("claude", undefined, "model", "large")
  await drawn()
  socket!.say({ id: 2, result: null })
  await set
  void store.draft("claude", "/work")
  expect(asked()).toEqual([
    ["session/create", { agent: "claude", config: {} }],
    ["session/configure", { sessionId: "d1", configId: "model", value: "large" }],
    ["session/create", { agent: "claude", cwd: "/work", config: { model: "large" } }],
  ])
  const begun = store.begin("claude", "/work", [{ type: "text", text: "hi" }])
  socket!.say({ id: 3, result: { ...session, id: "d2" } })
  await drawn()
  socket!.say({ id: 4, result: null })
  await drawn()
  socket!.say({ id: 5, result: { state, events: [say(1, "a")] } })
  expect(await begun).toBe("d2")
  expect(store.session("d2").loaded).toBe(true)
  void store.draft("claude", "/work")
  expect(asked().at(-1)).toEqual(["session/create", { agent: "claude", cwd: "/work", config: {} }])
})

test("a tab shows at once where it was sent, and is back when the node says no", async () => {
  const { store, sockets } = setup()
  store.subscribe(() => {})
  const [socket] = sockets
  const web = (id: string): BenchTab => ({ id, kind: "web", url: "" })
  const { agent: _, ...terminal } = session
  const global: Session = { ...terminal, id: "g" }
  const bench = (...tabs: string[]) => ({ tabs: tabs.map(web), canReopen: false })
  socket!.hello(PROTOCOL_VERSION, [session], PROTOCOL_VERSION, { session: global, bench: bench("a", "b") })
  store.subscribeSession("s", () => {})
  const opened = { state: { ...state, bench: bench("c") }, events: [] }
  socket!.say({ id: socket!.sent.at(-1)!.id, result: opened } as never)
  await settled()
  const tabs = () =>
    [store.session("s").state.bench.tabs, store.view().global!.bench.tabs].map((all) => all.map(({ id }) => id))
  expect(store.has("g")).toBe(true)

  const sent = store.sendTab("g", "a", "s")
  expect(tabs()).toEqual([["c", "a"], ["b"]])
  const { id, method, params } = socket!.sent.at(-1)!
  expect([method, params]).toEqual(["bench/send", { sessionId: "g", tabId: "a", to: "s" }])
  socket!.say({ id, error: "This tab was closed" } as never)
  await expect(sent).rejects.toThrow("This tab was closed")
  expect(tabs()).toEqual([["c"], ["a", "b"]])

  // Each can have a Desktop, and there is one in each again.
  const desktop: BenchTab = { id: "desktop", kind: "desktop" }
  socket!.say({ event: "global", bench: { tabs: [web("a"), desktop], canReopen: false } })
  socket!.say({
    event: "state",
    sessionId: "s",
    state: { ...state, bench: { tabs: [desktop], canReopen: false } },
  } as never)
  const moved = store.sendTab("g", "desktop", "s")
  expect(tabs()).toEqual([["desktop"], ["a"]])
  socket!.say({ id: socket!.sent.at(-1)!.id, error: "This tab was closed" } as never)
  await expect(moved).rejects.toThrow("This tab was closed")
  expect(tabs()).toEqual([["desktop"], ["a", "desktop"]])

  socket!.say({ event: "global", bench: bench("b") })
  expect(tabs()).toEqual([["desktop"], ["b"]])
})

/** A terminal of that session on the page, which says when it ends. */
const terminalIn = (store: NodeStore, sessionId: string, tabId: string, end: () => void) => {
  const terminal = store.terminals.get(sessionId, tabId)
  terminal.screen = { show: () => {}, fit: () => {}, themeChanged: () => {}, end }
  return terminal
}
const shell = (id: string): BenchTab => ({ id, kind: "terminal", title: "zsh", ended: false })
const benchOf = (...tabs: BenchTab[]) => ({ tabs, canReopen: false })
const globalOf = (...tabs: BenchTab[]): GlobalTabs => ({ session: { ...session, id: "g" }, bench: benchOf(...tabs) })

test("with a new connection everything goes on in its order, a prompt that was lost at the end", async () => {
  jest.useFakeTimers()
  try {
    const did: string[] = []
    const { talks } = kept()
    const { store, sockets } = setup({ ...talks, only: async () => void did.push("kept talks") })
    store.subscribe(() => did.push(`list ${store.view().status}`))
    sockets[0]!.hello(undefined, undefined, undefined, globalOf(shell("t1"), shell("t2")))
    store.subscribeSession("s", () => {})
    await settled()
    sockets[0]!.say({ id: 1, result: { state, events: [say(1, "a")] } })
    await settled()
    terminalIn(store, "g", "t1", () => did.push("terminal ended"))
    const stays = terminalIn(store, "g", "t2", () => did.push("wrong terminal ended"))
    void stays.open({ cols: 80, rows: 24 })
    void store.prompt("s", [{ type: "text", text: "hi" }])
    sockets[0]!.onclose?.({ code: 1006 })
    await settled()
    jest.advanceTimersByTime(500)
    const [, back] = sockets
    back!.send = (text) => did.push(JSON.parse(text).method)
    did.length = 0
    back!.hello(undefined, undefined, undefined, globalOf(shell("t2")))
    await settled()
    expect(did).toEqual([
      "list online",
      "terminal ended",
      "session/open",
      "kept talks",
      "terminal/open",
      "session/prompt",
    ])
  } finally {
    jest.useRealTimers()
  }
})

test("a session that is removed while it is looked at ends what runs in its tabs, and nothing comes to it any more", async () => {
  const { store, sockets } = setup()
  const did: string[] = []
  store.subscribe(() => did.push(store.has("s") ? "listed" : "not listed"))
  const [socket] = sockets
  socket!.hello()
  store.subscribeSession("s", () => did.push("drawn"))
  const result = { state: { ...state, bench: benchOf(shell("t")) }, events: [say(1, "a")] }
  socket!.say({ id: 1, result })
  await settled()
  terminalIn(store, "s", "t", () => did.push(`ended while ${store.has("s") ? "listed" : "not listed"}`))
  did.length = 0
  socket!.say({ event: "session_removed", sessionId: "s" })
  // Its tabs are told of first, as long as it is known whose they are.
  expect(did).toEqual(["ended while listed", "not listed"])
  const gone = store.session("s")
  expect(gone).toMatchObject({ loaded: false, timeline: { items: [] } })
  socket!.say({ event: "log", sessionId: "s", entries: [say(2, "b")] })
  socket!.say({ event: "state", sessionId: "s", state })
  await drawn()
  expect(store.session("s")).toBe(gone)
  expect(did).toHaveLength(2)
})

test("with its computer what runs in the tabs of all its sessions ends, and in those of Global", async () => {
  const { store, sockets } = setup()
  store.subscribe(() => {})
  const [socket] = sockets
  socket!.hello(undefined, undefined, undefined, globalOf(shell("t1")))
  // Also of one that nobody looks at any more.
  store.subscribeSession("s", () => {})()
  const ended: string[] = []
  terminalIn(store, "g", "t1", () => ended.push("Global"))
  terminalIn(store, "s", "t2", () => ended.push("session"))
  socket!.close = () => ended.push("connection")
  store.end()
  expect(ended).toEqual(["connection", "session", "Global"])
  expect(store.view().reach).toBe("off")
})

test("a page that may be closed has the sessions kept that somebody looks at, and no others", async () => {
  const { all, talks } = kept()
  const { store, sockets } = setup(talks)
  store.subscribe(() => {})
  const [socket] = sockets
  socket!.hello(undefined, [session, { ...session, id: "left" }])
  const stops = new Map<string, () => void>()
  for (const id of ["left", "s"]) {
    stops.set(
      id,
      store.subscribeSession(id, () => {}),
    )
    await settled()
    socket!.say({ id: socket!.sent.at(-1)!.id, result: { state, events: [say(1, "a")] } })
    await settled()
  }
  stops.get("left")!()
  // It was kept when it was left.
  expect([...all.keys()]).toEqual(["left"])
  all.clear()
  store.keep()
  expect([...all.keys()]).toEqual(["s"])
})

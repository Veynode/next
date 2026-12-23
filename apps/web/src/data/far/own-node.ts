import {
  type Method,
  type NodeMessage,
  OLDEST_PROTOCOL,
  type Params,
  PROTOCOL_VERSION,
  type Results,
  type TerminalConfig,
} from "@veynode/protocol"

import type { PageSocket } from "../link"
import { account } from "./account"
import { call } from "./call"
import { kept } from "./kept"

const done = async (what: Promise<void>) => {
  await what
  return null
}

/** What a page asks of its own node and not of a chat's. */
const answers: { [M in Method]?: (params: Params<M>) => Promise<Results[M]> } = {
  "account/read": () => account.read(),
  "account/code": (params) => done(account.sendCode(params)),
  "account/sign_in": (params) => done(account.signIn(params)),
  "account/sign_out": () => done(account.signOut()),
  "account/remove_device": (params) => done(account.removeDevice(params)),
  "account/delete": (params) => done(account.delete(params)),
  "computer/remove": async ({ id }) => {
    // One that is off goes on knowing this browser, until somebody removes it there.
    call(id, { ready: (connection) => connection.forget(), closed: () => {} })
    kept.forget(id)
    return null
  },
  "config/set": async ({ terminal }) => {
    if (terminal) kept.setTerminal(terminal as Partial<TerminalConfig>)
    return null
  },
}

/** Whether each is there, only the call to it can tell. */
const computers = () => kept.now().computers.map((one) => ({ ...one, online: true }))

/**
 * Plays the node of a page that comes from none. It has no agents and no chats, but knows the account and the computers
 * that let this browser in.
 */
export function playOwn(socket: PageSocket): void {
  const say = (message: NodeMessage) => socket.hear(JSON.stringify(message))
  const answer = async ({ id, method, params }: { id: number; method: Method; params: never }) => {
    try {
      const does = answers[method] as ((params: never) => Promise<Results[Method]>) | undefined
      if (!does) throw new Error("Only a computer can do this")
      say({ id, result: await does(params) })
    } catch (error) {
      say({ id, error: error instanceof Error ? error.message : String(error) })
    }
  }
  socket.send = (data) => void answer(JSON.parse(String(data)))
  void kept.load().then(() => {
    if (socket.isClosed) return
    let last = kept.now()
    socket.close = kept.subscribe(() => {
      const before = last
      last = kept.now()
      if (last.computers !== before.computers) say({ event: "computers", computers: computers() })
      if (last.config !== before.config) say({ event: "config", config: last.config })
    })
    say({
      event: "hello",
      protocol: PROTOCOL_VERSION,
      oldest: OLDEST_PROTOCOL,
      agents: [],
      sessions: [],
      folderIcons: {},
      servers: [],
      ownApps: { git: false },
      config: last.config,
      computerUse: null,
      name: "This browser",
      hasDesktop: false,
      computers: computers(),
    })
  })
}

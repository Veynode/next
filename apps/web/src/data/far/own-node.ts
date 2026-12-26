import {
  type Computer,
  type Config,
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
import { kept } from "./kept"

const done = async (what: Promise<void>) => {
  await what
  return null
}

/** What a page asks of its own node and not of a chat's. */
const answers: { [M in Method]?: (params: Params<M>) => Promise<Results[M]> } = {
  "account/read": () => account.read({ toShow: true }),
  "account/sign_up": (params) => account.signUp(params),
  "account/sign_in": (params) => account.signIn(params),
  "account/verified": () => account.verified(),
  "account/recover": (params) => account.recover(params),
  "account/start_over": () => account.startOver(),
  "account/forgot": (params) => done(account.forgot(params)),
  "account/login_code": () => account.loginCode(),
  "account/controlled_code": () => account.controlledCode(),
  "account/show_scan": () => account.showScan(),
  "account/scanned": (params) => account.scanned(params),
  "account/let_in": (params) => done(account.letIn(params)),
  "account/change_password": (params) => done(account.changePassword(params)),
  "account/recovery_code": (params) => account.recoveryCode(params),
  "account/remove_device": (params) => done(account.removeDevice(params)),
  "account/remove_passkey": (params) => done(account.removePasskey(params)),
  "account/sign_out": () => done(account.signOut()),
  "account/delete": (params) => account.delete(params),
  "config/set": async ({ terminal }) => {
    if (terminal) kept.setTerminal(terminal as Partial<TerminalConfig>)
    return null
  },
}

/** No Git runs here, whatever is the usual setting. */
const ofBrowser = (config: Config): Config => ({ ...config, git: false })

/** Those of the account. Whether each is there, only the call to it can tell. */
const computers = async (): Promise<Computer[]> =>
  (await account.devices())
    .filter(({ kind }) => kind === "computer")
    .map(({ id, name, controlled }) => ({ id, name, online: true, ...(controlled && { controlled }) }))

const isSame = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other)

/** So long after it was heard last which devices there are, somebody who comes back to the page is told anew. */
const OLD_MS = 60_000

/** Plays the node of a page that comes from none. It has no agents and no chats, but knows the account. */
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
  /** Says that this browser is there, as the relay wants to hear once a day, and hears which computers there are now. */
  const look = () => {
    if (document.visibilityState !== "visible" || Date.now() - lookedAt < OLD_MS) return
    lookedAt = Date.now()
    // Without the gateway it stays as it is.
    account.read().catch(() => {})
  }
  let lookedAt = 0

  const play = async () => {
    await kept.load()
    let last: ReturnType<typeof kept.now>
    let said: Computer[]
    do {
      last = kept.now()
      said = await computers()
    } while (kept.now() !== last)
    if (socket.isClosed) return
    const tell = (now: Computer[]) => {
      if (isSame(now, said)) return
      said = now
      say({ event: "computers", computers: now })
    }
    const tellComputers = async () => {
      const now = await computers()
      // Another change came meanwhile, and is told after this one.
      if (kept.now() === last) tell(now)
    }
    const leave = kept.subscribe(() => {
      const before = last
      last = kept.now()
      // Somebody else signed in over the one before. The page lets go of all that is theirs when there is no computer.
      if (last.signedIn?.account !== before.signedIn?.account) tell([])
      if (last.signedIn !== before.signedIn) void tellComputers()
      if (!isSame(last.config, before.config)) say({ event: "config", config: ofBrowser(last.config) })
    })
    addEventListener("visibilitychange", look)
    socket.close = () => {
      leave()
      removeEventListener("visibilitychange", look)
    }
    say({
      event: "hello",
      protocol: PROTOCOL_VERSION,
      oldest: OLDEST_PROTOCOL,
      agents: [],
      removedAgents: [],
      sessions: [],
      folderIcons: {},
      servers: [],
      config: ofBrowser(last.config),
      computerUse: null,
      hasScreen: false,
      name: "This browser",
      hasDesktop: false,
      scheduled: [],
      computers: said,
    })
    look()
  }
  socket.send = (data) => void answer(JSON.parse(String(data)))
  void play()
}

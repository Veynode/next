import {
  type Agent,
  type Computer,
  type ComputerUse,
  type Config,
  defaultConfig,
  type DesktopSystem,
  type FolderIcons,
  type GlobalTabs,
  type McpServerInfo,
  type Running,
  type ScheduledTask,
  type Session,
  type SignInPage,
  type Update,
  type WebEngines,
} from "@veynode/protocol"

import type { LinkStatus, NodeEvent } from "./link"

/**
 * How far a connection is that went. `lapse`: a moment ago, and most are back before anybody has to hear of it.
 * `reconnecting`: it takes longer. `away`: so long that it may not come back by itself soon. `off`: its computer is known
 * not to be there. `there`: none went, also while the first one is still made.
 */
export type Reach = "there" | "lapse" | "reconnecting" | "away" | "off"

/** What the node says of itself, for the lists. */
export type NodeView = {
  status: LinkStatus
  reach: Reach
  /** The version it speaks. 0 until it said so. */
  protocol: number
  /** It was there, and its last hello was in a version that this page speaks with. It stays so while it is away. */
  understood: boolean
  agents: Agent[]
  /** Those whose chats are still there. */
  removedAgents: Agent[]
  /** By agent: the page on which the person signs in to it, while they do. */
  signInPages: Record<string, SignInPage>
  /** The newest first, without `sides`. */
  sessions: Session[]
  /** Those that are in no list: the side chats, and the runs of scheduled tasks. */
  sides: Session[]
  folderIcons: FolderIcons
  servers: McpServerInfo[]
  config: Config
  /** The session whose agent uses that computer's apps now. */
  computerUse: ComputerUse | null
  /** What the system of its computer calls it. Empty until it said so. For a person it is the name of its `Place`. */
  name: string
  /** Undefined until it said so, and from one before 0.2.0-beta.22. */
  system: DesktopSystem | undefined
  /** Undefined until it said so. */
  hasDesktop: boolean | undefined
  /** Not where the system has nothing for it, nor where Veynode is too old to have the setting. */
  canPreventSleep: boolean
  /** The others of the person's account, told only to its own pages. */
  computers: Computer[]
  /** The id that those know it by. */
  here: string | undefined
  /** What can show web pages there. Undefined until it said so. */
  webEngines: WebEngines | undefined
  /** Its version, and a newer one. Undefined: it cannot update itself, as in development and before 0.2.0-beta.12. */
  update: Update | undefined
  /** What agents do there at set times. Undefined until it said so. */
  scheduled: ScheduledTask[] | undefined
  /** Undefined until it said so. */
  global: GlobalTabs | undefined
  /** What runs beside its chats, some of which may be gone or have nothing any more: see shell/running.ts. Undefined until it said so, and from one before 79. */
  running: Running[] | undefined
}

export const nothingYet: NodeView = {
  status: "connecting",
  reach: "there",
  protocol: 0,
  understood: false,
  agents: [],
  removedAgents: [],
  signInPages: {},
  sessions: [],
  sides: [],
  folderIcons: {},
  servers: [],
  config: defaultConfig,
  computerUse: null,
  name: "",
  system: undefined,
  hasDesktop: undefined,
  canPreventSleep: false,
  computers: [],
  here: undefined,
  webEngines: undefined,
  update: undefined,
  scheduled: undefined,
  global: undefined,
  running: undefined,
}
/** What a browser keeps of its own may be from an older version, without every setting. Then the usual one holds. */
const wholeConfig = (config: Config): Config => ({
  ...defaultConfig,
  ...config,
  web: { ...defaultConfig.web, ...config.web },
})

const isListed = ({ parentSessionId, run }: Session) => parentSessionId === undefined && !run
const inLists = (all: Session[]) => ({
  sessions: all.filter(isListed).toSorted((a, b) => b.createdAt - a.createdAt),
  sides: all.filter((session) => !isListed(session)),
})

/** What an event of a node that this page understands changes in its view. Undefined: nothing. */
export function told(known: NodeView, event: NodeEvent): Partial<NodeView> | undefined {
  switch (event.event) {
    case "hello":
      return {
        status: "online",
        reach: "there",
        protocol: event.protocol,
        understood: true,
        agents: event.agents,
        removedAgents: event.removedAgents,
        ...inLists(event.sessions),
        folderIcons: event.folderIcons,
        servers: event.servers,
        config: wholeConfig(event.config),
        computerUse: event.computerUse,
        name: event.name,
        system: event.system,
        hasDesktop: event.hasDesktop,
        canPreventSleep: event.canPreventSleep ?? false,
        computers: event.computers,
        here: event.here,
        webEngines: event.webEngines,
        update: event.update,
        scheduled: event.scheduled,
        global: event.global,
        running: event.running,
      }
    case "session": {
      const { session } = event
      const { sessions, sides } = known
      return inLists([session, ...[...sessions, ...sides].filter(({ id }) => id !== session.id)])
    }
    case "session_removed":
      return inLists([...known.sessions, ...known.sides].filter(({ id }) => id !== event.sessionId))
    case "running": {
      const { running } = event
      return { running: [...(known.running ?? []).filter((one) => one.sessionId !== running.sessionId), running] }
    }
    case "agents":
      return { agents: event.agents, removedAgents: event.removedAgents }
    case "agent_sign_in":
      return { signInPages: { ...known.signInPages, [event.agent]: event } }
    case "servers":
      return { servers: event.servers }
    case "global":
      return known.global && { global: { ...known.global, bench: event.bench } }
    case "web_engines":
      return { webEngines: event.webEngines }
    case "update":
      return { update: event.update }
    case "scheduled":
      return { scheduled: event.scheduled }
    case "config":
      return { config: wholeConfig(event.config) }
    case "computers":
      return { computers: event.computers, here: event.here }
    case "computer_use":
      return { computerUse: event.using }
    case "folder_icons":
      return { folderIcons: event.folderIcons }
    default:
      return undefined
  }
}

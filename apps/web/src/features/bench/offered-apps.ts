import {
  isOpenToAgents,
  type McpServerInfo,
  MOST_APP_FILE,
  opensFile,
  SERVERS_ELSEWHERE_SINCE,
} from "@veynode/protocol"

import { isPlaceHeld, type Place } from "../../data/nodes"

/**
 * An App of a server the person added. The server chose its title, so the page also says whose it is. `of`: the other
 * computer it is on.
 */
export type AppOffer = { kind: "entry"; server: string; of?: string | undefined; tool: string; title: string }

/** Of one that is off, or waits for a sign-in, nothing can be opened. */
const canOpen = ({ status, switchedOff }: McpServerInfo): boolean => !switchedOff && status !== "sign_in"

/**
 * The Apps that can be opened without an agent's call, by what their servers say of them. The others are opened from
 * their place in the conversation. `alone`: only those that are of use without a chat, too.
 */
export const offeredApps = (servers: McpServerInfo[], alone = false): AppOffer[] =>
  servers
    .filter(canOpen)
    .flatMap(({ name, entries = [] }) =>
      entries
        .filter((entry) => !alone || entry.alone)
        .map(({ tool, title }) => ({ kind: "entry" as const, server: name, tool, title })),
    )

/** The Apps that open this file. One that is known to open it in two ways is there once. */
export const appsForFile = (servers: McpServerInfo[], path: string, bytes: number): AppOffer[] =>
  bytes > MOST_APP_FILE
    ? []
    : servers.filter(canOpen).flatMap(({ name, opens = [] }) => {
        const fit = opens.filter((one) => opensFile(one, path))
        return fit
          .filter(({ tool }, at) => fit.findIndex((one) => one.tool === tool) === at)
          .map(({ tool, title }) => ({ kind: "entry" as const, server: name, tool, title }))
      })

/** The other computers from which a chat on this one can have something beside it. */
export const placesBeside = (place: Place, places: Place[]): Place[] =>
  // An older one would leave the blank tab where it is, and take a server of its own for another's.
  place.view.protocol < SERVERS_ELSEWHERE_SINCE ? [] : places.filter((one) => one !== place && isPlaceHeld(one))

/** The Apps of another computer for a chat on this one, whose node asks it for them. */
export function appsFrom({ device, view }: Place, { isControlled }: Place): AppOffer[] {
  if (device === undefined || isControlled || view.protocol < SERVERS_ELSEWHERE_SINCE) return []
  return offeredApps(view.servers).map((app) => ({ ...app, of: device }))
}

/** The MCP servers of another computer that the agent of a chat on this one can use. */
export const lentServers = ({ view }: Place, place: Place): McpServerInfo[] =>
  place.isControlled || [view, place.view].some(({ protocol }) => protocol < SERVERS_ELSEWHERE_SINCE)
    ? []
    : view.servers.filter(isOpenToAgents)

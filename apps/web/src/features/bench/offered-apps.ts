import { type McpServerInfo, MOST_APP_FILE, opensFile } from "@veynode/protocol"

/** An App of a server the person added. The server chose its title, so the page also says whose it is. */
export type AppOffer = { kind: "entry"; server: string; tool: string; title: string }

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

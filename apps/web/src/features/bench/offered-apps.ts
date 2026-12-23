import type { McpServerInfo } from "@veynode/protocol"

/** An App of a server the person added. The server chose its title, so the page also says whose it is. */
export type AppOffer = { kind: "entry"; server: string; tool: string; title: string }

/**
 * The Apps that can be opened without an agent's call, by what their servers say of them. The others are opened from
 * their place in the conversation. `alone`: only those that are of use without a chat, too.
 */
export const offeredApps = (servers: McpServerInfo[], alone = false): AppOffer[] =>
  servers.flatMap(({ name, status, switchedOff, entries = [] }) =>
    switchedOff || status === "sign_in"
      ? []
      : entries
          .filter((entry) => !alone || entry.alone)
          .map(({ tool, title }) => ({ kind: "entry" as const, server: name, tool, title })),
  )

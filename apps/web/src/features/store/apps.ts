import type { McpServerInfo, Params, StoreApp } from "@veynode/protocol"
import { hasWords } from "@veynode/ui"

import type { Place } from "../../data/nodes"

/** The node lets no argument through that would have to be quoted here. */
export const configOf = (app: StoreApp): Params<"server/add">["config"] =>
  app.npm === undefined
    ? { url: app.url, headers: {} }
    : { command: ["npx", "-y", `${app.npm}@latest`, ...app.args].join(" "), env: {} }

/** Its server on a computer, whoever added it and under whatever name. */
export const serverOf = (app: StoreApp, place: Place): McpServerInfo | undefined =>
  place.view.servers.find(({ target }) =>
    app.npm === undefined
      ? target.replace(/\/$/, "") === app.url.replace(/\/$/, "")
      : target.split(/\s+/).some((word) => word.replace(/(?<=.)@[^/@]*$/, "") === app.npm),
  )

export const wantsSignIn = ({ status, switchedOff }: McpServerInfo): boolean => status === "sign_in" && !switchedOff

/** How that is, in a word or two. */
export function stateOf({ status, switchedOff }: McpServerInfo) {
  if (switchedOff) return "Switched off"
  if (status === "sign_in") return "Not signed in"
  if (status === "failed") return "Not working"
  // The first time it may have to be downloaded.
  return status === "connecting" ? "Starting" : "Installed"
}

/** Those with all the words the person looks for. */
export const foundApps = (apps: StoreApp[], find: string): StoreApp[] =>
  apps.filter(({ name, by, what }) => hasWords(`${name} ${by} ${what}`, find))

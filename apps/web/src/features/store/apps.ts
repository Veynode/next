import type { McpServerInfo, Params, StoreApp } from "@veynode/protocol"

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

/** Those with all the words the person looks for. */
export function foundApps(apps: StoreApp[], find: string): StoreApp[] {
  const words = find.toLowerCase().split(/\s+/)
  return apps.filter(({ name, by, what }) => {
    const text = `${name} ${by} ${what}`.toLowerCase()
    return words.every((word) => text.includes(word))
  })
}

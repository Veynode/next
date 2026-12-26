import type { Method, Params } from "@veynode/protocol"

import type { NodeView } from "./node-view"

/** What the person has changed, shown from the press on. A node tells what is new before it answers. */
type Early = { [M in Method]?: (view: NodeView, params: Params<M>) => NodeView }

const early: Early = {
  "config/set": (view, { terminal, web, icon, name, ...others }) => {
    const { config } = view
    return {
      ...view,
      config: {
        ...config,
        ...others,
        terminal: { ...config.terminal, ...terminal },
        web: { ...config.web, ...web },
        // Null: the usual one again.
        icon: icon === undefined ? config.icon : (icon ?? undefined),
        name: name === undefined ? config.name : (name ?? undefined),
      } as NodeView["config"],
    }
  },
  "session/pin": (view, { sessionId, pinned }) => ({
    ...view,
    sessions: view.sessions.map((session) =>
      session.id === sessionId
        ? { ...session, pinnedAt: pinned ? (session.pinnedAt ?? Date.now()) : undefined }
        : session,
    ),
  }),
  "server/switch": (view, { name, on }) => ({
    ...view,
    servers: view.servers.map((server) => (server.name === name ? { ...server, switchedOff: !on } : server)),
  }),
  "server/share": (view, { name, on }) => ({
    ...view,
    servers: view.servers.map((server) => (server.name === name ? { ...server, shared: on } : server)),
  }),
}

/** What a request changes in the view until it is answered. Undefined: nothing that is known before. */
export function earlyOf<M extends Method>(method: M, params: Params<M>): ((view: NodeView) => NodeView) | undefined {
  const change = early[method] as ((view: NodeView, params: Params<M>) => NodeView) | undefined
  return change && ((view) => change(view, params))
}

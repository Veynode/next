import { WEB, type WindowBridge } from "@veynode/protocol"

import type { WebStore } from "../../../data/web"

/** A page, wherever it runs, in the Chrome DevTools Protocol. */
export type Wire = {
  send: <T = object>(method: string, params?: object) => Promise<T>
  close: () => void
}
type Heard = {
  event: (method: string, params: object) => void
  /** See `WEB`: not of a page in this window, which is seen as it is. */
  picture: (kind: number, bytes: Uint8Array) => void
  closed: (taken: boolean, why?: string) => void
  gone: () => void
  moved: (sessionId: string) => void
}
/** The rest is that of `web/open`. */
export type Opened = { wire: Wire; engine: string; popups?: boolean; isYours?: boolean }

type Said = { id?: number; result?: never; error?: { message: string }; method: string; params: object }
const decoder = new TextDecoder()
const read = (payload: Uint8Array) => JSON.parse(decoder.decode(payload)) as Said

/** To the page that the node of a session's computer has for a tab. */
export async function openThere(web: WebStore, sessionId: string, tabId: string, on: Heard): Promise<Opened> {
  const waiting = new Map<number, { resolve: (result: never) => void; reject: (error: Error) => void }>()
  let last = 0
  const stop = (why: string) => {
    for (const { reject } of waiting.values()) reject(new Error(why))
    waiting.clear()
  }
  const channel = web.open(sessionId, tabId, undefined, {
    hear: (kind, payload) => {
      if (kind !== WEB.text) return on.picture(kind, payload)
      const said = read(payload)
      if (said.id === undefined) return on.event(said.method, said.params)
      const one = waiting.get(said.id)
      waiting.delete(said.id)
      if (said.error) one?.reject(new Error(said.error.message))
      else one?.resolve(said.result!)
    },
    closed: (taken, why) => {
      stop("The page is not shown here any more")
      on.closed(taken, why)
    },
    gone: () => {
      stop("The tab is closed")
      on.gone()
    },
    moved: on.moved,
  })
  const wire: Wire = {
    send: (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++last
        waiting.set(id, { resolve, reject })
        channel.send(JSON.stringify({ id, method, params }))
      }),
    close: () => {
      channel.close()
      stop("The page is not shown here any more")
    },
  }
  try {
    return { wire, ...(await channel.opened) }
  } catch (error) {
    channel.close()
    throw error
  }
}

/** To a page that this window has in a webview, by the id of that. The node hears which one it is, and tells of an agent. */
export async function openHere(
  bridge: WindowBridge,
  page: number,
  web: WebStore,
  sessionId: string,
  tabId: string,
  on: Heard,
): Promise<Opened> {
  const { opened, close } = web.open(sessionId, tabId, page, {
    ...on,
    hear: (kind, payload) => {
      if (kind !== WEB.text) return
      const { method, params } = read(payload)
      on.event(method, params)
    },
  })
  const forget = bridge.listen((said) => {
    if ("page" in said && said.page === page) on.event(said.method, said.params)
  })
  const wire: Wire = {
    send: <T>(method: string, params = {}) => bridge.send(page, method, params) as Promise<T>,
    close: () => {
      forget()
      close()
    },
  }
  try {
    return { wire, ...(await opened) }
  } catch (error) {
    wire.close()
    throw error
  }
}

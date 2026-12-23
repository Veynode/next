import { afterAll, afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test"
import { MutationObserver, onlineManager, type QueryClient, QueryObserver } from "@tanstack/react-query"

import { node } from "./node"
import { createQueryClient, nodeMutation } from "./queries"

let status: "online" | "offline"
const listeners = new Set<() => void>()
let client: QueryClient
let told: string[]
const view = node.view()
spyOn(node, "view").mockImplementation(() => ({ ...view, status }))
spyOn(node, "subscribe").mockImplementation((listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
})
const request = spyOn(node, "request")

const become = (next: typeof status) => {
  status = next
  for (const listener of listeners) listener()
}
beforeEach(() => {
  status = "online"
  told = []
  request.mockReset()
  // There is no window here to come back to.
  globalThis.window ??= { addEventListener: () => {}, removeEventListener: () => {} } as never
  globalThis.location ??= { hostname: "localhost" } as never
  client = createQueryClient(({ message }) => void told.push(message))
  client.mount()
})
afterEach(() => {
  client.unmount()
  client.clear()
})

// Other files may run in this process.
afterAll(() => {
  mock.restore()
  onlineManager.setOnline(true)
})

/** Resolves with the first result that is so. */
const until = <R>(observer: { subscribe: (listener: (result: R) => void) => () => void }, is: (result: R) => boolean) =>
  new Promise<R>((resolve) => {
    const stop = observer.subscribe((result) => {
      if (!is(result)) return
      resolve(result)
      queueMicrotask(() => stop())
    })
  })

test("a query waits for the connection, and is asked again when it is back after a failure", async () => {
  become("offline")
  request.mockRejectedValueOnce(new Error("The connection was lost"))
  request.mockResolvedValue({ path: "/home", parent: null, folders: [] })
  const observer = new QueryObserver(client, { queryKey: ["home"], queryFn: () => node.request("folder/list", {}) })
  const failed = until(observer, (result) => result.isError)
  const stay = observer.subscribe(() => {})
  expect(observer.getCurrentResult().fetchStatus).toBe("paused")
  expect(request).not.toHaveBeenCalled()
  become("online")
  await failed
  const back = until(observer, (result) => result.isSuccess)
  become("offline")
  become("online")
  expect((await back).data?.path).toBe("/home")
  stay()
})

test("a mutation does not wait for the connection, and its failure is told", async () => {
  become("offline")
  expect(onlineManager.isOnline()).toBe(false)
  request.mockRejectedValue(new Error("Not connected"))
  const cancel = new MutationObserver(client, nodeMutation("session/cancel", node))
  await expect(cancel.mutate({ sessionId: "s" })).rejects.toThrow("Not connected")
  expect(told).toEqual(["Not connected"])
})

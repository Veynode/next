import { expect, spyOn, test } from "bun:test"
import { environmentManager, QueryClient, QueryObserver } from "@tanstack/react-query"
import type { PastSession } from "@veynode/protocol"

import { node, nodes } from "../../data/node"
import { historyQuery } from "./queries"

// Without a window it takes this for a server, where nothing is asked again.
environmentManager.setIsServer(() => false)

const chat = (id: string): PastSession => ({ id, title: id, cwd: "/work", updatedAt: 1 })

test("the history is asked on until the agent has told all of it", async () => {
  const request = spyOn(node, "request")
    .mockResolvedValueOnce({ sessions: [], more: false, reading: true })
    .mockResolvedValueOnce({ sessions: [chat("a")], more: false, reading: true })
    .mockResolvedValue({ sessions: [chat("a"), chat("b")], more: false, reading: false })
  const client = new QueryClient()
  const observer = new QueryObserver(client, historyQuery(nodes.of(""), "claude", "", 4))
  let stop = () => {}
  const all = await new Promise<PastSession[]>((resolve) => {
    stop = observer.subscribe(({ data }) => data?.reading === false && resolve(data.sessions))
  })
  stop()
  client.clear()
  expect(all).toHaveLength(2)
  expect(request).toHaveBeenCalledTimes(3)
})

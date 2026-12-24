import { QueryClient } from "@tanstack/react-query"
import type { Session } from "@veynode/protocol"
import { expect, test } from "bun:test"

import type { Place } from "../../data/nodes"
import { quotaQuery } from "./use-quota"

test("that an agent does not tell its quota is known also when it sleeps again", async () => {
  const answers = ["asleep", null, "asleep"]
  const place = { node: { request: async () => answers.shift() } } as unknown as Place
  const query = quotaQuery(place, { id: "s", agent: "opencode" } as Session, false)
  const queries = new QueryClient()
  const read = () => queries.fetchQuery({ ...query, staleTime: 0 })
  expect([await read(), await read(), await read()]).toEqual(["asleep", null, null])
})

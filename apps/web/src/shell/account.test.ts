import { afterEach, expect, spyOn, test } from "bun:test"
import { QueryClient } from "@tanstack/react-query"
import type { MyAccount } from "@veynode/protocol"
import { getDefaultStore } from "jotai"

import { node } from "../data/node"
import { accountQuery, newRecoveryCode, unsavedCode } from "./account"

const store = getDefaultStore()
const request = spyOn(node, "request")
afterEach(() => {
  store.set(newRecoveryCode, undefined)
  request.mockReset()
})
const read = async (email: string) => {
  request.mockResolvedValue({ email } as MyAccount)
  return await new QueryClient().fetchQuery(accountQuery)
}

test("a recovery code is unsaved until the person says that they have it", () => {
  store.set(newRecoveryCode, { code: "AAAA", email: "bob@example.com" })
  expect(store.get(unsavedCode)).toBe("bob@example.com")
  store.set(newRecoveryCode, undefined)
  expect(store.get(unsavedCode)).toBeUndefined()
})

test("it is asked about only in the account it is of", async () => {
  store.set(unsavedCode, "Bob@example.com")
  await read("bob@example.com")
  expect(store.get(unsavedCode)).toBe("Bob@example.com")
  await read("eve@example.com")
  expect(store.get(unsavedCode)).toBeUndefined()
})

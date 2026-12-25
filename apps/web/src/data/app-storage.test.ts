import { expect, test } from "bun:test"

import { AppStorage, appsGone } from "./app-storage"

test("what an App keeps is there the next time, and many changes are few writes", async () => {
  const there = new Map<string, unknown>([["pdf", { page: "3" }]])
  let writes = 0
  const box = {
    read: async (server: string) => there.get(server),
    write: async (server: string, items: Record<string, string>) => {
      writes++
      there.set(server, items)
    },
  }
  const storage = new AppStorage(box)
  // Nothing before it is known what there is: that would be lost.
  storage.change("pdf", "page", "9")
  await storage.open("pdf")
  expect(storage.of("pdf")).toEqual({ page: "3" })
  for (let page = 4; page <= 50; page++) storage.change("pdf", "page", String(page))
  storage.change("pdf", "zoom", "2")
  storage.change("pdf", "zoom", null)
  await new Promise((resolve) => setTimeout(resolve))
  expect(there.get("pdf")).toEqual({ page: "50" })
  expect(writes).toBe(2)

  const next = new AppStorage(box)
  await next.open("pdf")
  expect(next.of("pdf")).toEqual({ page: "50" })
  await next.open("map")
  expect(next.of("map")).toEqual({})
})

test("what is kept goes with the computer of the chat, and with that of the server", () => {
  const kept = [
    "main notes",
    "main mini:notes",
    "studio notes",
    "studio mini:notes",
    "studio laptop:notes",
    "mini notes",
  ]
  expect(appsGone(kept, "main", "laptop", ["studio"])).toEqual(["main mini:notes", "studio mini:notes", "mini notes"])
})

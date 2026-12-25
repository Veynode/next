import { expect, test } from "bun:test"

import type { Place } from "../../data/nodes"
import { waysOutOf } from "./links"

const place = (name: string, more: object = {}, view: object = {}) =>
  ({
    ...{ name, reach: "there", isHere: false },
    ...more,
    view: { status: "online", webEngines: [], global: { session: { id: `${name}-global` } }, ...view },
  }) as unknown as Place

test("an address on the computer of an App is opened there, and never on the one of the chat", () => {
  const mac = place("mac", { isHere: true })
  const url = "http://localhost:5173/"
  const there = { name: "mini", global: "mini-global" }
  expect(waysOutOf(url, mac, true, place("mini"))).toEqual({ inside: false, outside: false, there })
  expect(waysOutOf(url, place("mini"), true, mac)).toMatchObject({ inside: false, outside: true })
  const nowhere = waysOutOf(url, mac, true, place("mini", {}, { webEngines: undefined }))
  expect(nowhere).toMatchObject({ inside: false, outside: false, why: expect.stringContaining("mini") })
  expect(waysOutOf(url, mac, true, undefined)).toMatchObject({ inside: false, outside: false })
  // The rest is the same wherever it is opened.
  expect(waysOutOf("https://example.com/", mac, true, undefined)).toMatchObject({ outside: true })
  expect(waysOutOf(url, mac, false, undefined)).toMatchObject({ inside: true })
})

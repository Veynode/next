import type { WebDevice } from "@veynode/protocol"
import { afterAll, beforeAll, expect, test } from "bun:test"

import { Devices } from "./devices"

beforeAll(() => void Object.assign(navigator, { mediaDevices: {} }))
afterAll(() => void delete (navigator as { mediaDevices?: object }).mediaDevices)

/** The devices for a page whose documents are of these sites. Nobody watches it, so that none is opened. */
function open(session: string, sites: Record<number, string>) {
  const told: unknown[][] = []
  const answers: Record<string, (params: never) => unknown> = {
    "Runtime.evaluate": ({ contextId }: { contextId: number }) => ({ result: { value: sites[contextId] } }),
    "Runtime.callFunctionOn": ({ arguments: [, ...given] }: { arguments: { value: unknown }[] }) =>
      void told.push(given.map(({ value }) => value)),
  }
  const ask = async (method: string, params?: object) => answers[method]!(params as never) as never
  const devices = new Devices({ ask, scope: () => session, changed: () => {} })
  const wants = async (from: number, want: number, ...which: WebDevice[]) => {
    await devices.asked(from, JSON.stringify({ want, devices: which, camera: {} }))
    await settled()
  }
  return { devices, told, wants }
}
const settled = () => new Promise((done) => setImmediate(done))

test("a site that the person has allowed is not asked about again, until they take it back", async () => {
  const { devices, told, wants } = open("1", { 1: "https://a.test", 2: "https://b.test" })
  await wants(1, 1, "microphone")
  expect(devices.wants).toMatchObject({ site: "https://a.test", devices: ["microphone"] })
  devices.decide(true)
  await settled()
  await wants(1, 2, "microphone")
  expect(told).toEqual([
    ["answer", 1, true, true],
    ["answer", 2, true, true],
  ])
  // Another device, and another site in the same page.
  await wants(1, 3, "microphone", "camera")
  await wants(2, 1, "microphone")
  expect(devices.wants).toMatchObject({ devices: ["microphone", "camera"] })
  devices.decide(false)
  expect(devices.wants).toMatchObject({ site: "https://b.test" })
  devices.decide(undefined)
  await settled()
  expect(told.slice(2)).toEqual([
    ["answer", 3, false, true],
    ["answer", 1, false, false],
  ])
  devices.stop()
  expect(devices.used).toEqual([])
  await wants(1, 4, "microphone")
  expect(devices.wants).toMatchObject({ site: "https://a.test" })
})

test("a local address is another site in each session, and one that anybody on the way can change gets nothing", async () => {
  const first = open("1", { 1: "http://localhost:3000" })
  await first.wants(1, 1, "camera")
  first.devices.decide(true)
  await settled()
  const second = open("2", { 1: "http://localhost:3000", 2: "http://c.test", 3: "null" })
  await second.wants(1, 1, "camera")
  expect(second.devices.wants).toMatchObject({ site: "http://localhost:3000" })
  second.devices.decide(false)
  await settled()
  await second.wants(2, 1, "camera")
  await second.wants(3, 1, "camera")
  expect(second.devices.wants).toBeUndefined()
  expect(second.told.slice(1)).toEqual([
    ["answer", 1, false, true],
    ["answer", 1, false, true],
  ])
})

test("one that asks and is gone is not asked about any more, and has nothing any more", async () => {
  const { devices, wants } = open("1", { 1: "https://d.test", 2: "https://d.test" })
  await wants(1, 1, "camera")
  devices.decide(true)
  await settled()
  await wants(2, 1, "camera")
  await wants(2, 2, "microphone")
  expect(devices.used).toEqual(["camera"])
  devices.left(1)
  expect(devices.used).toEqual(["camera"])
  devices.left(2)
  expect(devices.used).toEqual([])
  expect(devices.wants).toBeUndefined()
})

import type { WebDevice } from "@veynode/protocol"
import { afterAll, beforeAll, expect, test } from "bun:test"

import { Devices } from "./devices"

beforeAll(() => void Object.assign(navigator, { mediaDevices: {} }))
afterAll(() => void delete (navigator as { mediaDevices?: object }).mediaDevices)

/** The devices for a page whose documents are of these sites. `opened`: those of this device that are on. */
function open(session: string, sites: Record<number, string>, isHere = false) {
  const told: unknown[][] = []
  const opened: WebDevice[] = []
  const missing = new Set<WebDevice>()
  const gate = { asked: Promise.resolve() }
  const opens = {
    askForBoth: () => gate.asked,
    open: async (device: WebDevice) => {
      await settled()
      if (missing.has(device)) throw new Error("There is none")
      opened.push(device)
      return () => void opened.splice(opened.indexOf(device), 1)
    },
    locate: async () => 2,
  }
  const answers: Record<string, (params: never) => unknown> = {
    "Runtime.evaluate": ({ contextId }: { contextId: number }) => ({ result: { value: sites[contextId] } }),
    "Runtime.callFunctionOn": ({ arguments: [, ...given] }: { arguments: { value: unknown }[] }) =>
      void told.push(given.map(({ value }) => value)),
  }
  const ask = async (method: string, params?: object) => answers[method]!(params as never) as never
  const page = { ask, isHere: () => isHere, scope: () => session, changed: () => {} }
  const devices = new Devices(page, opens)
  const says = async (from: number, said: object) => {
    await devices.asked(from, JSON.stringify(said))
    await settled()
  }
  const wants = (from: number, want: number, ...which: WebDevice[]) => says(from, { want, devices: which, camera: {} })
  const decide = async (isAllowed: boolean | undefined) => {
    devices.decide(devices.wants!, isAllowed)
    // What it waits for takes a few turns.
    for (let i = 0; i < 5; i++) await settled()
  }
  return { devices, told, opened, missing, gate, says, wants, decide }
}
const settled = () => new Promise((done) => setImmediate(done))

test("a site that the person has allowed is not asked about again, until they take it back", async () => {
  const { devices, told, wants, decide } = open("1", { 1: "https://a.test", 2: "https://b.test" })
  await wants(1, 1, "microphone")
  expect(devices.wants).toMatchObject({ site: "https://a.test", devices: ["microphone"] })
  await decide(true)
  await wants(1, 2, "microphone")
  expect(told).toEqual([
    ["answer", 1, true, ["microphone"]],
    ["answer", 2, true, ["microphone"]],
  ])
  // Another device, and another site in the same page.
  await wants(1, 3, "microphone", "camera")
  await wants(2, 1, "microphone")
  expect(devices.wants).toMatchObject({ devices: ["microphone", "camera"] })
  await decide(false)
  expect(devices.wants).toMatchObject({ site: "https://b.test" })
  await decide(undefined)
  // It is still heard: what it may not is only the camera.
  expect(told.slice(2)).toEqual([
    ["answer", 3, false, ["camera"]],
    ["answer", 1, false, []],
  ])
  devices.stop()
  expect(devices.used).toEqual([])
  await wants(1, 4, "microphone")
  expect(devices.wants).toMatchObject({ site: "https://a.test" })
})

test("where the person is follows the same yes and no, and is told of for as long as a site follows it", async () => {
  const { devices, told, says, decide } = open("1", { 1: "https://map.test" })
  const asks = (where: number, follows: boolean) => says(1, { where, follows, options: {} })
  await asks(1, false)
  expect(devices.wants).toMatchObject({ site: "https://map.test", devices: ["location"] })
  await decide(true)
  expect(devices.used).toEqual([])
  await asks(2, true)
  expect(devices.used).toEqual(["location"])
  devices.stop()
  expect(devices.used).toEqual([])
  await asks(3, false)
  await decide(false)
  expect(told).toEqual([
    ["place", 1, 2, true],
    ["place", 2, 2, true],
    ["end", "location", true],
    ["place", 3, 1, true],
  ])
})

test("an answer is for the question that was read, and for the same one that was asked again meanwhile", async () => {
  const { devices, told, wants, decide } = open("1", { 1: "https://twice.test" })
  await wants(1, 1, "microphone")
  await wants(1, 2, "microphone")
  await wants(1, 3, "camera")
  const read = devices.wants!
  await decide(true)
  expect(told).toEqual([
    ["answer", 1, true, ["microphone"]],
    ["answer", 2, true, ["microphone"]],
  ])
  // The second press of two.
  devices.decide(read, true)
  expect(devices.wants).toMatchObject({ devices: ["camera"] })
})

test("a local address is another site in each session, and one that anybody on the way can change gets nothing", async () => {
  const first = open("1", { 1: "http://localhost:3000" })
  await first.wants(1, 1, "camera")
  await first.decide(true)
  const second = open("2", { 1: "http://localhost:3000", 2: "http://c.test", 3: "null" })
  await second.wants(1, 1, "camera")
  expect(second.devices.wants).toMatchObject({ site: "http://localhost:3000" })
  await second.decide(false)
  await second.wants(2, 1, "camera")
  await second.wants(3, 1, "camera")
  expect(second.devices.wants).toBeUndefined()
  expect(second.told.slice(1)).toEqual([
    ["answer", 1, false, ["camera"]],
    ["answer", 1, false, ["camera"]],
  ])
})

test("one that asks and is gone is not asked about any more, and has nothing any more", async () => {
  const { devices, wants, decide } = open("1", { 1: "https://d.test", 2: "https://d.test" })
  await wants(1, 1, "camera")
  await decide(true)
  await wants(2, 1, "camera")
  await wants(2, 2, "microphone")
  expect(devices.used).toEqual(["camera"])
  devices.left(1)
  expect(devices.used).toEqual(["camera"])
  devices.left(2)
  expect(devices.used).toEqual([])
  expect(devices.wants).toBeUndefined()
})

test("a page watched from elsewhere has nothing by saying so, and one in the window only until it says otherwise", async () => {
  const afar = open("1", { 1: "https://e.test" })
  await afar.says(1, { has: "camera" })
  expect(afar.devices.used).toEqual([])
  const here = open("1", { 1: "https://e.test" }, true)
  // As one does that only wants to be allowed: both in the same turn.
  await Promise.all([here.says(1, { has: "microphone" }), here.says(1, { over: "microphone" })])
  expect(here.devices.used).toEqual([])
  await here.says(1, { has: "microphone" })
  expect(here.devices.used).toEqual(["microphone"])
})

test("what is still being opened as the page goes is not for the next one", async () => {
  const { devices, told, opened, gate, wants, decide } = open("1", { 1: "https://f.test" })
  const asked = Promise.withResolvers<void>()
  gate.asked = asked.promise
  devices.watch(true)
  await wants(1, 1, "microphone", "camera")
  await decide(true)
  devices.leftAll()
  asked.resolve()
  for (let i = 0; i < 5; i++) await settled()
  expect([told, opened, devices.used]).toEqual([[], [], []])
})

test("a camera that fails takes nothing from a page that hears the person already", async () => {
  const { devices, told, opened, missing, wants, decide } = open("1", { 1: "https://g.test" })
  missing.add("camera")
  devices.watch(true)
  await wants(1, 1, "microphone")
  await decide(true)
  await wants(1, 2, "microphone", "camera")
  await decide(true)
  expect(told.at(-1)).toEqual(["answer", 2, false, []])
  expect([opened, devices.used]).toEqual([["microphone"], ["microphone"]])
})

test("who asks while a device is being opened hears how that went", async () => {
  const { devices, told, missing, wants, decide } = open("1", { 1: "https://h.test" })
  missing.add("microphone")
  devices.watch(true)
  await wants(1, 1, "microphone")
  await wants(1, 2, "microphone")
  await decide(true)
  expect(told).toEqual([
    ["answer", 1, false, []],
    ["answer", 2, false, []],
  ])
  expect(devices.used).toEqual([])
})

test("what is taken back while more is being opened stays off", async () => {
  const { devices, told, opened, gate, wants, decide } = open("1", { 1: "https://i.test" })
  devices.watch(true)
  await wants(1, 1, "camera")
  await decide(true)
  // The microphone is on its way.
  await wants(1, 2, "microphone", "camera")
  devices.decide(devices.wants!, true)
  devices.stop()
  for (let i = 0; i < 5; i++) await settled()
  expect(told.at(-1)).toEqual(["answer", 2, false, []])
  expect([opened, devices.used]).toEqual([[], []])
  // The browser is still asking for both, and only the other question has got something.
  const asked = Promise.withResolvers<void>()
  gate.asked = asked.promise
  await wants(1, 3, "microphone", "camera")
  await wants(1, 4, "microphone")
  await decide(true)
  expect(opened).toEqual(["microphone"])
  devices.stop()
  asked.resolve()
  for (let i = 0; i < 5; i++) await settled()
  expect(told.at(-1)).toEqual(["answer", 3, false, []])
  expect([opened, devices.used]).toEqual([[], []])
})

test("a question for both that fails takes nothing from another one of the same page", async () => {
  const { devices, told, opened, gate, wants, decide } = open("1", { 1: "https://j.test" })
  const asked = Promise.withResolvers<void>()
  gate.asked = asked.promise
  devices.watch(true)
  await wants(1, 1, "microphone", "camera")
  await wants(1, 2, "microphone")
  await decide(true)
  asked.reject(new Error("There is no camera"))
  for (let i = 0; i < 5; i++) await settled()
  expect(told).toEqual([
    ["answer", 2, true, ["microphone"]],
    ["answer", 1, false, []],
  ])
  expect([opened, devices.used]).toEqual([["microphone"], ["microphone"]])
})

test("who looks away while a device is being opened, and back, hears how the second try went", async () => {
  const { devices, told, opened, missing, wants } = open("1", { 1: "https://k.test" })
  devices.watch(true)
  await wants(1, 1, "microphone")
  missing.add("microphone")
  devices.decide(devices.wants!, true)
  devices.watch(false)
  devices.watch(true)
  for (let i = 0; i < 5; i++) await settled()
  expect(told.at(-1)).toEqual(["answer", 1, false, []])
  expect([opened, devices.used]).toEqual([[], []])
})

import { expect, test } from "bun:test"

import { codecOf } from "../../shell/frames"
import { ackOf, inputOf, KEYS, keyThere, maskOf, notchesOf, readMessage, speechOf, tellsOf } from "./wire"

const hex = (bytes: Uint8Array) => bytes.toHex()
const HEAD = "4e534c3101"

test("what the person does is told as screen-relay reads it", () => {
  const input = `${HEAD}030000000000090000000000000010`
  expect(hex(inputOf({ type: "key", down: true, key: KEYS.KeyA! }, 9))).toBe(`${input}01000004${"0".repeat(24)}`)
  expect(hex(inputOf({ type: "button", down: false, button: 3, at: { x: 1, y: 2 } }, 9))).toBe(
    `${input}0500000300000000ffffffff00000000`,
  )
  expect(hex(inputOf({ type: "wheel", sideways: false, notches: -99, at: { x: 0, y: 0 } }, 9))).toBe(
    `${input}06000000fffffb50${"0".repeat(16)}`,
  )
  expect(hex(ackOf(9, 2, 1.5))).toBe(`${HEAD}02000000000009${"00000002"}${"00000004"}000005dc`)
  expect([KEYS.Digit0, KEYS.Backslash, KEYS.F12, KEYS.ArrowUp, KEYS.MetaRight]).toEqual([39, 49, 69, 82, 231])
})

test("a picture is read from where it lies in what came", () => {
  const sps = "00000001674d0028ff"
  const came = Uint8Array.fromHex(`ffff${HEAD}01000100000009000000030000001505a00384${"0".repeat(16)}${sps}`)
  const frame = readMessage(came.subarray(2))
  expect(frame).toMatchObject({ type: "frame", key: true, generation: 9, sequence: 3, width: 1440, height: 900 })
  expect(frame?.type === "frame" && codecOf(frame.data)).toBe("avc1.4d0028")
  expect(readMessage(new Uint8Array(40))).toBeUndefined()
})

test("sound comes and goes as screen-relay says it", () => {
  const heard = readMessage(Uint8Array.fromHex(`${HEAD}08000100000009000000010000000c${"0".repeat(16)}0102`))
  expect(heard).toEqual({ type: "sound", pcm: true, data: new Uint8Array([1, 2]) })
  // Its three bytes are the shortest message there is.
  expect(readMessage(Uint8Array.fromHex(`${HEAD}0a00000000000900000000000000030b0001`))).toEqual({
    type: "audio",
    generation: 9,
    sound: true,
    microphone: true,
  })
  expect(hex(maskOf(9, false))).toBe(`${HEAD}0b0000000000090000000000000001${"01"}`)
  expect(hex(speechOf(9, 2, new Uint8Array([1, 2])))).toBe(`${HEAD}0900010000000900000002000000020102`)
})

test("a wheel goes as far there as here, by a line on a Mac and by a click of a wheel elsewhere", () => {
  const wheel = (deltaY: number, wheelDeltaY?: number, deltaMode = 0) => ({
    ...{ deltaX: 0, deltaY, deltaMode, wheelDeltaY },
    ctrlKey: false,
  })
  const down = (e: ReturnType<typeof wheel>) => [notchesOf(e, "mac").y, notchesOf(e, "linux").y]
  // The trackpad of a Mac, and a mouse there that is turned slowly.
  expect(down(wheel(80, -240))).toEqual([10, 2])
  expect(down(wheel(4, -120))).toEqual([0.5, 1])
  expect(down(wheel(-100, 120))).toEqual([-12.5, -1])
  // In Firefox, which may say lines.
  expect(down(wheel(3, undefined, 1))).toEqual([3, 1])
  expect(down(wheel(200))).toEqual([25, 2])
  // A bit of a pinch.
  expect(down({ ...wheel(2, -120), ctrlKey: true })).toEqual([0.25, 0.02])
})

test("Command on a Mac's keyboard is Control on another system", () => {
  expect(["MetaLeft", "MetaRight", "KeyC"].map((code) => keyThere(code, true, "linux"))).toEqual([
    "ControlLeft",
    "ControlRight",
    "KeyC",
  ])
  expect(keyThere("MetaLeft", true, "mac")).toBe("MetaLeft")
  expect(keyThere("MetaLeft", false, "linux")).toBe("MetaLeft")
})

test("a key with Command is let go at once, and one that is held goes down again on a Mac", () => {
  const [once, held] = [{ repeat: false }, { repeat: true }]
  expect(tellsOf({ ...once, metaKey: true }, true, "linux")).toEqual([true, false])
  expect(tellsOf({ ...held, metaKey: true }, true, "mac")).toEqual([false, true, false])
  expect(tellsOf({ ...held, metaKey: false }, true, "mac")).toEqual([false, true])
  // This keyboard says when it is let go.
  expect(tellsOf({ ...held, metaKey: true }, false, "linux")).toEqual([true])
})

import { expect, test } from "bun:test"

import { SoundQueue } from "./sound-queue"

const MS = 48
/** As the engine sends it: 20 ms, the same on both sides. */
const packet = (value: number) => new Int16Array(20 * MS * 2).fill(value * 0x8000)
function play(queue: SoundQueue, ms: number): Float32Array {
  const [left, right] = [new Float32Array(ms * MS), new Float32Array(ms * MS)]
  queue.play(left, right)
  expect(right).toEqual(left)
  return left
}

test("it waits for a little before it plays, and for more after a gap", () => {
  const queue = new SoundQueue()
  queue.push(packet(0.5))
  expect(play(queue, 10).every((value) => value === 0)).toBe(true)
  queue.push(packet(0.5))
  expect(play(queue, 40).at(-1)).toBe(0.5)
  // Nothing came in time.
  expect(play(queue, 10).every((value) => value === 0)).toBe(true)
  queue.push(packet(0.5))
  queue.push(packet(0.5))
  expect(play(queue, 10).at(-1)).toBe(0)
  queue.push(packet(0.5))
  expect(play(queue, 10).at(-1)).toBe(0.5)
})

test("the end of a sound is not a gap", () => {
  const queue = new SoundQueue()
  for (const value of [0.5, 0, 0, 0, 0, 0]) queue.push(packet(value))
  play(queue, 130)
  queue.push(packet(0.5))
  queue.push(packet(0.5))
  expect(play(queue, 10).at(-1)).toBe(0.5)
})

test("what is late is left out", () => {
  const queue = new SoundQueue()
  for (let i = 0; i < 40; i++) queue.push(packet(i / 100))
  // The last 40 ms and what came since, not all 800.
  expect(play(queue, 10).at(-1)).toBeGreaterThan(0.3)
})

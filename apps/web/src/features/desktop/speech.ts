import { RATE } from "./sound-queue"

/** 20 ms. */
const CHUNK = RATE / 50

/** Makes what a microphone hears, at its own rate, into chunks of 48 kHz with 16 bit. */
export function speech(rate: number, send: (chunk: Int16Array<ArrayBuffer>) => void): (heard: Float32Array) => void {
  const step = rate / RATE
  let chunk = new Int16Array(CHUNK)
  let filled = 0
  /** Where the next one is, which may be between the last of the block before and the first of this. */
  let at = 0
  let last = 0
  return (heard) => {
    for (; at <= heard.length - 1; at += step) {
      const i = Math.floor(at)
      const from = i < 0 ? last : heard[i]!
      const value = from + ((heard[i + 1] ?? from) - from) * (at - i)
      chunk[filled++] = Math.round(Math.max(-1, Math.min(1, value)) * 0x7fff)
      if (filled < CHUNK) continue
      send(chunk)
      chunk = new Int16Array(CHUNK)
      filled = 0
    }
    at -= heard.length
    last = heard.at(-1) ?? last
  }
}

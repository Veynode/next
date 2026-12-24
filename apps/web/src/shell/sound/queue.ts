/** Sounds come and go in it: 48 kHz, stereo. */
export const RATE = 48_000
const ms = (count: number) => (count * RATE) / 1000

/** So much waits before it plays: more after each gap, and less again when there was none for a while. */
const LEAST = ms(40)
const MOST = ms(120)
const STEP = ms(20)
const CALM = ms(10_000)
/** What waits longer than this is late for the picture, and is left out. */
const LATE = ms(120)
const ROOM = ms(1000)
const FADE = ms(5)
/** The other computer sends nothing while it is silent, after so much of silence. */
const SILENCE = ms(80)

/** Between the network, where the sound comes in bursts, and the speaker, which wants it evenly. */
export class SoundQueue {
  readonly #left = new Float32Array(ROOM)
  readonly #right = new Float32Array(ROOM)
  /** All that came, and that was played, in samples. */
  #came = 0
  #played = 0
  /** The last one that was not silent. */
  #loud = -Infinity
  #ahead = LEAST
  #plays = false
  #faded = 0
  #calm = 0

  /** Left and right in turns. */
  push(samples: Int16Array): void {
    for (let i = 0; i + 1 < samples.length; i += 2) {
      const at = this.#came++ % ROOM
      this.#left[at] = samples[i]! / 0x8000
      this.#right[at] = samples[i + 1]! / 0x8000
      if (samples[i] || samples[i + 1]) this.#loud = this.#came
    }
    if (this.#came - this.#played <= this.#ahead + LATE) return
    this.#played = this.#came - this.#ahead
    this.#faded = 0
  }

  /** Fills both with what is next, and with silence when there is nothing. */
  play(left: Float32Array, right: Float32Array): void {
    const waits = this.#came - this.#played
    if (!this.#plays && waits >= this.#ahead) {
      this.#plays = true
      this.#faded = 0
    }
    const count = this.#plays ? Math.min(left.length, waits) : 0
    const ends = this.#plays && count < left.length
    for (let i = 0; i < count; i++) {
      const at = this.#played++ % ROOM
      const volume = Math.min(1, ++this.#faded / FADE) * (ends ? 1 - i / count : 1)
      left[i] = this.#left[at]! * volume
      right[i] = this.#right[at]! * volume
    }
    left.fill(0, count)
    right.fill(0, count)
    if (ends) {
      this.#plays = false
      this.#calm = 0
      if (this.#came - this.#loud < SILENCE) this.#ahead = Math.min(MOST, this.#ahead + STEP)
    } else if (this.#plays && (this.#calm += count) > CALM) {
      this.#ahead = Math.max(LEAST, this.#ahead - STEP)
      this.#calm = 0
    }
  }
}

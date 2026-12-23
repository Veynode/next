import { SoundQueue } from "./sound-queue"

/** Plays the PCM it is sent. Null ends it: one that is only disconnected runs on for as long as the page is there. */
class Sound extends AudioWorkletProcessor {
  readonly #queue = new SoundQueue()
  #isOver = false

  constructor() {
    super()
    this.port.onmessage = ({ data }: MessageEvent<ArrayBuffer | null>) => {
      if (data) this.#queue.push(new Int16Array(data))
      else this.#isOver = true
    }
  }

  process(_: Float32Array[][], [output]: Float32Array[][]): boolean {
    const [left, right] = output ?? []
    if (left && right) this.#queue.play(left, right)
    return !this.#isOver
  }
}

registerProcessor("sound", Sound)

import { speech } from "./speech"

/** Says what it hears, in chunks of PCM. */
class Speech extends AudioWorkletProcessor {
  readonly #hear = speech(sampleRate, (chunk) => this.port.postMessage(chunk.buffer, [chunk.buffer]))

  process([input]: Float32Array[][]): boolean {
    const heard = input?.[0]
    if (heard) this.#hear(heard)
    return true
  }
}

registerProcessor("speech", Speech)

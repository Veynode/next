import type { Method, Params, PicturePart, Results } from "@veynode/protocol"

type Request = <M extends Method>(method: M, params: Params<M>) => Promise<Results[M]>
type Part = Uint8Array<ArrayBuffer>

/** Terminals count from 1, and the desktop from the other half. */
const FIRST_CHANNEL = 0x40000000

/** Pictures and files as they come from a node: the bytes of each part just before its answer. */
export class Parts {
  readonly #request: Request
  #last = FIRST_CHANNEL
  /** What came on the channels that are waited for. */
  readonly #came = new Map<number, Part | undefined>()

  constructor(request: Request) {
    this.#request = request
  }

  async ofPicture(which: Omit<Params<"session/picture">, "channel">): Promise<PicturePart & { part: Part }> {
    const [answer, part] = await this.#next((channel) => this.#request("session/picture", { ...which, channel }))
    return { ...answer, part }
  }

  async ofFile(which: Omit<Params<"file/part">, "channel">): Promise<Part> {
    const [, part] = await this.#next((channel) => this.#request("file/part", { ...which, channel }))
    return part
  }

  hear(channel: number, payload: Uint8Array): void {
    if (this.#came.has(channel)) this.#came.set(channel, new Uint8Array(payload))
  }

  async #next<T>(ask: (channel: number) => Promise<T>): Promise<[answer: T, part: Part]> {
    const channel = ++this.#last
    this.#came.set(channel, undefined)
    try {
      const answer = await ask(channel)
      return [answer, this.#came.get(channel) ?? new Uint8Array()]
    } finally {
      this.#came.delete(channel)
    }
  }
}

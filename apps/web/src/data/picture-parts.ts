import type { Method, Params, PicturePart, Results } from "@veynode/protocol"

type Request = <M extends Method>(method: M, params: Params<M>) => Promise<Results[M]>

/** Terminals count from 1, and the desktop from the other half. */
const FIRST_CHANNEL = 0x40000000

/** Pictures as they come from a node: the bytes of each part just before its answer. */
export class PictureParts {
  readonly #request: Request
  #last = FIRST_CHANNEL
  /** What came on the channels that are waited for. */
  readonly #came = new Map<number, Uint8Array<ArrayBuffer> | undefined>()

  constructor(request: Request) {
    this.#request = request
  }

  async next(
    which: Omit<Params<"session/picture">, "channel">,
  ): Promise<PicturePart & { part: Uint8Array<ArrayBuffer> }> {
    const channel = ++this.#last
    this.#came.set(channel, undefined)
    try {
      const answer = await this.#request("session/picture", { ...which, channel })
      return { ...answer, part: this.#came.get(channel) ?? new Uint8Array() }
    } finally {
      this.#came.delete(channel)
    }
  }

  hear(channel: number, payload: Uint8Array): void {
    if (this.#came.has(channel)) this.#came.set(channel, new Uint8Array(payload))
  }
}

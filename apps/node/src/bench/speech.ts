/** The head of a message of screen-relay (its PROTOCOL.md), whose sixth byte is its type. */
const HEAD = 20;
const MICROPHONE = 9;
/** PCM of 48 kHz, mono, 16 bit. */
const BYTES_PER_MS = 96;
/** What is kept back before the first word, and again after a pause: a long line can be silent for so long. */
const WAIT_MS = 200;
/** With more than this the person is heard too late, and the oldest of it goes. */
const MOST_MS = 600;

export const isSpeech = (message: Uint8Array): boolean => message[5] === MICROPHONE;

const lengthOf = (message: Uint8Array) => (message.length - HEAD) / BYTES_PER_MS;

/**
 * What a page's microphone hears, passed on as evenly as it was spoken. It comes in heaps over a long line, and the
 * engine has room for 120 ms only: it would lose the rest of each.
 */
export class Speech {
  readonly #pass: (message: Uint8Array<ArrayBuffer>) => void;
  #waiting: Uint8Array<ArrayBuffer>[] = [];
  #ms = 0;
  #timer: Timer | undefined;
  /** When the next one is to be heard. */
  #due = 0;

  constructor(pass: (message: Uint8Array<ArrayBuffer>) => void) {
    this.#pass = pass;
  }

  /** `message` is kept, so it must be nobody else's. */
  add(message: Uint8Array<ArrayBuffer>): void {
    this.#waiting.push(message);
    this.#ms += lengthOf(message);
    if (this.#ms > MOST_MS) while (this.#ms > WAIT_MS) this.#take();
    if (this.#timer !== undefined) return;
    this.#due = performance.now() + WAIT_MS;
    this.#timer = setTimeout(() => this.#go(), WAIT_MS);
  }

  end(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#waiting = [];
    this.#ms = 0;
  }

  #take(): Uint8Array<ArrayBuffer> | undefined {
    const message = this.#waiting.shift();
    if (message) this.#ms -= lengthOf(message);
    return message;
  }

  #go(): void {
    const now = performance.now();
    // By the clock and not by the timer, which comes late.
    while (this.#due <= now) {
      const message = this.#take();
      // Nothing is left: the next one waits again.
      if (!message) return this.end();
      this.#pass(message);
      this.#due += lengthOf(message);
    }
    this.#timer = setTimeout(() => this.#go(), this.#due - now);
  }
}

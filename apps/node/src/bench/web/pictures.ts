/** How many pictures may be on their way to who watches. */
const MOST_UNDERWAY = 2;

/** Over all of them: who watches leaves out a picture with a lower number than the one before, also after a break. */
let count = 0;

/** The pictures of a page come faster than some ways are. What cannot go yet is replaced by the next one. */
export class Pictures {
  readonly #send: (payload: Uint8Array) => void;
  #underway = 0;
  #next: string | undefined;

  /** `send` gets each with its number before it, as `WEB.picture` has it. */
  constructor(send: (payload: Uint8Array) => void) {
    this.#send = send;
  }

  /** `data`: a JPEG, in base64. */
  add(data: string): void {
    if (this.#underway >= MOST_UNDERWAY) return void (this.#next = data);
    this.#underway++;
    const picture = Buffer.from(data, "base64");
    const payload = new Uint8Array(4 + picture.length);
    new DataView(payload.buffer).setUint32(0, ++count);
    payload.set(picture, 4);
    this.#send(payload);
  }

  /** One of them was dealt with. */
  drawn(): void {
    this.#underway = Math.max(0, this.#underway - 1);
    const next = this.#next;
    this.#next = undefined;
    if (next !== undefined) this.add(next);
  }
}

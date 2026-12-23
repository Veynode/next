/** What stands in the place of a secret. */
const INSTEAD = "[hidden]";
/** A shorter one is in too many words that have nothing to do with it. */
const SHORTEST = 4;
/**
 * These say what a thing is, which one or where. A secret may be the same word, such as `secret` or the name of a folder:
 * with a mark in them nobody would find the thing again.
 */
const NAMES =
  /^(type|kind|sessionUpdate|status|stopReason|mimeType|path|uri|cwd|agent|server|tool|toolName|view|id|\w+Id)$/;
/** In these somebody else gives the names, so none of them says anything. */
const FREE = /^(rawInput|rawOutput|input|structuredContent)$/;

/** What a secret is known by: how long it is, a sum that is quick to compare, and a hash that is sure. */
type Mark = { length: number; sum: number; hash: string };

/**
 * Knows secrets again where they are said later, such as by a program that prints what was typed into it. It keeps none
 * of them, only what they are known by, and that in memory alone.
 */
export class Hidden {
  readonly #salt = crypto.randomUUID();
  readonly #base = crypto.getRandomValues(new Uint32Array(1))[0]! | 1;
  readonly #marks: Mark[] = [];

  add(secret: string): void {
    // Within JSON, which many tools answer with, some characters are written in another way, and again in JSON in that.
    const inJson = (text: string) => JSON.stringify(text).slice(1, -1);
    for (const text of new Set([secret, inJson(secret), inJson(inJson(secret))])) {
      const hash = this.#hash(text);
      if (text.length < SHORTEST || this.#marks.some((mark) => mark.hash === hash)) continue;
      this.#marks.push({ length: text.length, sum: this.#sum(text), hash });
    }
  }

  /** The same without the secrets: a text, or whatever has texts in it. `isFree`: see `FREE`. */
  clean<T>(said: T, isFree = false): T {
    if (this.#marks.length === 0) return said;
    if (typeof said === "string")
      return this.#marks.reduce((text, mark) => this.#without(text, mark), said as string) as T;
    if (Array.isArray(said)) return said.map((one: unknown) => this.clean(one, isFree)) as T;
    if (said === null || typeof said !== "object") return said;
    const cleaned = Object.entries(said).map(([key, value]: [string, unknown]) =>
      !isFree && typeof value === "string" && NAMES.test(key)
        ? [key, value]
        : [key, this.clean(value, isFree || FREE.test(key))],
    );
    return Object.fromEntries(cleaned) as T;
  }

  #without(text: string, { length, sum, hash }: Mark): string {
    if (text.length < length) return text;
    let first = 1;
    for (let i = 1; i < length; i++) first = Math.imul(first, this.#base);
    let clean = "";
    let from = 0;
    let now = this.#sum(text.slice(0, length));
    for (let at = 0; ; at++) {
      if (now === sum && at >= from && this.#hash(text.slice(at, at + length)) === hash) {
        clean += text.slice(from, at) + INSTEAD;
        from = at + length;
      }
      if (at + length >= text.length) return clean + text.slice(from);
      // The sum of the next piece: without the first character of this one, and with the one after it.
      now = Math.imul(now - Math.imul(text.charCodeAt(at), first), this.#base) + text.charCodeAt(at + length);
      now |= 0;
    }
  }

  #sum(text: string): number {
    let sum = 0;
    for (let i = 0; i < text.length; i++) sum = (Math.imul(sum, this.#base) + text.charCodeAt(i)) | 0;
    return sum;
  }

  #hash(text: string): string {
    return new Bun.CryptoHasher("sha256", this.#salt).update(text).digest("hex");
  }
}

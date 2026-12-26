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

/** Whether a secret may have begun is asked for so many characters, and for twice as many each time after that. */
const FIRST = 3;
/**
 * For what Veynode itself keeps, which is long, only from so many on: every chat knows of that, and else the end of all
 * that its agent says would wait.
 */
const FIRST_KEPT = 8;

/** How long a text is, and a sum of it that is quick to compare. */
type Sum = { length: number; sum: number };
/** What a secret is known by: its sum, a hash that is sure, and the sums of how it begins. */
type Mark = Sum & { hash: string; begins: Sum[]; isKept: boolean };

/**
 * Knows secrets again where they are said later, such as by a program that prints what was typed into it. Of those that
 * it is given (`add`) it keeps none, only what they are known by, and that in memory alone.
 */
export class Hidden {
  readonly #salt = crypto.randomUUID();
  readonly #base = crypto.getRandomValues(new Uint32Array(1))[0]! | 1;
  /** Of what was given, and of what somebody else keeps, with what they kept before that. */
  readonly #given: Mark[] = [];
  #kept: { secrets: readonly string[]; marks: Mark[] } = { secrets: [], marks: [] };
  #marks: Mark[] = [];
  /** How long the longest one is. 0: there is none. */
  longest = 0;

  add(secret: string): void {
    this.#given.push(...this.#marksOf(secret, false));
    this.#take(this.#kept.marks, this.#given);
  }

  /**
   * All that somebody else keeps now, in place of what they kept before. One that was renewed just now is known until the
   * next time: it may still be in what a program prints. Asked for every piece of a text, so the same again costs nothing.
   */
  know(secrets: readonly string[]): void {
    const { secrets: known, marks: before } = this.#kept;
    if (secrets.length === known.length && secrets.every((secret, i) => secret === known[i])) return;
    const marks = secrets.flatMap((secret) => this.#marksOf(secret, true));
    this.#kept = { secrets, marks };
    this.#take(before, marks, this.#given);
  }

  #take(...all: Mark[][]): void {
    this.#marks = [...new Map(all.flat().map((mark) => [mark.hash, mark])).values()];
    this.longest = Math.max(0, ...this.#marks.map(({ length }) => length));
  }

  #marksOf(secret: string, isKept: boolean): Mark[] {
    // Within JSON, which many tools answer with, some characters are written in another way, and again in JSON in that.
    const inJson = (text: string) => JSON.stringify(text).slice(1, -1);
    const ways = [...new Set([secret, inJson(secret), inJson(inJson(secret))])];
    return ways.flatMap((text) => {
      if (text.length < SHORTEST) return [];
      const begins: Sum[] = [];
      for (let length = isKept ? FIRST_KEPT : FIRST; length < text.length; length *= 2)
        begins.push({ length, sum: this.#sum(text.slice(0, length)) });
      return [{ length: text.length, sum: this.#sum(text), hash: this.#hash(text), begins, isKept }];
    });
  }

  /** The same without the secrets: a text, or whatever has texts in it. `isFree`: see `FREE`. */
  clean<T>(said: T, isFree = false): T {
    if (this.#marks.length === 0) return said;
    if (typeof said === "string") {
      let clean = "";
      let at = 0;
      for (const [from, to] of this.find(said)) {
        clean += said.slice(at, from) + INSTEAD;
        at = to;
      }
      return (clean + said.slice(at)) as T;
    }
    if (Array.isArray(said)) return said.map((one: unknown) => this.clean(one, isFree)) as T;
    if (said === null || typeof said !== "object") return said;
    const cleaned = Object.entries(said).map(([key, value]: [string, unknown]) =>
      !isFree && typeof value === "string" && NAMES.test(key)
        ? [key, value]
        : [key, this.clean(value, isFree || FREE.test(key))],
    );
    return Object.fromEntries(cleaned) as T;
  }

  /** Where secrets are in a text, from and to. Those that lie over each other are one. */
  find(text: string): [from: number, to: number][] {
    const all = this.#marks.flatMap((mark) => this.#placesOf(text, mark)).toSorted(([a], [b]) => a - b);
    const found: [number, number][] = [];
    for (const [from, to] of all) {
      const last = found.at(-1);
      if (last && from < last[1]) last[1] = Math.max(last[1], to);
      else found.push([from, to]);
    }
    return found;
  }

  /** From where on the end of a text may be the beginning of a secret. Its length: nowhere. */
  mayBegin(text: string): number {
    for (let at = Math.max(0, text.length - this.longest + 1); at < text.length; at++) {
      const left = text.length - at;
      const isLikeIt = ({ length, sum }: Sum) => length > left || this.#sum(text.slice(at, at + length)) === sum;
      // Once for all of them, as hardly any goes on.
      const first = left < FIRST_KEPT ? undefined : this.#sum(text.slice(at, at + FIRST_KEPT));
      const mayBe = ({ isKept, begins }: Mark) => !isKept || (first !== undefined && begins[0]?.sum === first);
      if (this.#marks.some((mark) => mark.length > left && mayBe(mark) && mark.begins.every(isLikeIt))) return at;
    }
    return text.length;
  }

  #placesOf(text: string, { length, sum, hash }: Mark): [number, number][] {
    if (text.length < length) return [];
    let first = 1;
    for (let i = 1; i < length; i++) first = Math.imul(first, this.#base);
    const places: [number, number][] = [];
    let from = 0;
    let now = this.#sum(text.slice(0, length));
    for (let at = 0; ; at++) {
      if (now === sum && at >= from && this.#hash(text.slice(at, at + length)) === hash) {
        from = at + length;
        places.push([at, from]);
      }
      if (at + length >= text.length) return places;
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

/** A text that comes in pieces, where a secret may be in several of them. */
export class HiddenInPieces {
  /** The end of what was let go, by which a secret is known that had begun there. */
  #gone = "";
  #held = "";

  constructor(private readonly hidden: Hidden) {}

  /** What can be told now: all but what may be the beginning of a secret. */
  add(piece: string): string {
    this.#held += piece;
    return this.#let(false);
  }

  /** What was held back. More may come after it. */
  rest(): string {
    return this.#held === "" ? "" : this.#let(true);
  }

  #let(all: boolean): string {
    const text = this.#gone + this.#held;
    const start = this.#gone.length;
    const found = this.hidden.find(text).filter(([, to]) => to > start);
    const begins = all ? text.length : this.hidden.mayBegin(text);
    let end = Math.max(start, begins);
    // Not in the middle of a secret, nor of a character that takes two.
    for (const [from, to] of found) if (from < begins && end < to) end = to;
    if (!all && end > start && /[\uD800-\uDBFF]/.test(text[end - 1]!)) end--;
    let told = "";
    let at = start;
    for (const [from, to] of found) {
      if (to > end) break;
      told += text.slice(at, Math.max(at, from)) + INSTEAD;
      at = to;
    }
    told += text.slice(at, end);
    this.#held = text.slice(end);
    // Nothing of a secret that was found is kept.
    this.#gone = text.slice(Math.max(at === start ? 0 : at, end - this.hidden.longest + 1), end);
    return told;
  }
}

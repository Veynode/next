/** How much of what a terminal printed is kept, at the least. A page that opens it later sees this much. */
const KEEP = 512 * 1024;
/** How far the cut may move to fall between two lines, not inside one. */
const LINE = 4096;

const NEWLINE = 0x0a;
const ESCAPE = 0x1b;
/**
 * So many changes of its size are remembered: one drag of an edge makes up to a hundred. A page that opens it goes
 * through all of them, and wraps its lines anew each time. What was printed before them is shown in the oldest size,
 * where a prompt that was drawn again takes lines with it.
 */
const SIZES = 512;

export type Grid = { cols: number; rows: number };

/** The other screen, which a full-screen program draws on. */
const OTHER_SCREEN = [47, 1047, 1049];
/** Holds the picture until it is switched off again: not something to start with. */
const SYNCHRONIZED = 2026;

/**
 * The end of what a terminal printed. Of what is dropped it remembers which modes were switched on (the other screen,
 * a hidden cursor, the mouse), so that what is left still means the same.
 */
export class Tail {
  #buffer = new Uint8Array(64 * 1024);
  #length = 0;
  #start: number;
  #dropped = new Map<number, boolean>();
  /** From where on the terminal had which size, the first one from before its start. */
  #sizes: (Grid & { from: number })[];

  /** `start`: the position of the first byte. */
  constructor(start: number, { cols, rows }: Grid = { cols: 80, rows: 24 }) {
    this.#start = start;
    this.#sizes = [{ from: start, cols, rows }];
  }

  get start(): number {
    return this.#start;
  }

  get end(): number {
    return this.#start + this.#length;
  }

  append(bytes: Uint8Array): void {
    if (this.#length + bytes.length > this.#buffer.length) this.#makeRoom(bytes.length);
    this.#buffer.set(bytes, this.#length);
    this.#length += bytes.length;
  }

  /** What is printed from now on is for another size. */
  resize({ cols, rows }: Grid): void {
    if (this.#sizes.at(-1)!.from === this.end) this.#sizes.pop();
    const last = this.#sizes.at(-1);
    if (last?.cols !== cols || last.rows !== rows) this.#sizes.push({ from: this.end, cols, rows });
    if (this.#sizes.length > SIZES) this.#sizes.shift();
  }

  /** The size of the terminal when it printed what comes there, and up to where that holds. */
  sizeAt(position: number): Grid & { until: number } {
    const next = this.#sizes.findIndex(({ from }, i) => i > 0 && from > position);
    const { cols, rows } = this.#sizes.at(next < 0 ? -1 : next - 1)!;
    return { cols, rows, until: this.#sizes[next]?.from ?? Infinity };
  }

  /** At most `most` bytes from a position it still has. */
  read(from: number, most: number): Uint8Array {
    const at = from - this.#start;
    return this.#buffer.subarray(at, Math.min(at + most, this.#length));
  }

  /** The last place with these bytes before `until`, at least one of them after `after`. -1: there is none. */
  lastOf(bytes: Uint8Array, after: number, until = this.end): number {
    const from = Math.max(0, after - this.#start - bytes.length + 1);
    const at = Buffer.from(this.#buffer.buffer, from, until - this.#start - from).lastIndexOf(bytes);
    return at < 0 ? -1 : this.#start + from + at;
  }

  /** What brings an emulator to where the kept part starts, whatever it showed before. */
  get opening(): string {
    return `\x1bc${[...this.#dropped].map(([mode, on]) => `\x1b[?${mode}${on ? "h" : "l"}`).join("")}`;
  }

  /** A full-screen program is running, and the start of its picture is gone. */
  get torn(): boolean {
    if (this.#dropped.size === 0) return false;
    const now = modesIn(this.#buffer.subarray(0, this.#length), new Map(this.#dropped));
    return OTHER_SCREEN.some((mode) => now.get(mode));
  }

  #makeRoom(more: number): void {
    if (this.#length > KEEP) this.#drop(this.#length - KEEP);
    const needed = this.#length + more;
    // Twice what it holds, so that moving it costs little for each byte.
    if (needed * 2 <= this.#buffer.length) return;
    const larger = new Uint8Array(needed * 2);
    larger.set(this.#buffer.subarray(0, this.#length));
    this.#buffer = larger;
  }

  #drop(least: number): void {
    const near = this.#buffer.subarray(least, Math.min(least + LINE, this.#length));
    const at = near.findIndex((byte, i) => byte === ESCAPE || (i > 0 && near[i - 1] === NEWLINE));
    const cut = least + Math.max(at, 0);
    modesIn(this.#buffer.subarray(0, cut), this.#dropped);
    this.#buffer.copyWithin(0, cut, this.#length);
    this.#length -= cut;
    this.#start += cut;
    while (this.#sizes.length > 1 && this.#sizes[1]!.from <= this.#start) this.#sizes.shift();
  }
}

// oxlint-disable-next-line no-control-regex -- Escape sequences are what it looks for.
const MODES = /\x1bc|\x1b\[\?([\d;]+)([hl])/g;

/** The private modes that were set in these bytes, added to the ones before them. */
function modesIn(bytes: Uint8Array, modes: Map<number, boolean>): Map<number, boolean> {
  const text = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length).toString("latin1");
  for (const [all, list, set] of text.matchAll(MODES)) {
    if (all === "\x1bc") modes.clear();
    for (const mode of list?.split(";") ?? []) if (Number(mode) !== SYNCHRONIZED) modes.set(Number(mode), set === "h");
  }
  return modes;
}

import type { SessionEvent } from "@veynode/protocol";
import { appendFileSync, closeSync, openSync, readFileSync, readSync, statSync, truncateSync } from "node:fs";
import { open } from "node:fs/promises";

/** So much is read at once, or a line that is longer. */
const AT_ONCE = 1024 * 1024;
/** The same where all else goes on meanwhile. */
const ASIDE = 256 * 1024;
const NEWLINE = 10;
const SOON_MS = 1000;

/**
 * The log of a session on the disk, one entry per line, only ever added to. It can be larger than what a computer has
 * room for: so what is in it is not kept here, only where each entry is, and what the disk does not have yet.
 */
export class LogFile {
  readonly #path: string;
  /** Where each entry begins, in bytes, up to where this knows the file. */
  readonly #places: number[] = [];
  #end = 0;
  /** The entries after those. They are there for longer than `SOON_MS` only when the disk takes nothing, as when it is full. */
  #unwritten: SessionEvent[] = [];
  #soon: Timer | undefined;
  /** Up to there it is known to end with a whole line. */
  #isWhole = false;
  #warned = false;

  /** Reads it once, and hands over what is in it. */
  constructor(path: string, each: (event: SessionEvent) => void) {
    this.#path = path;
    let last = 0;
    this.#end = readLines(path, (line, place) => {
      const event = parsed(line);
      // One that was written in part and then again is there twice.
      if (!event || !(event.seq > last)) return;
      last = event.seq;
      this.#places.push(place);
      each(event);
    });
  }

  /** Whether the file is still the one that this knows. To be asked before anything is read or added. */
  get isCurrent(): boolean {
    // With what is not in it yet it may have half a line more.
    return !this.isWritten || sizeOf(this.#path) === this.#end;
  }

  get isWritten(): boolean {
    return this.#unwritten.length === 0;
  }

  /** The entries at these places in the order of the log, from 0. Those that follow each other are read together. */
  *read(which: number[]): Generator<SessionEvent> {
    let file: number | undefined;
    try {
      for (let k = 0; k < which.length;) {
        const start = this.#places[which[k]!];
        if (start === undefined) {
          yield this.#unwritten[which[k++]! - this.#places.length]!;
          continue;
        }
        const lines = [start];
        let end = this.#endOf(which[k++]!);
        for (let next; (next = which[k]) === which[k - 1]! + 1 && next < this.#places.length; k++) {
          if (this.#endOf(next) - start > AT_ONCE) break;
          lines.push(this.#places[next]!);
          end = this.#endOf(next);
        }
        file ??= openSync(this.#path, "r");
        const bytes = Buffer.allocUnsafe(end - start);
        const size = readSync(file, bytes, 0, bytes.length, start);
        for (const line of lines) {
          // What a crash cut short may be between it and the next one.
          const newline = bytes.subarray(0, size).indexOf(NEWLINE, line - start);
          yield JSON.parse(bytes.toString("utf8", line - start, newline < 0 ? size : newline)) as SessionEvent;
        }
      }
    } finally {
      if (file !== undefined) closeSync(file);
    }
  }

  /** Lets go of the entry there and all after it. This knows the file no more: it is to be read anew. */
  cut(i: number): void {
    truncateSync(this.#path, this.#placeOf(i));
  }

  /** What is in the file before the entry there, or all of it. */
  textBefore(i?: number): string {
    if (i === undefined) this.write();
    return readFileSync(this.#path).toString("utf8", 0, i === undefined ? undefined : this.#placeOf(i));
  }

  #placeOf(i: number): number {
    this.write();
    const place = this.#places[i];
    if (place === undefined) throw new Error("The log of this chat cannot be written");
    return place;
  }

  #endOf(i: number): number {
    return this.#places[i + 1] ?? this.#end;
  }

  /** Adds an entry. It is on the disk after `write`. */
  add(event: SessionEvent): void {
    this.#unwritten.push(event);
  }

  /**
   * Writes it a little later, with what comes until then. An agent says some words forty times a second, and to add a few
   * letters to a file costs the disk as much as many.
   */
  writeSoon(): void {
    this.#soon ??= setTimeout(() => this.write(), SOON_MS);
  }

  /** The session goes on when this cannot be written: it is tried again with what comes next. */
  write(): void {
    clearTimeout(this.#soon);
    this.#soon = undefined;
    if (this.isWritten) return;
    const lines = this.#unwritten.map((event) => `${JSON.stringify(event)}\n`);
    try {
      const size = sizeOf(this.#path);
      const start = (this.#isWhole && size === this.#end) || endsWithLine(this.#path, size) ? "" : "\n";
      appendFileSync(this.#path, start + lines.join(""));
      this.#end = size + start.length;
      for (const line of lines) {
        this.#places.push(this.#end);
        this.#end += Buffer.byteLength(line);
      }
      this.#unwritten = [];
      this.#isWhole = true;
      this.#warned = false;
    } catch (error) {
      if (!this.#warned) console.warn(`${this.#path} cannot be written:`, error);
      this.#warned = true;
    }
  }
}

const sizeOf = (path: string): number => statSync(path, { throwIfNoEntry: false })?.size ?? 0;

/** Undefined: the line a crash cut short. */
function parsed(line: string): SessionEvent | undefined {
  try {
    return JSON.parse(line) as SessionEvent;
  } catch {
    return undefined;
  }
}

/** Not when a crash or a full disk cut the last one short. */
function endsWithLine(path: string, size: number): boolean {
  if (size === 0) return true;
  const file = openSync(path, "r");
  try {
    const last = Buffer.alloc(1);
    return readSync(file, last, 0, 1, size - 1) === 1 && last[0] === NEWLINE;
  } finally {
    closeSync(file);
  }
}

/** Hands over each line and where it begins, and never has more than some of them in memory. How long the file is. */
function readLines(path: string, each: (line: string, place: number) => void): number {
  const size = sizeOf(path);
  if (size === 0) return 0;
  const file = openSync(path, "r");
  try {
    let bytes = Buffer.allocUnsafe(Math.min(AT_ONCE, size + 1));
    /** Where what is in `bytes` begins in the file, and how much it is. */
    let [from, length] = [0, 0];
    while (true) {
      const read = readSync(file, bytes, length, bytes.length - length, from + length);
      length += read;
      const isEnd = read === 0;
      let start = 0;
      while (start < length) {
        const newline = bytes.subarray(0, length).indexOf(NEWLINE, start);
        if (newline < 0 && !isEnd) break;
        const end = newline < 0 ? length : newline;
        if (end > start) each(bytes.toString("utf8", start, end), from + start);
        start = newline < 0 ? length : newline + 1;
      }
      if (isEnd) return from + length;
      bytes.copyWithin(0, start, length);
      [from, length] = [from + start, length - start];
      if (length === bytes.length) bytes = Buffer.concat([bytes], 2 * length);
    }
  } finally {
    closeSync(file);
  }
}

/**
 * Hands over each line of a log as its bytes, to look into one that nobody has open: it is not read into a `LogFile`,
 * which knows all of its entries. All else goes on meanwhile, and nothing is read any more once `each` has said false.
 * The bytes are good only until it has returned.
 */
export async function lookThrough(path: string, each: (line: Buffer) => boolean): Promise<void> {
  const file = await open(path, "r").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return undefined;
    throw error;
  });
  if (!file) return;
  try {
    let bytes = Buffer.allocUnsafe(ASIDE);
    let length = 0;
    while (true) {
      const { bytesRead } = await file.read(bytes, length, bytes.length - length);
      // What a crash cut short is no entry.
      if (bytesRead === 0) return;
      const from = length;
      length += bytesRead;
      let start = 0;
      for (let end = bytes.subarray(0, length).indexOf(NEWLINE, from); end >= 0;) {
        if (end > start && !each(bytes.subarray(start, end))) return;
        start = end + 1;
        end = bytes.subarray(0, length).indexOf(NEWLINE, start);
      }
      bytes.copyWithin(0, start, length);
      length -= start;
      if (length === bytes.length) bytes = Buffer.concat([bytes], 2 * length);
    }
  } finally {
    await file.close();
  }
}
